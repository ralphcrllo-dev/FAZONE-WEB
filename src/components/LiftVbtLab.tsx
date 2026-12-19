import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildFramingPreviewScenario,
  type FramingAssessment,
  type FramingPreviewPreset,
} from "../cv/framingGuide";
import {
  LiveAudioCoach,
  LiveLiftTracker,
  type LiveLiftSnapshot,
} from "../cv/liveMetricEngine";
import { analyzeVideoForLiftVbt, type LiftOverlayFrame } from "../cv/visionEngine";
import { kgToLb, lbToKg } from "../data/jumpPhysics";
import {
  analyzeBarbellTrajectory,
  buildCalibratedLiftDemo,
  EXERCISE_VBT_PROFILES,
  type BarbellSample,
  type LiftExerciseKey,
  type LiftVbtAnalysis,
} from "../data/metricPhysics";
import {
  getManilaDateKey,
  type LiftVbtSessionRecord,
  type WeightUnit,
} from "../db/fazoneDb";
import { CameraFramingGuide, FramingStatusBadge } from "./CameraFramingGuide";
import { Icon } from "./Icons";
import LiveMetricArHud from "./LiveMetricArHud";

const GUEST_LIFTS_KEY = "fazone_measure_guest_lifts_v1";
const EXERCISE_KEYS: readonly LiftExerciseKey[] = [
  "back_squat",
  "trap_bar_jump",
  "power_clean",
  "bench_press",
  "rdl",
];
const PLATE_MM_OPTIONS = [450, 400, 350] as const;
const STOP_LOSS_OPTIONS = [10, 20, 30] as const;

function loadGuestLifts(): LiftVbtSessionRecord[] {
  try {
    const raw = window.localStorage.getItem(GUEST_LIFTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LiftVbtSessionRecord[]) : [];
  } catch {
    return [];
  }
}

function persistGuestLifts(items: LiftVbtSessionRecord[]): void {
  try {
    window.localStorage.setItem(GUEST_LIFTS_KEY, JSON.stringify(items.slice(-40)));
  } catch {
    // Ignore storage quota errors in restricted browsing
  }
}

function velocityColor(vMs: number, lossPct = 0, stopThreshold = 20): string {
  if (lossPct >= stopThreshold || vMs < 0.45) return "#ef4444";
  if (lossPct >= stopThreshold * 0.6 || vMs < 0.72) return "#f59e0b";
  return "#22c55e";
}

function formatLoadDisplay(loadKg: number, unit: WeightUnit): string {
  return unit === "lb" ? `${kgToLb(loadKg).toFixed(0)} lb` : `${Math.round(loadKg * 10) / 10} kg`;
}

function exerciseDisplayName(key: string): string {
  if (key in EXERCISE_VBT_PROFILES) {
    return EXERCISE_VBT_PROFILES[key as LiftExerciseKey].label;
  }
  return key;
}

