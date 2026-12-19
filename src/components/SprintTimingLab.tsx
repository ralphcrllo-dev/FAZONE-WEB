import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildFramingPreviewScenario,
  type FramingAssessment,
  type FramingPreviewPreset,
} from "../cv/framingGuide";
import {
  LiveAudioCoach,
  LiveSprintTracker,
  type LiveSprintSnapshot,
} from "../cv/liveMetricEngine";
import { analyzeVideoForSprint, type SprintOverlayFrame } from "../cv/visionEngine";
import {
  buildCalibratedSprintDemo,
  SPRINT_DRILL_SPECS,
  type SprintAnalysis,
  type SprintDrillKey,
} from "../data/metricPhysics";
import { getManilaDateKey, type SprintSessionRecord } from "../db/fazoneDb";
import { CameraFramingGuide, FramingStatusBadge } from "./CameraFramingGuide";
import { Icon } from "./Icons";
import LiveMetricArHud from "./LiveMetricArHud";

const GUEST_SPRINTS_KEY = "fazone_measure_guest_sprints_v1";
const DRILL_KEYS: readonly SprintDrillKey[] = [
  "10m",
  "20m",
  "30m",
  "5-0-5",
  "t_test",
  "pro_agility",
];

function loadGuestSprints(): SprintSessionRecord[] {
  try {
    const raw = window.localStorage.getItem(GUEST_SPRINTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SprintSessionRecord[]) : [];
  } catch {
    return [];
  }
}

function persistGuestSprints(items: SprintSessionRecord[]): void {
  try {
    window.localStorage.setItem(GUEST_SPRINTS_KEY, JSON.stringify(items.slice(-40)));
  } catch {
    // Ignore storage restriction errors in private browsing
  }
}

function formatDrillShort(drill: string): string {
  if (drill === "10m") return "10m Sprint";
  if (drill === "20m") return "20m Sprint";
  if (drill === "30m") return "30m Sprint";
  if (drill === "5-0-5") return "5-0-5 Agility";
  if (drill === "t_test") return "T-Test";
  if (drill === "pro_agility") return "Pro Agility";
  return drill;
}

function SplitVelocityCurve({ analysis }: { analysis: SprintAnalysis }) {
  const pts = analysis.velocityCurve;
  if (pts.length < 2) {
    return (
      <div className="ja-chart-empty">
        <span className="muted">Align Start &amp; Finish gates and run analysis to chart the velocity curve.</span>
      </div>
    );
  }

  const width = 560;
  const height = 186;
  const padL = 44;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxDist = Math.max(1, pts[pts.length - 1]?.distanceM ?? analysis.distanceM);
  const maxSpeed = Math.max(4, Math.ceil(Math.max(...pts.map((p) => p.speedMs)) * 1.15));

  const coords = pts.map((p) => ({
    x: padL + (p.distanceM / maxDist) * innerW,
    y: padT + (1 - p.speedMs / maxSpeed) * innerH,
    p,
  }));
  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  const areaPath = `${linePath} L${last.x.toFixed(1)},${padT + innerH} L${first.x.toFixed(1)},${padT + innerH} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="spr-curve-chart"
      role="img"
      aria-label="Sprint split velocity curve"
    >
      <defs>
        <linearGradient id="sprVelGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {[maxSpeed, maxSpeed * 0.5, 0].map((val, i) => {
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
              {val.toFixed(1)}
            </text>
          </g>
        );
      })}

      <path d={areaPath} fill="url(#sprVelGrad)" />
      <path
        d={linePath}
        fill="none"
        stroke="#38bdf8"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {coords.map((c, idx) => (
        <g key={idx}>
          <circle cx={c.x} cy={c.y} r="4" fill="#0b0d0a" stroke="#38bdf8" strokeWidth="2" />
          {idx > 0 && (
            <text
              x={c.x}
              y={Math.max(12, c.y - 8)}
              textAnchor="middle"
              fill="#e2e8f0"
              fontSize="9.5"
              fontFamily="var(--fa-mono)"
            >
              {c.p.speedMs.toFixed(1)}
            </text>
          )}
          <text
            x={c.x}
            y={height - 8}
            textAnchor="middle"
            fill="rgba(220,224,218,0.62)"
            fontSize="10"
          >
            {Math.round(c.p.distanceM * 10) / 10}m
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function SprintTimingLab({
  profileId,
  sprintSessions,
  onSaveSprintSession,
  detectorLabel = "Offline CV",
  onOpenCvDrawer,
}: {
  profileId?: string;
  sprintSessions?: SprintSessionRecord[];
  onSaveSprintSession?: (
    entry: Omit<SprintSessionRecord, "id" | "syncStatus" | "manilaDate">
  ) => Promise<void> | void;
  detectorLabel?: string;
  onOpenCvDrawer?: () => void;
}) {
  const [drill, setDrill] = useState<SprintDrillKey>("30m");
  const [fps, setFps] = useState<number>(120);
  const [startGatePct, setStartGatePct] = useState<number>(16);
  const [finishGatePct, setFinishGatePct] = useState<number>(84);

  const [guestSprints, setGuestSprints] = useState<SprintSessionRecord[]>(() => loadGuestSprints());
  const effectiveSessions = sprintSessions ?? guestSprints;

  const [sourceMode, setSourceMode] = useState<"demo" | "video">("demo");
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>("Calibrated 30m Demo");
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [activeDetector, setActiveDetector] = useState<string>("canvas2d-sprint-gate-v1");

  const [videoAnalysis, setVideoAnalysis] = useState<SprintAnalysis | null>(null);
  const [videoFrames, setVideoFrames] = useState<SprintOverlayFrame[]>([]);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number }>({ w: 480, h: 270 });
  const [liveFraming, setLiveFraming] = useState<FramingAssessment | null>(null);
  const [clipFraming, setClipFraming] = useState<FramingAssessment | null>(null);
  const [framingPreview, setFramingPreview] = useState<FramingPreviewPreset | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Live Metric + HomeCourt AR state
  const [liveSimActive, setLiveSimActive] = useState<boolean>(false);
  const [liveSprintSnap, setLiveSprintSnap] = useState<LiveSprintSnapshot | null>(null);
  const [audioOn, setAudioOn] = useState<boolean>(true);
  const [voiceOn, setVoiceOn] = useState<boolean>(false);
  const [liveSessionSec, setLiveSessionSec] = useState<number>(0);

  const sprintPreviewAssessment = useMemo(
    () => (framingPreview ? buildFramingPreviewScenario("sprint", framingPreview) : null),
    [framingPreview]
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const draggingGateRef = useRef<"start" | "finish" | null>(null);
  const demoTimeRef = useRef<number>(0);
  const lastRafRef = useRef<number>(0);
  const liveSprintOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const liveSprintTrackerRef = useRef<LiveSprintTracker | null>(null);
  const audioCoachRef = useRef<LiveAudioCoach>(new LiveAudioCoach(true, false));

  useEffect(() => {
    audioCoachRef.current.audioEnabled = audioOn;
    audioCoachRef.current.voiceEnabled = voiceOn;
  }, [audioOn, voiceOn]);

  const demoData = useMemo(() => buildCalibratedSprintDemo(drill), [drill]);
  const analysis = sourceMode === "video" && videoAnalysis ? videoAnalysis : demoData.analysis;
  const spec = SPRINT_DRILL_SPECS[drill];
  const effectiveFps = sourceMode === "video" ? (videoAnalysis?.fps ?? fps) : fps;
  const gctLowConfidence = effectiveFps < 120 || analysis.gctConfidenceWarning !== null;
  const splitFractions = useMemo(
    () =>
      spec.type === "linear"
        ? spec.splitMarksM.filter((m) => m < spec.distanceM).map((m) => m / spec.distanceM)
        : [],
    [spec]
  );

  const ensureSprintTracker = () => {
    const priorBest = effectiveSessions
      .filter((s) => s.drill === drill)
      .reduce<number | null>((best, s) => (best === null || s.totalSec < best ? s.totalSec : best), null);
    if (!liveSprintTrackerRef.current) {
      liveSprintTrackerRef.current = new LiveSprintTracker({
        drill,
        startGatePct,
        finishGatePct,
        priorBestSec: priorBest,
      });
    } else {
      liveSprintTrackerRef.current.updateDrill(drill);
      liveSprintTrackerRef.current.updateGates(startGatePct, finishGatePct);
    }
    return liveSprintTrackerRef.current;
  };

  useEffect(() => {
    if (!cameraActive && !liveSimActive) {
      setLiveSessionSec(0);
      return;
    }
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setLiveSessionSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [cameraActive, liveSimActive]);

  // Real-time ~25fps virtual gate crossing loop during active camera capture
  useEffect(() => {
    if (!cameraActive) return;
    const tracker = ensureSprintTracker();
    tracker.reset();
    setLiveSprintSnap(tracker.getSnapshot());
    if (!liveSprintOffscreenRef.current) {
      liveSprintOffscreenRef.current = document.createElement("canvas");
    }
    const startMs = performance.now();
    const timer = window.setInterval(() => {
      const vid = liveVideoRef.current;
      if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
      const scale = Math.min(1, 180 / Math.max(vid.videoWidth, vid.videoHeight));
      const sw = Math.max(32, Math.round(vid.videoWidth * scale));
      const sh = Math.max(32, Math.round(vid.videoHeight * scale));
      const off = liveSprintOffscreenRef.current!;
      if (off.width !== sw || off.height !== sh) {
        off.width = sw;
        off.height = sh;
      }
      const offCtx = off.getContext("2d", { willReadFrequently: true });
      if (!offCtx) return;
      offCtx.drawImage(vid, 0, 0, sw, sh);
      const { snapshot, event } = tracker.processFrame(offCtx, sw, sh, (performance.now() - startMs) / 1000);
      setLiveSprintSnap(snapshot);
      const coach = audioCoachRef.current;
      if (event === "start") {
        coach.playGateTickCue(false);
        coach.speak("Go");
      } else if (event === "split") {
        coach.playGateTickCue(false);
      } else if (event === "pr" && snapshot.lastRun) {
        coach.playTargetHitCue(true);
        coach.speak(`New best ${snapshot.lastRun.totalSec.toFixed(2)} seconds`);
      } else if (event === "finish" && snapshot.lastRun) {
        coach.playGateTickCue(true);
        coach.speak(`${snapshot.lastRun.totalSec.toFixed(2)} seconds`);
      } else if (event === "rearmed") {
        coach.playLockCue();
      }
    }, 40);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive, drill]);

  useEffect(() => {
    liveSprintTrackerRef.current?.updateGates(startGatePct, finishGatePct);
  }, [startGatePct, finishGatePct]);

  const handleSimLiveSprintRun = () => {
    setFramingPreview(null);
    const tracker = ensureSprintTracker();
    if (!liveSimActive) {
      tracker.reset();
      setLiveSimActive(true);
    }
    const { snapshot, event } = tracker.simulateRun();
    setLiveSprintSnap(snapshot);
    const coach = audioCoachRef.current;
    if (event === "pr" && snapshot.lastRun) {
      coach.playTargetHitCue(true);
      coach.speak(`New best ${snapshot.lastRun.totalSec.toFixed(2)} seconds`);
    } else if (snapshot.lastRun) {
      coach.playGateTickCue(true);
      coach.speak(`${snapshot.lastRun.totalSec.toFixed(2)} seconds`);
    }
    setSourceLabel(`Live Gate Sim · Run ${snapshot.runCount}`);
  };

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
      }
    };
  }, [videoUrl]);

  useEffect(() => {
    if (sourceMode === "demo") {
      setSourceLabel(`Calibrated ${formatDrillShort(drill)} Demo`);
      demoTimeRef.current = 0;
    }
  }, [drill, sourceMode]);

  // Interactive Canvas2D sideline gate & runner tracker renderer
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
      const cssW = Math.max(280, Math.round(rect.width || 560));
      const cssH = Math.max(175, Math.round(rect.height || 315));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const startX = (startGatePct / 100) * cssW;
      const finishX = (finishGatePct / 100) * cssW;

      if (sourceMode === "demo") {
        // Dark synthetic lane background
        ctx.fillStyle = "#080b0a";
        ctx.fillRect(0, 0, cssW, cssH);

        // Track horizon & lane markings
        const laneTop = cssH * 0.42;
        const laneBot = cssH * 0.86;
        ctx.fillStyle = "rgba(34, 197, 94, 0.05)";
        ctx.fillRect(0, laneTop, cssW, laneBot - laneTop);
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, laneTop);
        ctx.lineTo(cssW, laneTop);
        ctx.moveTo(0, laneBot);
        ctx.lineTo(cssW, laneBot);
        ctx.stroke();

        // Intermediate split guide ticks for linear drills
        if (spec.type === "linear") {
          for (const mark of spec.splitMarksM) {
            if (mark >= spec.distanceM) continue;
            const mx = startX + (mark / spec.distanceM) * (finishX - startX);
            ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
            ctx.setLineDash([3, 5]);
            ctx.beginPath();
            ctx.moveTo(mx, laneTop);
            ctx.lineTo(mx, laneBot);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
            ctx.font = "600 9.5px monospace";
            ctx.textAlign = "center";
            ctx.fillText(`${mark}m`, mx, laneBot + 14);
          }
        }

        // Advance demo runner animation
        const runDur = Math.max(1.4, demoData.analysis.totalSec);
        const cycleDur = runDur + 1.1;
        if (lastRafRef.current === 0) lastRafRef.current = now;
        const dt = (now - lastRafRef.current) / 1000;
        lastRafRef.current = now;
        if (isPlaying && !prefersReduced) {
          demoTimeRef.current = (demoTimeRef.current + dt) % cycleDur;
        } else if (prefersReduced && demoTimeRef.current === 0) {
          demoTimeRef.current = runDur * 0.55;
        }
        const t = demoTimeRef.current;
        const normP = Math.min(1, Math.max(0, (t - 0.3) / runDur));
        // Ease-in acceleration curve for realistic sprint start
        const posFrac = spec.type === "cods" ? (normP < 0.5 ? normP * 2 : (1 - normP) * 2) : Math.pow(normP, 0.82);
        const runnerX = startX - 24 + posFrac * (finishX - startX + 48);
        const runnerW = Math.max(26, cssW * 0.058);
        const runnerH = Math.max(62, (laneBot - laneTop) * 0.72);
        const runnerY = laneBot - runnerH - 6;

        // Motion trail behind runner
        const grad = ctx.createLinearGradient(runnerX - 58, 0, runnerX, 0);
        grad.addColorStop(0, "rgba(56, 189, 248, 0)");
        grad.addColorStop(1, "rgba(56, 189, 248, 0.35)");
        ctx.fillStyle = grad;
        ctx.fillRect(Math.max(0, runnerX - 58), runnerY + 12, Math.min(58, runnerX), runnerH - 22);

        // Runner silhouette box
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2;
        ctx.strokeRect(runnerX - runnerW / 2, runnerY, runnerW, runnerH);

        // Stylized runner joints
        ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
        ctx.fillRect(runnerX - runnerW / 2, runnerY, runnerW, runnerH);
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.arc(runnerX + 3, runnerY + 10, 5.5, 0, Math.PI * 2);
        ctx.fill();

        const crossedStart = runnerX >= startX;
        const crossedFinish = spec.type === "linear" ? runnerX >= finishX : normP >= 0.96;

        // Virtual gates (with crossing highlight)
        drawGate(ctx, startX, cssW, cssH, "#22c55e", "START", crossedStart && normP < 0.25);
        drawGate(ctx, finishX, cssW, cssH, "#f97316", "FINISH", crossedFinish);

        // Live elapsed timer badge
        const elapsedDisplay = Math.min(runDur, Math.max(0, t - 0.3));
        ctx.fillStyle = "rgba(11, 13, 10, 0.85)";
        ctx.fillRect(cssW / 2 - 44, 14, 88, 22);
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 1;
        ctx.strokeRect(cssW / 2 - 44, 14, 88, 22);
        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 12px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${elapsedDisplay.toFixed(2)} s`, cssW / 2, 29);
      } else {
        // Real uploaded/recorded video overlay with draggable virtual gates
        const t = videoRef.current?.currentTime ?? 0;
        let frame: SprintOverlayFrame | undefined;
        if (videoFrames.length > 0) {
          let idx = videoFrames.findIndex((f) => f.timeSec >= t);
          if (idx < 0) idx = videoFrames.length - 1;
          frame = videoFrames[idx];
        }

        if (frame) {
          const sx = cssW / Math.max(1, videoDims.w);
          const sy = cssH / Math.max(1, videoDims.h);
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 2;
          ctx.strokeRect(frame.bbox.x * sx, frame.bbox.y * sy, frame.bbox.width * sx, frame.bbox.height * sy);
          ctx.beginPath();
          ctx.arc(frame.centroidX * sx, (frame.bbox.y + frame.bbox.height * 0.5) * sy, 4, 0, Math.PI * 2);
          ctx.fillStyle = "#38bdf8";
          ctx.fill();
        }

        drawGate(ctx, startX, cssW, cssH, "#22c55e", "START", Boolean(frame?.crossedStart));
        drawGate(ctx, finishX, cssW, cssH, "#f97316", "FINISH", Boolean(frame?.crossedFinish));
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [cameraActive, demoData, finishGatePct, isPlaying, sourceMode, spec, startGatePct, videoDims, videoFrames]);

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

  const runVideoSprintAnalysis = async (url: string, label: string, targetDrill = drill) => {
    setAnalyzing(true);
    setProgressPct(0);
    setFallbackNote(null);
    setSaveFeedback(null);
    try {
      const probe = document.createElement("video");
      probe.src = url;
      probe.muted = true;
      probe.playsInline = true;
      const res = await analyzeVideoForSprint(probe, {
        drill: targetDrill,
        startGateNorm: startGatePct / 100,
        finishGateNorm: finishGatePct / 100,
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
      setFallbackNote("Could not analyze sprint clip — reposition gates or run the calibrated demo.");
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
    await runVideoSprintAnalysis(nextUrl, file.name);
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
          width: { ideal: 1920 },
          height: { ideal: 1080 },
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
      await runVideoSprintAnalysis(nextUrl, `Sideline Clip · ${fps}fps`);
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
    setLiveSprintSnap(null);
    liveSprintTrackerRef.current?.reset();
    setSourceMode("demo");
    setFallbackNote(null);
    setSaveFeedback(null);
    setIsPlaying(true);
    demoTimeRef.current = 0;
  };

  const handleGatePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const distStart = Math.abs(xPct - startGatePct);
    const distFinish = Math.abs(xPct - finishGatePct);
    if (distStart < 9 && distStart <= distFinish) {
      draggingGateRef.current = "start";
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (distFinish < 9) {
      draggingGateRef.current = "finish";
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleGatePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const active = draggingGateRef.current;
    if (!active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    if (active === "start") {
      setStartGatePct(Math.round(Math.max(5, Math.min(45, xPct))));
    } else {
      setFinishGatePct(Math.round(Math.max(55, Math.min(95, xPct))));
    }
  };

  const handleGatePointerUp = () => {
    draggingGateRef.current = null;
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
    if (saving || analysis.totalSec <= 0) return;
    setSaving(true);
    setSaveFeedback(null);
    const entryBase: Omit<SprintSessionRecord, "id" | "syncStatus" | "manilaDate"> = {
      profileId: profileId || "guest",
      drill,
      distanceM: analysis.distanceM,
      totalSec: analysis.totalSec,
      peakSpeedMs: analysis.peakSpeedMs,
      peakSpeedKmh: analysis.peakSpeedKmh,
      maxAccelMs2: analysis.maxAccelMs2,
      cadenceSps: analysis.cadenceSps ?? 0,
      avgStrideLengthM: analysis.avgStrideLengthM ?? 0,
      avgGctMs: analysis.avgGctMs,
      gctLowConfidence,
      splits: analysis.splits.map((s) => ({
        distanceM: s.distanceM,
        timeSec: s.timeSec,
        speedMs: s.speedMs,
      })),
      detectorModel: activeDetector,
      createdAt: new Date().toISOString(),
    };

    try {
      if (onSaveSprintSession && profileId) {
        await onSaveSprintSession(entryBase);
      } else {
        const guestEntry: SprintSessionRecord = {
          ...entryBase,
          id: `guest-spr-${Date.now()}`,
          manilaDate: getManilaDateKey(),
          syncStatus: "pending",
        };
        const updated = [guestEntry, ...guestSprints];
        setGuestSprints(updated);
        persistGuestSprints(updated);
      }
      setSaveFeedback(`Saved ${formatDrillShort(drill)} · ${analysis.totalSec.toFixed(2)} s (${analysis.peakSpeedKmh.toFixed(1)} km/h).`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="spr-shell">
      {/* Drill Selector */}
      <div className="spr-drill-row" role="tablist" aria-label="Sprint and agility drills">
        {DRILL_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={drill === key}
            className={`spr-drill-pill ${drill === key ? "is-active" : ""}`}
            onClick={() => setDrill(key)}
          >
            {formatDrillShort(key)}
          </button>
        ))}
      </div>

      {/* Capture Source Bar */}
      <div className="ja-source-bar">
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", alignItems: "center" }}>
          {!cameraActive ? (
            <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={startCamera}>
              <Icon name="video" size={15} /> Film Lane ({fps}fps)
            </button>
          ) : (
            <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={stopCamera}>
              Stop Camera
            </button>
          )}

          <label className="fa-btn fa-btn--ghost fa-btn--small" style={{ cursor: "pointer" }}>
            <Icon name="upload" size={15} /> Upload Sideline Clip
            <input type="file" accept="video/*" onChange={handleUploadFile} style={{ display: "none" }} />
          </label>

          <button
            type="button"
            className={`mini-pill ${liveSimActive ? "is-active" : ""}`}
            onClick={handleSimLiveSprintRun}
          >
            <Icon name="zap" size={14} /> {liveSimActive ? "Next Sim Run" : "Sim Live Run"}
          </button>

          {liveSimActive && (
            <button
              type="button"
              className="mini-pill"
              onClick={() => {
                setLiveSimActive(false);
                setLiveSprintSnap(null);
                liveSprintTrackerRef.current?.reset();
              }}
            >
              Exit Sim
            </button>
          )}

          <button type="button" className="mini-pill" onClick={loadDemo}>
            Calibrated Demo
          </button>
        </div>

        <label className="compact-select">
          <span>Capture</span>
          <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
            <option value={120}>120 fps</option>
            <option value={240}>240 fps</option>
          </select>
        </label>
      </div>

      {cameraError && <p className="field-error" style={{ margin: 0 }}>{cameraError}</p>}

      {analyzing && (
        <div className="vbt-progress-bar" aria-live="polite">
          <div className="vbt-progress-fill" style={{ width: `${progressPct}%` }} />
          <span>Detecting virtual gate crossings... {progressPct}%</span>
        </div>
      )}

      {fallbackNote && (
        <div className="mlab-warning-banner">
          <span>{fallbackNote}</span>
        </div>
      )}

      {!cameraActive && (
        <FramingStatusBadge
          assessment={clipFraming}
          previewPreset={framingPreview}
          onSelectPreview={setFramingPreview}
          compact
        />
      )}

      {/* Sideline Virtual Dual-Gate Stage */}
      <div className="ja-stage spr-stage">
        {cameraActive ? (
          <div className="ja-camera-live">
            <video ref={liveVideoRef} playsInline muted className="ja-video ja-video--live" />
            <CameraFramingGuide
              mode="sprint"
              videoRef={liveVideoRef}
              active={cameraActive && !liveFraming?.ready}
              onAssessmentChange={setLiveFraming}
            />
            <LiveMetricArHud
              suite="sprint"
              active={cameraActive}
              sessionElapsedSec={liveSessionSec}
              statusLabel={
                liveSprintSnap?.phase === "running"
                  ? "TIMING"
                  : liveSprintSnap?.phase === "finished"
                    ? "FINISHED"
                    : "READY TO RUN"
              }
              statusTone={
                liveSprintSnap?.phase === "running"
                  ? "active"
                  : liveSprintSnap?.phase === "finished"
                    ? "warn"
                    : "ready"
              }
              counterLabel="RUNS"
              counterValue={String(liveSprintSnap?.runCount ?? 0).padStart(2, "0")}
              streakCount={liveSprintSnap?.lastRun?.isPr ? 2 : 0}
              streakLabel="NEW BEST"
              flash={liveSprintSnap?.flash ?? null}
              audioEnabled={audioOn}
              voiceEnabled={voiceOn}
              onToggleAudio={() => setAudioOn((v) => !v)}
              onToggleVoice={() => setVoiceOn((v) => !v)}
              sprintSnapshot={liveSprintSnap}
              startGatePct={startGatePct}
              finishGatePct={finishGatePct}
              splitFractions={splitFractions}
              liveClockText={
                liveSprintSnap?.phase === "running"
                  ? `${liveSprintSnap.elapsedSec.toFixed(2)} s`
                  : null
              }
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
                  ? "Stop & Time Sprint"
                  : liveFraming && !liveFraming.ready
                    ? "Record Anyway · Adjust Frame"
                    : "Start Recording Sprint"}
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
            <canvas
              ref={canvasRef}
              className="mlab-cv-canvas is-interactive"
              onPointerDown={handleGatePointerDown}
              onPointerMove={handleGatePointerMove}
              onPointerUp={handleGatePointerUp}
              onPointerCancel={handleGatePointerUp}
              aria-label="Interactive sprint start and finish virtual gates"
            />
            {sprintPreviewAssessment && (
              <CameraFramingGuide
                mode="sprint"
                active={false}
                previewAssessment={sprintPreviewAssessment}
              />
            )}
            {liveSimActive && liveSprintSnap && (
              <LiveMetricArHud
                suite="sprint"
                active={liveSimActive}
                sessionElapsedSec={liveSessionSec}
                statusLabel={liveSprintSnap.phase === "finished" ? "FINISHED" : "LIVE GATE SIM"}
                statusTone={liveSprintSnap.lastRun?.isPr ? "ready" : "active"}
                counterLabel="RUNS"
                counterValue={String(liveSprintSnap.runCount).padStart(2, "0")}
                streakCount={liveSprintSnap.lastRun?.isPr ? 2 : 0}
                streakLabel="NEW BEST"
                flash={liveSprintSnap.flash}
                audioEnabled={audioOn}
                voiceEnabled={voiceOn}
                onToggleAudio={() => setAudioOn((v) => !v)}
                onToggleVoice={() => setVoiceOn((v) => !v)}
                sprintSnapshot={liveSprintSnap}
                startGatePct={startGatePct}
                finishGatePct={finishGatePct}
                splitFractions={splitFractions}
                liveClockText={null}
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
          </>
        )}
      </div>

      {/* Virtual Gate Sliders (drag on canvas OR fine-tune via sliders) */}
      <div className="dcard spr-gate-controls">
        <label className="spr-gate-slider">
          <span className="spr-gate-label is-start">Start Gate: {startGatePct}%</span>
          <input
            type="range"
            min={5}
            max={45}
            value={startGatePct}
            onChange={(e) => setStartGatePct(Number(e.target.value))}
          />
        </label>
        <label className="spr-gate-slider">
          <span className="spr-gate-label is-finish">Finish Gate: {finishGatePct}%</span>
          <input
            type="range"
            min={55}
            max={95}
            value={finishGatePct}
            onChange={(e) => setFinishGatePct(Number(e.target.value))}
          />
        </label>
        {sourceMode === "video" && videoUrl && (
          <button
            type="button"
            className="mini-pill is-active"
            disabled={analyzing}
            onClick={() => void runVideoSprintAnalysis(videoUrl, sourceLabel)}
          >
            Re-time With Gates
          </button>
        )}
      </div>

      {/* Metric HUD Tiles */}
      <div className="spr-hud-grid" aria-live="polite">
        <div className="spr-hud-tile">
          <span>TOTAL TIME</span>
          <strong style={{ color: "#38bdf8" }}>
            {analysis.totalSec > 0 ? `${analysis.totalSec.toFixed(2)} s` : "—"}
          </strong>
          <small>{spec.distanceM.toFixed(1)} m</small>
        </div>
        <div className="spr-hud-tile">
          <span>PEAK SPEED</span>
          <strong>
            {analysis.peakSpeedMs > 0 ? `${analysis.peakSpeedMs.toFixed(2)} m/s` : "—"}
          </strong>
          <small>{analysis.peakSpeedKmh > 0 ? `${analysis.peakSpeedKmh.toFixed(1)} km/h` : "—"}</small>
        </div>
        <div className="spr-hud-tile">
          <span>CADENCE</span>
          <strong>{analysis.cadenceSpm !== null ? `${Math.round(analysis.cadenceSpm)} spm` : "—"}</strong>
          <small>{analysis.cadenceSps !== null ? `${analysis.cadenceSps.toFixed(2)} Hz` : "step rate"}</small>
        </div>
        <div className="spr-hud-tile">
          <span>STRIDE</span>
          <strong>{analysis.avgStrideLengthM !== null ? `${analysis.avgStrideLengthM.toFixed(2)} m` : "—"}</strong>
          <small>2x step length</small>
        </div>
        <div className="spr-hud-tile">
          <span>GCT</span>
          <strong>{analysis.avgGctMs !== null ? `${Math.round(analysis.avgGctMs)} ms` : "—"}</strong>
          {gctLowConfidence ? (
            <small className="spr-gct-warn">&lt;120 fps low conf</small>
          ) : (
            <small style={{ color: "var(--fa-green)" }}>{effectiveFps} fps high conf</small>
          )}
        </div>
      </div>

      {gctLowConfidence && (
        <div className="mlab-warning-banner">
          <span>
            {analysis.gctConfidenceWarning ??
              "Capture FPS is below 120 fps — sprint GCT (80–135 ms) carries frame-step quantization. Record at 120–240 fps for reliable GCT."}
          </span>
        </div>
      )}

      {/* Save / Discard */}
      <div className="ja-save-row" style={{ maxWidth: "26rem", margin: "0 auto", width: "100%" }}>
        <button type="button" className="fa-btn fa-btn--ghost" onClick={loadDemo}>
          Discard
        </button>
        <button
          type="button"
          className="fa-btn fa-btn--primary"
          disabled={saving || analysis.totalSec <= 0}
          onClick={() => void handleSave()}
        >
          {saving ? "Saving..." : "Save Sprint"}
        </button>
      </div>

      {saveFeedback && (
        <p style={{ color: "var(--fa-green)", fontSize: "0.82rem", fontWeight: 600, margin: 0, textAlign: "center" }}>
          {saveFeedback}
        </p>
      )}

      {/* Split Velocity Curve */}
      <div className="dcard spr-chart-card">
        <div className="ja-chart-head">
          <strong>SPLIT VELOCITY CURVE</strong>
          <span className="muted" style={{ fontSize: "0.75rem" }}>
            Max accel: {analysis.maxAccelMs2.toFixed(2)} m/s² (dv/dt)
          </span>
        </div>
        <SplitVelocityCurve analysis={analysis} />
        {analysis.splits.length > 0 && (
          <div className="spr-splits-strip">
            {analysis.splits.map((s) => (
              <span key={s.distanceM} className="spr-split-chip">
                {Math.round(s.distanceM * 10) / 10}m: <strong>{s.timeSec.toFixed(2)}s</strong> ({s.speedMs.toFixed(1)} m/s)
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Reference Norms */}
      <div className="dcard spr-norms-card">
        <div className="ja-chart-head">
          <strong>{spec.label.toUpperCase()} REFERENCE BANDS</strong>
          <span className="mlab-formula-pill is-neutral">{spec.type === "linear" ? "Linear" : "COD"}</span>
        </div>
        <p className="muted" style={{ fontSize: "0.78rem", margin: 0 }}>{spec.notes}</p>
        <div className="spr-norms-list">
          {spec.maleNormsSec.map((n) => (
            <span key={`m-${n.tier}`} className="spr-split-chip">
              Male {n.tier}: <strong>{n.rangeLabel}</strong>
            </span>
          ))}
          {spec.femaleNormsSec.map((n) => (
            <span key={`f-${n.tier}`} className="spr-split-chip">
              Female {n.tier}: <strong>{n.rangeLabel}</strong>
            </span>
          ))}
        </div>
        {spec.femaleNormsNote && (
          <small className="muted" style={{ fontSize: "0.74rem" }}>{spec.femaleNormsNote}</small>
        )}
      </div>

      {/* Recent Sprint History */}
      <div className="dcard spr-history">
        <div className="ja-chart-head">
          <strong>RECENT SPRINT SESSIONS ({effectiveSessions.length})</strong>
          <span className="muted" style={{ fontSize: "0.75rem" }}>Saved locally &amp; synced</span>
        </div>
        {effectiveSessions.length === 0 ? (
          <p className="muted" style={{ fontSize: "0.84rem", margin: 0 }}>
            No saved sprint sessions yet. Save the calibrated demo or upload a sideline video.
          </p>
        ) : (
          effectiveSessions.slice(0, 8).map((rec) => (
            <div key={rec.id} className="spr-history-row">
              <div>
                <strong>
                  {formatDrillShort(rec.drill)} · {rec.totalSec.toFixed(2)} s
                </strong>
                <span>
                  Peak {rec.peakSpeedKmh.toFixed(1)} km/h ({rec.peakSpeedMs.toFixed(2)} m/s) · Accel {rec.maxAccelMs2.toFixed(2)} m/s²
                  {rec.cadenceSps > 0 ? ` · ${Math.round(rec.cadenceSps * 60)} spm` : ""}
                  {rec.avgGctMs !== null ? ` · GCT ${Math.round(rec.avgGctMs)} ms` : ""}
                  {rec.gctLowConfidence ? " (<120fps)" : ""}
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

function drawGate(
  ctx: CanvasRenderingContext2D,
  x: number,
  width: number,
  height: number,
  color: string,
  label: string,
  flash: boolean
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = flash ? 4 : 2.2;
  ctx.setLineDash(flash ? [] : [6, 5]);
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, height);
  ctx.stroke();
  ctx.setLineDash([]);

  // Handle dot
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, height * 0.5, flash ? 8 : 6, 0, Math.PI * 2);
  ctx.fill();

  // Label pill at top
  const labelW = label.length * 7 + 16;
  const pillX = Math.max(4, Math.min(x - labelW / 2, width - labelW - 4));
  ctx.fillStyle = flash ? color : "rgba(11, 13, 10, 0.88)";
  ctx.fillRect(pillX, 42, labelW, 18);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.strokeRect(pillX, 42, labelW, 18);
  ctx.fillStyle = flash ? "#050705" : color;
  ctx.font = "800 10px monospace";
  ctx.textAlign = "center";
  ctx.fillText(label, pillX + labelW / 2, 54);
  ctx.restore();
}