function RepDecayChart({
  analysis,
  stopLossPct,
}: {
  analysis: LiftVbtAnalysis;
  stopLossPct: number;
}) {
  if (analysis.reps.length === 0) {
    return (
      <div className="ja-chart-empty">
        <span className="muted">No concentric reps detected yet. Load a clip or run the calibrated 5-rep demo.</span>
      </div>
    );
  }

  const width = 540;
  const height = 178;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const best = Math.max(0.1, analysis.bestMeanVelMs ?? Math.max(...analysis.reps.map((r) => r.meanVelMs)));
  const maxY = Math.max(best * 1.15, 0.5);
  const cutoffVel = best * (1 - stopLossPct / 100);
  const cutoffY = padT + (1 - Math.min(1, Math.max(0, cutoffVel / maxY))) * innerH;
  const slotW = innerW / analysis.reps.length;
  const barW = Math.min(48, Math.max(18, slotW * 0.58));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="vbt-rep-chart"
      role="img"
      aria-label="Rep-by-rep mean concentric velocity decay chart"
    >
      {[maxY, maxY * 0.5, 0].map((val, i) => {
        const y = padT + (i / 2) * innerH;
        return (
          <g key={i}>
            <line
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="rgba(255,255,255,0.08)"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 8}
              y={y + 4}
              textAnchor="end"
              fill="rgba(220,224,218,0.52)"
              fontSize="10.5"
              fontFamily="var(--fa-mono)"
            >
              {val.toFixed(2)}
            </text>
          </g>
        );
      })}

      {/* Stop-threshold dashed line */}
      <line
        x1={padL}
        y1={cutoffY}
        x2={width - padR}
        y2={cutoffY}
        stroke="#ef4444"
        strokeWidth="1.5"
        strokeDasharray="5 4"
        strokeOpacity="0.75"
      />
      <text
        x={width - padR}
        y={Math.max(11, cutoffY - 4)}
        textAnchor="end"
        fill="#fca5a5"
        fontSize="10"
        fontFamily="var(--fa-mono)"
      >
        -{stopLossPct}% stop ({cutoffVel.toFixed(2)})
      </text>

      {analysis.reps.map((rep, idx) => {
        const x = padL + idx * slotW + (slotW - barW) / 2;
        const barH = Math.max(4, (rep.meanVelMs / maxY) * innerH);
        const y = padT + innerH - barH;
        const fill = velocityColor(rep.meanVelMs, rep.velocityLossPct, stopLossPct);
        return (
          <g key={rep.repNumber}>
            <rect x={x} y={y} width={barW} height={barH} rx="6" fill={fill} fillOpacity="0.88" />
            <text
              x={x + barW / 2}
              y={Math.max(12, y - 5)}
              textAnchor="middle"
              fill="#f8fafc"
              fontSize="10.5"
              fontWeight="700"
              fontFamily="var(--fa-mono)"
            >
              {rep.meanVelMs.toFixed(2)}
            </text>
            <text
              x={x + barW / 2}
              y={height - 10}
              textAnchor="middle"
              fill="rgba(220,224,218,0.65)"
              fontSize="10.5"
            >
              R{rep.repNumber}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function LiftVbtLab({
  profileId,
  weightUnit,
  liftSessions,
  onSaveLiftSession,
  detectorLabel = "Offline CV",
  onOpenCvDrawer,
}: {
  profileId?: string;
  weightUnit: WeightUnit;
  liftSessions?: LiftVbtSessionRecord[];
  onSaveLiftSession?: (
    entry: Omit<LiftVbtSessionRecord, "id" | "syncStatus" | "manilaDate">
  ) => Promise<void> | void;
  detectorLabel?: string;
  onOpenCvDrawer?: () => void;
}) {
  const [exerciseKey, setExerciseKey] = useState<LiftExerciseKey>("back_squat");
  const [loadKg, setLoadKg] = useState<number>(100);
  const [plateMm, setPlateMm] = useState<number>(450);
  const [stopLossPct, setStopLossPct] = useState<number>(20);
  const [fps, setFps] = useState<number>(60);

  const [guestLifts, setGuestLifts] = useState<LiftVbtSessionRecord[]>(() => loadGuestLifts());
  const effectiveSessions = liftSessions ?? guestLifts;

  const [sourceMode, setSourceMode] = useState<"demo" | "video">("demo");
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>("Calibrated 5-Rep Demo");
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [activeDetector, setActiveDetector] = useState<string>("canvas2d-plate-tracker-v1");

  const [videoAnalysis, setVideoAnalysis] = useState<LiftVbtAnalysis | null>(null);
  const [videoFrames, setVideoFrames] = useState<LiftOverlayFrame[]>([]);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number }>({ w: 480, h: 640 });
  const [liveFraming, setLiveFraming] = useState<FramingAssessment | null>(null);
  const [clipFraming, setClipFraming] = useState<FramingAssessment | null>(null);
  const [framingPreview, setFramingPreview] = useState<FramingPreviewPreset | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Live Metric + HomeCourt AR state
  const [liveSimActive, setLiveSimActive] = useState<boolean>(false);
  const [liveLiftSnap, setLiveLiftSnap] = useState<LiveLiftSnapshot | null>(null);
  const [audioOn, setAudioOn] = useState<boolean>(true);
  const [voiceOn, setVoiceOn] = useState<boolean>(false);
  const [liveSessionSec, setLiveSessionSec] = useState<number>(0);

  const liftPreviewAssessment = useMemo(
    () => (framingPreview ? buildFramingPreviewScenario("lift", framingPreview) : null),
    [framingPreview]
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const demoProgressRef = useRef<number>(0);
  const lastFrameRef = useRef<number>(0);
  const liveLiftOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const liveLiftTrackerRef = useRef<LiveLiftTracker | null>(null);
  const audioCoachRef = useRef<LiveAudioCoach>(new LiveAudioCoach(true, false));

  useEffect(() => {
    audioCoachRef.current.audioEnabled = audioOn;
    audioCoachRef.current.voiceEnabled = voiceOn;
  }, [audioOn, voiceOn]);

  const ensureLiftTracker = () => {
    if (!liveLiftTrackerRef.current) {
      liveLiftTrackerRef.current = new LiveLiftTracker({
        exerciseKey,
        loadKg,
        plateDiameterMm: plateMm,
        stopLossPct,
      });
    } else {
      liveLiftTrackerRef.current.updateOptions({
        exerciseKey,
        loadKg,
        plateDiameterMm: plateMm,
        stopLossPct,
      });
    }
    return liveLiftTrackerRef.current;
  };

  useEffect(() => {
    if (!cameraActive && !liveSimActive) {
      setLiveSessionSec(0);
      return;
    }
    const startAt = Date.now();
    const id = window.setInterval(() => {
      setLiveSessionSec(Math.floor((Date.now() - startAt) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [cameraActive, liveSimActive]);

  // Real-time ~25fps plate tracking + live velocity feedback during active camera capture
  useEffect(() => {
    if (!cameraActive) return;
    const tracker = ensureLiftTracker();
    tracker.reset();
    setLiveLiftSnap(tracker.getSnapshot());
    if (!liveLiftOffscreenRef.current) {
      liveLiftOffscreenRef.current = document.createElement("canvas");
    }
    const startMs = performance.now();
    const timer = window.setInterval(() => {
      const vid = liveVideoRef.current;
      if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
      const scale = Math.min(1, 180 / Math.max(vid.videoWidth, vid.videoHeight));
      const sw = Math.max(32, Math.round(vid.videoWidth * scale));
      const sh = Math.max(32, Math.round(vid.videoHeight * scale));
      const off = liveLiftOffscreenRef.current!;
      if (off.width !== sw || off.height !== sh) {
        off.width = sw;
        off.height = sh;
      }
      const offCtx = off.getContext("2d", { willReadFrequently: true });
      if (!offCtx) return;
      offCtx.drawImage(vid, 0, 0, sw, sh);
      const { snapshot, event } = tracker.processFrame(offCtx, sw, sh, (performance.now() - startMs) / 1000);
      setLiveLiftSnap(snapshot);
      const coach = audioCoachRef.current;
      if (event === "locked") {
        coach.playLockCue();
      } else if (event === "zone_hit" && snapshot.lastRep) {
        coach.playTargetHitCue(false);
        coach.speak(`${snapshot.lastRep.meanVelMs.toFixed(2)}`);
      } else if (event === "rep" && snapshot.lastRep) {
        coach.playLockCue();
        coach.speak(`${snapshot.lastRep.meanVelMs.toFixed(2)}`);
      } else if (event === "stop_loss" && snapshot.lastRep) {
        coach.playZoneWarnCue();
        coach.speak(`Stop set. ${Math.round(snapshot.lastRep.velocityLossPct)} percent drop.`);
      }
    }, 40);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive, exerciseKey, loadKg, plateMm, stopLossPct]);

  const handleSimLiveLiftRep = () => {
    setFramingPreview(null);
    const tracker = ensureLiftTracker();
    if (!liveSimActive) {
      tracker.reset();
      setLiveSimActive(true);
    }
    const { snapshot, event } = tracker.simulateRep();
    setLiveLiftSnap(snapshot);
    const coach = audioCoachRef.current;
    if (event === "stop_loss" && snapshot.lastRep) {
      coach.playZoneWarnCue();
      coach.speak(`Stop set. ${Math.round(snapshot.lastRep.velocityLossPct)} percent drop.`);
    } else if (event === "zone_hit" && snapshot.lastRep) {
      coach.playTargetHitCue(false);
      coach.speak(`${snapshot.lastRep.meanVelMs.toFixed(2)}`);
    } else if (snapshot.lastRep) {
      coach.playLockCue();
      coach.speak(`${snapshot.lastRep.meanVelMs.toFixed(2)}`);
    }
    setSourceLabel(`Live AR Sim · ${snapshot.repCount} ${snapshot.repCount === 1 ? "Rep" : "Reps"}`);
  };

  // Calibrated 5-rep demo scaled to selected plateMm
  const demoData = useMemo(() => {
    const base = buildCalibratedLiftDemo(exerciseKey, loadKg);
    if (plateMm === 450) return base;
    const scaledPlatePx = Math.round(base.pxPerMeter * (plateMm / 1000));
    const adjustedSamples: BarbellSample[] = base.samples.map((s) => ({
      ...s,
      plateDiameterPx: scaledPlatePx,
    }));
    const reanalyzed = analyzeBarbellTrajectory(
      adjustedSamples,
      loadKg,
      plateMm,
      exerciseKey,
      { fps: base.fps }
    );
    return {
      ...base,
      plateDiameterPx: scaledPlatePx,
      samples: adjustedSamples,
      analysis: reanalyzed,
    };
  }, [exerciseKey, loadKg, plateMm]);

  const analysis = sourceMode === "video" && videoAnalysis ? videoAnalysis : demoData.analysis;

  // Cleanup camera & video object URLs on unmount
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
      }
    };
  }, [videoUrl]);

  // Reset demo note when switching exercises/calibration
  useEffect(() => {
    if (sourceMode === "demo") {
      setSourceLabel(`Calibrated 5-Rep Demo · ${EXERCISE_VBT_PROFILES[exerciseKey].label}`);
      setActiveDetector("canvas2d-plate-tracker-v1");
    }
  }, [exerciseKey, sourceMode]);

  // Live Canvas2D rendering loop for plate bbox + velocity-colored vertical bar path
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || cameraActive) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;

    const draw = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(240, Math.round(rect.width || 360));
      const cssH = Math.max(360, Math.round(rect.height || 640));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      if (sourceMode === "demo") {
        // Subtle matte calibrated backdrop grid
        ctx.fillStyle = "#090c08";
        ctx.fillRect(0, 0, cssW, cssH);
        ctx.strokeStyle = "rgba(255,255,255,0.05)";
        ctx.lineWidth = 1;
        for (let gx = 40; gx < cssW; gx += 40) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, cssH);
          ctx.stroke();
        }
        for (let gy = 40; gy < cssH; gy += 40) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(cssW, gy);
          ctx.stroke();
        }

        // Reference vertical plumb line
        const centerStageX = cssW * 0.5;
        ctx.strokeStyle = "rgba(255,255,255,0.14)";
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(centerStageX, cssH * 0.14);
        ctx.lineTo(centerStageX, cssH * 0.68);
        ctx.stroke();
        ctx.setLineDash([]);

        const samples = demoData.samples;
        const totalDur = samples[samples.length - 1]?.t ?? 1;
        if (lastFrameRef.current === 0) lastFrameRef.current = now;
        const dt = (now - lastFrameRef.current) / 1000;
        lastFrameRef.current = now;

        if (isPlaying && !prefersReduced) {
          demoProgressRef.current = (demoProgressRef.current + dt) % Math.max(1, totalDur);
        } else if (prefersReduced && demoProgressRef.current === 0) {
          demoProgressRef.current = totalDur * 0.85;
        }

        const curTime = demoProgressRef.current;
        let curIdx = samples.findIndex((s) => s.t >= curTime);
        if (curIdx < 0) curIdx = samples.length - 1;

        const minY = Math.min(...samples.map((s) => s.y));
        const maxY = Math.max(...samples.map((s) => s.y));
        const minX = Math.min(...samples.map((s) => s.x));
        const maxX = Math.max(...samples.map((s) => s.x));
        const spanY = Math.max(1, maxY - minY);
        const spanX = Math.max(1, maxX - minX);

        const toStageX = (x: number) =>
          centerStageX + ((x - (minX + maxX) / 2) / Math.max(20, spanX)) * Math.min(cssW * 0.24, 72);
        const toStageY = (y: number) => cssH * 0.2 + ((y - minY) / spanY) * (cssH * 0.38);

        // Compute velocity color along trail
        const bestVel = Math.max(0.2, demoData.analysis.bestMeanVelMs ?? 0.6);
        const startTrail = Math.max(1, curIdx - 180);
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        for (let i = startTrail; i <= curIdx; i++) {
          const a = samples[i - 1];
          const b = samples[i];
          if (!a || !b) continue;
          const segDt = Math.max(0.008, b.t - a.t);
          const upVel = -((b.y - a.y) / demoData.pxPerMeter) / segDt;
          const lossEst = upVel > 0.05 ? Math.max(0, ((bestVel - upVel) / bestVel) * 100) : 0;
          ctx.strokeStyle =
            upVel > 0.06
              ? velocityColor(upVel, lossEst, stopLossPct)
              : "rgba(148, 163, 184, 0.42)";
          ctx.beginPath();
          ctx.moveTo(toStageX(a.x), toStageY(a.y));
          ctx.lineTo(toStageX(b.x), toStageY(b.y));
          ctx.stroke();
        }

        // Draw plate calibration ring & bounding box at current sample
        const curSample = samples[curIdx] ?? samples[0];
        if (curSample) {
          const px = toStageX(curSample.x);
          const py = toStageY(curSample.y);
          const radius = Math.max(28, Math.min(54, cssW * 0.13 * (plateMm / 450)));

          // Plate fill & steel hub
          ctx.fillStyle = "rgba(15, 23, 18, 0.85)";
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "#22c55e";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = "rgba(255,255,255,0.28)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, radius * 0.28, 0, Math.PI * 2);
          ctx.stroke();

          // Bounding box around plate
          ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
          ctx.lineWidth = 1.6;
          ctx.strokeRect(px - radius - 3, py - radius - 3, (radius + 3) * 2, (radius + 3) * 2);

          // Plate label pill
          ctx.fillStyle = "rgba(11, 13, 10, 0.88)";
          ctx.fillRect(px - 36, py - radius - 22, 72, 16);
          ctx.fillStyle = "#38bdf8";
          ctx.font = "700 10px monospace";
          ctx.textAlign = "center";
          ctx.fillText(`${plateMm}mm PLATE`, px, py - radius - 10);

          // Current rep badge
          const activeRep = demoData.analysis.reps.find(
            (r) => curTime >= r.startSec && curTime <= r.lockoutSec + 0.35
          );
          if (activeRep) {
            const col = velocityColor(activeRep.meanVelMs, activeRep.velocityLossPct, stopLossPct);
            ctx.fillStyle = "rgba(11, 13, 10, 0.88)";
            ctx.fillRect(px + radius + 10, py - 14, 92, 26);
            ctx.strokeStyle = col;
            ctx.lineWidth = 1;
            ctx.strokeRect(px + radius + 10, py - 14, 92, 26);
            ctx.fillStyle = col;
            ctx.font = "700 11px monospace";
            ctx.textAlign = "left";
            ctx.fillText(`R${activeRep.repNumber} ${activeRep.meanVelMs.toFixed(2)}m/s`, px + radius + 16, py + 3);
          }
        }
      } else if (videoFrames.length > 0) {
        // Real uploaded/recorded video overlay synced to video.currentTime
        const t = videoRef.current?.currentTime ?? 0;
        let idx = videoFrames.findIndex((f) => f.timeSec >= t);
        if (idx < 0) idx = videoFrames.length - 1;
        const frame = videoFrames[idx];
        const sx = cssW / Math.max(1, videoDims.w);
        const sy = cssH / Math.max(1, videoDims.h);

        // Velocity-colored bar path trace up to current frame
        const bestV = Math.max(0.2, analysis.bestMeanVelMs ?? 0.6);
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        for (let i = Math.max(1, idx - 120); i <= idx; i++) {
          const prev = videoFrames[i - 1];
          const curr = videoFrames[i];
          if (!prev || !curr) continue;
          const dtSeg = Math.max(0.01, curr.timeSec - prev.timeSec);
          const upVel = -((curr.center.y - prev.center.y) / Math.max(1, analysis.pxPerMeter ?? 180)) / dtSeg;
          const lossEst = upVel > 0.05 ? Math.max(0, ((bestV - upVel) / bestV) * 100) : 0;
          ctx.strokeStyle =
            upVel > 0.06
              ? velocityColor(upVel, lossEst, stopLossPct)
              : "rgba(255,255,255,0.38)";
          ctx.beginPath();
          ctx.moveTo(prev.center.x * sx, prev.center.y * sy);
          ctx.lineTo(curr.center.x * sx, curr.center.y * sy);
          ctx.stroke();
        }

        if (frame) {
          const bx = frame.bbox.x * sx;
          const by = frame.bbox.y * sy;
          const bw = frame.bbox.width * sx;
          const bh = frame.bbox.height * sy;
          const cx = frame.center.x * sx;
          const cy = frame.center.y * sy;
          const rad = (frame.diameterPx * 0.5) * ((sx + sy) * 0.5);

          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 2;
          ctx.strokeRect(bx, by, bw, bh);

          ctx.strokeStyle = "#22c55e";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(8, rad), 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = "rgba(11,13,10,0.85)";
          ctx.fillRect(bx, Math.max(4, by - 18), 86, 16);
          ctx.fillStyle = "#38bdf8";
          ctx.font = "700 10px monospace";
          ctx.textAlign = "left";
          ctx.fillText(`${plateMm}mm ${Math.round(frame.confidence * 100)}%`, bx + 4, Math.max(15, by - 6));
        }
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [analysis, cameraActive, demoData, isPlaying, plateMm, sourceMode, stopLossPct, videoDims, videoFrames]);

  const stopCamera = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) t.stop();
      streamRef.current = null;
    }
    setCameraActive(false);
    setIsRecording(false);
    setLiveFraming(null);
  };

  const runVideoLiftAnalysis = async (url: string, label: string) => {
    setAnalyzing(true);
    setProgressPct(0);
    setFallbackNote(null);
    setSaveFeedback(null);
    try {
      const probe = document.createElement("video");
      probe.src = url;
      probe.muted = true;
      probe.playsInline = true;
      const res = await analyzeVideoForLiftVbt(probe, {
        loadKg,
        plateDiameterMm: plateMm,
        exerciseKey,
        fps,
        enableRoboflowSeed: true,
        onProgress: (p) => setProgressPct(p),
      });
      setVideoAnalysis(res.analysis);
      setVideoFrames(res.frames);
      setVideoDims({ w: res.width, h: res.height });
      setActiveDetector(res.detectorModel);
      setClipFraming(res.framingReport);
      if (res.fallbackReason) setFallbackNote(res.fallbackReason);
      setSourceLabel(label);
    } catch {
      setFallbackNote("Video analysis failed — try a brighter perpendicular clip or run the calibrated demo.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopCamera();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setSourceMode("video");
    setIsPlaying(false);
    setClipFraming(null);
    setFramingPreview(null);
    await runVideoLiftAnalysis(nextUrl, file.name);
  };

  const startCamera = async () => {
    setCameraError(null);
    setSaveFeedback(null);
    setFramingPreview(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Rear camera capture requires HTTPS or a modern mobile browser.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          frameRate: { ideal: fps },
          width: { ideal: 1080 },
          height: { ideal: 1920 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          void liveVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : "Could not open camera.");
    }
  };

  const toggleRecording = () => {
    if (!streamRef.current) return;
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "video/mp4";
    const rec = new MediaRecorder(streamRef.current, { mimeType });
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      const nextUrl = URL.createObjectURL(blob);
      setVideoUrl(nextUrl);
      setSourceMode("video");
      stopCamera();
      await runVideoLiftAnalysis(nextUrl, `Camera Clip · ${fps}fps`);
    };
    recorderRef.current = rec;
    rec.start();
    setIsRecording(true);
  };

  const loadDemo = () => {
    stopCamera();
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
      setVideoUrl(null);
    }
    setVideoAnalysis(null);
    setVideoFrames([]);
    setClipFraming(null);
    setFramingPreview(null);
    setLiveSimActive(false);
    setLiveLiftSnap(null);
    liveLiftTrackerRef.current?.reset();
    setSourceMode("demo");
    setFallbackNote(null);
    setSaveFeedback(null);
    setIsPlaying(true);
    demoProgressRef.current = 0;
  };

  const togglePlayback = () => {
    if (sourceMode === "video" && videoRef.current) {
      const vid = videoRef.current;
      if (vid.paused) {
        void vid.play().catch(() => {});
        setIsPlaying(true);
      } else {
        vid.pause();
        setIsPlaying(false);
      }
      return;
    }
    setIsPlaying((p) => !p);
  };

  const handleSave = async () => {
    if (saving || analysis.repCount === 0) return;
    setSaving(true);
    setSaveFeedback(null);
    const entryBase: Omit<LiftVbtSessionRecord, "id" | "syncStatus" | "manilaDate"> = {
      profileId: profileId || "guest",
      exercise: exerciseKey,
      loadKg: Math.round(loadKg * 10) / 10,
      plateMm,
      repCount: analysis.repCount,
      bestMeanVelMs: analysis.bestMeanVelMs ?? 0,
      avgMeanVelMs: analysis.avgMeanVelMs ?? 0,
      peakVelMs: analysis.peakVelMs ?? 0,
      velocityLossPct: analysis.velocityLossPct,
      fatigueZone: analysis.fatigueZone,
      avgRomCm: analysis.avgRomCm ?? 0,
      estimated1RmKg: analysis.estimated1RmKg,
      reps: analysis.reps.map((r) => ({
        repNumber: r.repNumber,
        meanVelMs: r.meanVelMs,
        peakVelMs: r.peakVelMs,
        romCm: r.romCm,
        eccSec: r.eccentricSec,
        pauseSec: r.pauseSec,
        concSec: r.concentricSec,
        velocityLossPct: r.velocityLossPct,
      })),
      barPathPreview: analysis.barPathNormalized.map((pt) => ({
        x: pt.x,
        y: pt.y,
        v: pt.v,
      })),
      detectorModel: activeDetector,
      createdAt: new Date().toISOString(),
    };

    try {
      if (onSaveLiftSession && profileId) {
        await onSaveLiftSession(entryBase);
      } else {
        const guestEntry: LiftVbtSessionRecord = {
          ...entryBase,
          id: `guest-vbt-${Date.now()}`,
          manilaDate: getManilaDateKey(),
          syncStatus: "pending",
        };
        const updated = [guestEntry, ...guestLifts];
        setGuestLifts(updated);
        persistGuestLifts(updated);
      }
      setSaveFeedback(
        `Saved ${EXERCISE_VBT_PROFILES[exerciseKey].label} (${analysis.repCount} reps · ${(analysis.bestMeanVelMs ?? 0).toFixed(2)} m/s best).`
      );
    } finally {
      setSaving(false);
    }
  };

  const e1RmBadge =
    analysis.e1RmMethod === "sanchez_medina_2017_mv_quadratic"
      ? { label: "verified", tone: "is-good", note: "Sánchez-Medina 2017 MV quadratic" }
      : analysis.e1RmMethod === "estimated_linear"
        ? { label: "estimated", tone: "is-warn", note: "Provisional linear slope" }
        : { label: "N/A", tone: "is-neutral", note: "Ballistic / Olympic — track PV & MV" };

  const loadDisplayVal = weightUnit === "lb" ? Math.round(kgToLb(loadKg)) : Math.round(loadKg * 10) / 10;
  const hitStopThreshold = analysis.velocityLossPct >= stopLossPct;
  const activeProfile = EXERCISE_VBT_PROFILES[exerciseKey];

  return (
    <div className="vbt-shell">
      {/* Controls */}
      <div className="dcard vbt-controls-grid">
        <label className="vbt-field">
          <span>Exercise</span>
          <select
            value={exerciseKey}
            onChange={(e) => setExerciseKey(e.target.value as LiftExerciseKey)}
          >
            {EXERCISE_KEYS.map((key) => (
              <option key={key} value={key}>
                {EXERCISE_VBT_PROFILES[key].label}
              </option>
            ))}
          </select>
        </label>

        <label className="vbt-field">
          <span>Load ({weightUnit})</span>
          <input
            type="number"
            min={1}
            max={weightUnit === "lb" ? 1100 : 500}
            step={weightUnit === "lb" ? 5 : 2.5}
            value={loadDisplayVal}
            onChange={(e) => {
              const raw = Number(e.target.value);
              if (Number.isFinite(raw) && raw > 0) {
                setLoadKg(weightUnit === "lb" ? lbToKg(raw) : raw);
              }
            }}
          />
        </label>

        <label className="vbt-field">
          <span>Plate Calibration</span>
          <select value={plateMm} onChange={(e) => setPlateMm(Number(e.target.value))}>
            {PLATE_MM_OPTIONS.map((mm) => (
              <option key={mm} value={mm}>
                {mm} mm{mm === 450 ? " (IWF Std)" : ""}
              </option>
            ))}
          </select>
        </label>

        <label className="vbt-field">
          <span>Capture FPS</span>
          <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
            <option value={120}>120 fps</option>
            <option value={240}>240 fps</option>
          </select>
        </label>

        <div className="vbt-field">
          <span>Velocity-Loss Stop</span>
          <div className="vbt-threshold-row">
            {STOP_LOSS_OPTIONS.map((pct) => (
              <button
                key={pct}
                type="button"
                className={`mini-pill ${stopLossPct === pct ? "is-active" : ""}`}
                onClick={() => setStopLossPct(pct)}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Source Bar */}
      <div className="ja-source-bar">
        {!cameraActive ? (
          <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={startCamera}>
            <Icon name="video" size={15} /> Film Lift ({fps}fps)
          </button>
        ) : (
          <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={stopCamera}>
            Stop Camera
          </button>
        )}

        <label className="fa-btn fa-btn--ghost fa-btn--small" style={{ cursor: "pointer" }}>
          <Icon name="upload" size={15} /> Upload Lift Video
          <input type="file" accept="video/*" onChange={handleUploadFile} style={{ display: "none" }} />
        </label>

        <button
          type="button"
          className={`mini-pill ${liveSimActive ? "is-active" : ""}`}
          onClick={handleSimLiveLiftRep}
        >
          <Icon name="zap" size={14} /> {liveSimActive ? "Next Sim Rep" : "Sim Live Rep"}
        </button>

        {liveSimActive && (
          <button
            type="button"
            className="mini-pill"
            onClick={() => {
              setLiveSimActive(false);
              setLiveLiftSnap(null);
              liveLiftTrackerRef.current?.reset();
            }}
          >
            Exit Sim
          </button>
        )}

        <button type="button" className="mini-pill" onClick={loadDemo}>
          Calibrated 5-Rep Demo
        </button>
      </div>

      {cameraError && <p className="field-error" style={{ margin: 0 }}>{cameraError}</p>}

      {analyzing && (
        <div className="vbt-progress-bar" aria-live="polite">
          <div className="vbt-progress-fill" style={{ width: `${progressPct}%` }} />
          <span>Tracking {plateMm} mm plate &amp; smoothing trajectory... {progressPct}%</span>
        </div>
      )}

      {fallbackNote && (
        <div className="mlab-warning-banner">
          <span>{fallbackNote}</span>
        </div>
      )}

      {/* Full Portrait Stage */}
      <div className="ja-portrait-column">
        {!cameraActive && (
          <FramingStatusBadge
            assessment={clipFraming}
            previewPreset={framingPreview}
            onSelectPreview={setFramingPreview}
            compact
          />
        )}
        <div className="ja-stage ja-stage--portrait vbt-stage">
          {cameraActive ? (
            <div className="ja-camera-live">
              <video ref={liveVideoRef} playsInline muted className="ja-video ja-video--live" />
              <CameraFramingGuide
                mode="lift"
                videoRef={liveVideoRef}
                active={cameraActive && (!liveFraming?.ready || liveLiftSnap?.phase === "searching")}
                onAssessmentChange={setLiveFraming}
              />
              <LiveMetricArHud
                suite="lift"
                active={cameraActive}
                sessionElapsedSec={liveSessionSec}
                statusLabel={
                  liveLiftSnap?.stopTriggered
                    ? `STOP -${Math.round(liveLiftSnap.velocityLossPct)}%`
                    : liveLiftSnap?.phase === "concentric"
                      ? "DRIVE"
                      : liveLiftSnap?.phase === "locked"
                        ? "LOCKED"
                        : "SEARCHING"
                }
                statusTone={
                  liveLiftSnap?.stopTriggered
                    ? "warn"
                    : liveLiftSnap?.phase === "locked" || liveLiftSnap?.phase === "concentric"
                      ? "active"
                      : "idle"
                }
                counterLabel="REPS"
                counterValue={String(liveLiftSnap?.repCount ?? 0).padStart(2, "0")}
                streakCount={liveLiftSnap?.streakCount ?? 0}
                streakLabel="IN ZONE"
                flash={liveLiftSnap?.flash ?? null}
                audioEnabled={audioOn}
                voiceEnabled={voiceOn}
                onToggleAudio={() => setAudioOn((v) => !v)}
                onToggleVoice={() => setVoiceOn((v) => !v)}
                liftSnapshot={liveLiftSnap}
                stopLossPct={stopLossPct}
              />
              <div className="ja-camera-controls">
                <button
                  type="button"
                  className={`fa-btn ${
                    isRecording
                      ? "fa-btn--danger-ghost"
                      : liveFraming && !liveFraming.ready
                        ? "fg-record-warn"
                        : "fa-btn--primary"
                  }`}
                  onClick={toggleRecording}
                >
                  {isRecording
                    ? "Stop & Analyze Set"
                    : liveFraming && !liveFraming.ready
                      ? "Record Anyway · Adjust Frame"
                      : "Start Recording Lift"}
                </button>
              </div>
            </div>
          ) : (
            <>
              {videoUrl && (
                <video
                  ref={videoRef}
                  src={videoUrl}
                  playsInline
                  muted
                  loop
                  onEnded={() => setIsPlaying(false)}
                  className="ja-video"
                />
              )}
              <canvas ref={canvasRef} className="mlab-cv-canvas" aria-label="Barbell plate and bar path overlay" />

              {liftPreviewAssessment && (
                <CameraFramingGuide
                  mode="lift"
                  active={false}
                  previewAssessment={liftPreviewAssessment}
                />
              )}

              {liveSimActive && liveLiftSnap && (
                <LiveMetricArHud
                  suite="lift"
                  active={liveSimActive}
                  sessionElapsedSec={liveSessionSec}
                  statusLabel={
                    liveLiftSnap.stopTriggered
                      ? `STOP -${Math.round(liveLiftSnap.velocityLossPct)}%`
                      : "LIVE VBT SIM"
                  }
                  statusTone={liveLiftSnap.stopTriggered ? "warn" : "active"}
                  counterLabel="REPS"
                  counterValue={String(liveLiftSnap.repCount).padStart(2, "0")}
                  streakCount={liveLiftSnap.streakCount}
                  streakLabel="IN ZONE"
                  flash={liveLiftSnap.flash}
                  audioEnabled={audioOn}
                  voiceEnabled={voiceOn}
                  onToggleAudio={() => setAudioOn((v) => !v)}
                  onToggleVoice={() => setVoiceOn((v) => !v)}
                  liftSnapshot={liveLiftSnap}
                  stopLossPct={stopLossPct}
                />
              )}

              {!liveSimActive && (
                <div className="ja-stage-top-meta">
                  <span className="ja-demo-pill">{sourceLabel}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`mlab-detector-pill ${detectorLabel !== "Offline CV" ? "is-cloud" : ""}`}
                      onClick={onOpenCvDrawer}
                      style={{ pointerEvents: "auto", cursor: onOpenCvDrawer ? "pointer" : "default" }}
                    >
                      {detectorLabel}
                    </button>
                    <button type="button" className="ja-stage-play-btn" onClick={togglePlayback}>
                      {isPlaying ? "Pause" : "Play"}
                    </button>
                  </div>
                </div>
              )}

              <div className="ja-hud-overlay" aria-live="polite">
                <div className="vbt-legend">
                  <span><i className="vbt-legend-dot is-fast" />Fast / Power</span>
                  <span><i className="vbt-legend-dot is-mod" />Moderate</span>
                  <span><i className="vbt-legend-dot is-slow" />Fatigue Drop</span>
                </div>

                <div className="vbt-hud-grid">
                  <div className="vbt-hud-tile">
                    <span>MEAN VEL</span>
                    <strong style={{ color: "#22c55e" }}>
                      {analysis.bestMeanVelMs !== null ? `${analysis.bestMeanVelMs.toFixed(2)}` : "—"}
                    </strong>
                    <small>m/s best</small>
                  </div>
                  <div className="vbt-hud-tile">
                    <span>PEAK VEL</span>
                    <strong>
                      {analysis.peakVelMs !== null ? `${analysis.peakVelMs.toFixed(2)}` : "—"}
                    </strong>
                    <small>m/s</small>
                  </div>
                  <div className="vbt-hud-tile">
                    <span>VEL LOSS</span>
                    <strong style={{ color: hitStopThreshold ? "#ef4444" : "#f59e0b" }}>
                      {analysis.velocityLossPct.toFixed(1)}%
                    </strong>
                    <small>{hitStopThreshold ? `>= ${stopLossPct}% stop` : `limit ${stopLossPct}%`}</small>
                  </div>
                  <div className="vbt-hud-tile">
                    <span>ROM</span>
                    <strong>{analysis.avgRomCm !== null ? `${analysis.avgRomCm.toFixed(1)}` : "—"}</strong>
                    <small>cm avg</small>
                  </div>
                  <div className="vbt-hud-tile">
                    <span>
                      e1RM <em className={`mlab-formula-pill ${e1RmBadge.tone}`}>{e1RmBadge.label}</em>
                    </span>
                    <strong>
                      {analysis.estimated1RmKg !== null
                        ? formatLoadDisplay(analysis.estimated1RmKg, weightUnit)
                        : "N/A"}
                    </strong>
                    <small>{e1RmBadge.note}</small>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Save / Discard */}
        <div className="ja-save-row">
          <button type="button" className="fa-btn fa-btn--ghost" onClick={loadDemo}>
            Discard
          </button>
          <button
            type="button"
            className="fa-btn fa-btn--primary"
            disabled={saving || analysis.repCount === 0}
            onClick={() => void handleSave()}
          >
            {saving ? "Saving..." : "Save Set"}
          </button>
        </div>

        {saveFeedback && (
          <p style={{ color: "var(--fa-green)", fontSize: "0.82rem", fontWeight: 600, margin: 0, textAlign: "center" }}>
            {saveFeedback}
          </p>
        )}
      </div>

      {/* Warnings & Physics Notes */}
      {(analysis.warnings.length > 0 || activeProfile.notes) && (
        <div className="mlab-warning-banner">
          <span>
            {analysis.warnings[0] ?? activeProfile.notes}
          </span>
        </div>
      )}

      {/* Rep-by-Rep Velocity Decay Chart */}
      <div className="dcard vbt-chart-card">
        <div className="ja-chart-head">
          <strong>REP VELOCITY DECAY ({analysis.repCount} REPS)</strong>
          <span className={`mlab-flag ${hitStopThreshold ? "is-high" : analysis.velocityLossPct <= 10 ? "is-good" : "is-warn"}`}>
            {analysis.fatigueLabel}
          </span>
        </div>
        <RepDecayChart analysis={analysis} stopLossPct={stopLossPct} />
      </div>

      {/* Recent Lift VBT History */}
      <div className="dcard vbt-history">
        <div className="ja-chart-head">
          <strong>RECENT LIFT VBT SESSIONS ({effectiveSessions.length})</strong>
          <span className="muted" style={{ fontSize: "0.75rem" }}>Saved locally &amp; synced</span>
        </div>
        {effectiveSessions.length === 0 ? (
          <p className="muted" style={{ fontSize: "0.84rem", margin: 0 }}>
            No saved Lift VBT sets yet. Save the calibrated 5-rep demo or upload a barbell video.
          </p>
        ) : (
          effectiveSessions.slice(0, 8).map((rec) => (
            <div key={rec.id} className="vbt-history-row">
              <div>
                <strong>
                  {exerciseDisplayName(rec.exercise)} · {formatLoadDisplay(rec.loadKg, weightUnit)}
                </strong>
                <span>
                  {rec.repCount} reps · Best {rec.bestMeanVelMs.toFixed(2)} m/s · Loss {rec.velocityLossPct.toFixed(1)}% · ROM {rec.avgRomCm.toFixed(1)} cm
                  {rec.estimated1RmKg !== null ? ` · e1RM ${formatLoadDisplay(rec.estimated1RmKg, weightUnit)}` : ""}
                </span>
              </div>
              <small className="muted">{rec.manilaDate}</small>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
