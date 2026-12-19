import { useEffect, useMemo, useRef, useState } from "react";
import type { JumpProtocol } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import { CameraFramingGuide, FramingStatusBadge } from "../components/CameraFramingGuide";
import JumpResultsView from "../components/JumpResultsView";
import LiftVbtLab from "../components/LiftVbtLab";
import LiveMetricArHud from "../components/LiveMetricArHud";
import SprintTimingLab from "../components/SprintTimingLab";
import VisionModelDrawer from "../components/VisionModelDrawer";
import {
  buildFramingPreviewScenario,
  type FramingAssessment,
  type FramingPreviewPreset,
} from "../cv/framingGuide";
import {
  LiveAudioCoach,
  LiveJumpTracker,
  type LiveJumpSnapshot,
} from "../cv/liveMetricEngine";
import { getRoboflowConfig, type RoboflowConfig } from "../cv/roboflowAdapter";
import { analyzeVideoForJumpCv, type JumpOverlayFrame } from "../cv/visionEngine";
import { computeJumpMetrics, detectMotionSpikesFromSeries } from "../data/jumpPhysics";
import {
  computeRepeatRsi10_5,
  computeSayersPeakPowerCmj,
  computeSayersPeakPowerSj,
  FAST_SSC_MAX_GCT_MS,
  type RepeatRsiHopInput,
} from "../data/metricPhysics";
import { PROTOCOL_LABELS } from "../data/programSystem";
import {
  getManilaDateKey,
  saveMediaBlobLocal,
  type JumpMeasurementRecord,
  type JumpSide,
  type JumpSubProtocol,
  type LengthUnit,
  type LiftVbtSessionRecord,
  type SprintSessionRecord,
  type WeightUnit,
} from "../db/fazoneDb";
import type { Route } from "../router";

type LabSuite = "jump" | "lift" | "sprint";
type AnalyzerTab = "tests" | "capture" | "results";
type VerticalVariant = "cmj" | "approach_2ft" | "approach_1ft";

const BOX_HEIGHT_PRESETS_CM = [20, 30, 40, 45, 50, 60] as const;
const GUEST_HISTORY_KEY = "fazone_measure_guest_results_v1";

// Calibrated 10-hop rebound sequence for Repeat 10/5 RSI demo (FT/GCT formula)
const DEMO_REPEAT_10_5_HOPS: readonly RepeatRsiHopInput[] = [
  { flightTimeSec: 0.49, gctMs: 215 },
  { flightTimeSec: 0.53, gctMs: 196 },
  { flightTimeSec: 0.55, gctMs: 188 },
  { flightTimeSec: 0.54, gctMs: 192 },
  { flightTimeSec: 0.56, gctMs: 186 },
  { flightTimeSec: 0.52, gctMs: 199 },
  { flightTimeSec: 0.55, gctMs: 190 },
  { flightTimeSec: 0.51, gctMs: 205 },
  { flightTimeSec: 0.49, gctMs: 218 },
  { flightTimeSec: 0.47, gctMs: 262 },
];

function loadGuestMeasurements(): JumpMeasurementRecord[] {
  try {
    const raw = window.localStorage.getItem(GUEST_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as JumpMeasurementRecord[]) : [];
  } catch {
    return [];
  }
}

function persistGuestMeasurements(items: JumpMeasurementRecord[]): void {
  try {
    window.localStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(items.slice(-60)));
  } catch {
    // Ignore storage restriction errors in private browsing
  }
}

function subProtocolLabel(sub: JumpSubProtocol, verticalVariant: VerticalVariant): string {
  if (sub === "squat_jump") return "Squat Jump (SJ)";
  if (sub === "single_leg_left") return "Single-Leg Left";
  if (sub === "single_leg_right") return "Single-Leg Right";
  if (sub === "drop_rsi") return "Depth Jump RSI";
  if (sub === "repeat_rsi_10_5") return "Repeat 10/5 RSI";
  return PROTOCOL_LABELS[verticalVariant].shortLabel;
}

function sideFromSubProtocol(sub: JumpSubProtocol): JumpSide {
  if (sub === "single_leg_left") return "left";
  if (sub === "single_leg_right") return "right";
  return "bilateral";
}

function detectorBadgeFromConfig(cfg: RoboflowConfig): string {
  if (!cfg.enabled || !cfg.modelId) return "Offline CV";
  const slug = cfg.modelId.split("/")[1] || cfg.modelId;
  return `RF: ${slug.slice(0, 14)}`;
}

export default function Measure({
  go,
  embedded = false,
  profileId,
  bodyWeightKg = 68,
  lengthUnit,
  weightUnit = "kg",
  measurements,
  liftSessions,
  sprintSessions,
  initialSuite,
  onToggleLengthUnit,
  onSaveJumpMeasurement,
  onSaveLiftSession,
  onSaveSprintSession,
}: {
  go?: (r: Route, q?: string) => void;
  embedded?: boolean;
  profileId?: string;
  bodyWeightKg?: number;
  lengthUnit?: LengthUnit;
  weightUnit?: WeightUnit;
  measurements?: JumpMeasurementRecord[];
  liftSessions?: LiftVbtSessionRecord[];
  sprintSessions?: SprintSessionRecord[];
  initialSuite?: LabSuite;
  onToggleLengthUnit?: () => void;
  onSaveJumpMeasurement?: (
    entry: Omit<JumpMeasurementRecord, "id" | "syncStatus" | "manilaDate">
  ) => Promise<void> | void;
  onSaveLiftSession?: (
    entry: Omit<LiftVbtSessionRecord, "id" | "syncStatus" | "manilaDate">
  ) => Promise<void> | void;
  onSaveSprintSession?: (
    entry: Omit<SprintSessionRecord, "id" | "syncStatus" | "manilaDate">
  ) => Promise<void> | void;
}) {
  const [suite, setSuite] = useState<LabSuite>(initialSuite ?? "jump");
  const [cvDrawerOpen, setCvDrawerOpen] = useState(false);
  const [rfConfig, setRfConfig] = useState<RoboflowConfig>(() => getRoboflowConfig());

  useEffect(() => {
    if (initialSuite) {
      setSuite(initialSuite);
    }
  }, [initialSuite]);

  const [localUnit, setLocalUnit] = useState<LengthUnit>(lengthUnit ?? "cm");
  const activeUnit: LengthUnit = lengthUnit ?? localUnit;

  const [tab, setTab] = useState<AnalyzerTab>("tests");
  const [testKind, setTestKind] = useState<"vertical" | "rsi">("vertical");
  const [subProtocol, setSubProtocol] = useState<JumpSubProtocol>("cmj");
  const [verticalVariant, setVerticalVariant] = useState<VerticalVariant>("cmj");
  const [singleLegSide, setSingleLegSide] = useState<"left" | "right">("left");
  const [boxHeightCm, setBoxHeightCm] = useState<number>(30);
  const [fps, setFps] = useState<number>(120);
  const [cvOverlayOn, setCvOverlayOn] = useState<boolean>(true);

  const [guestMeasurements, setGuestMeasurements] = useState<JumpMeasurementRecord[]>(() =>
    loadGuestMeasurements()
  );
  const effectiveMeasurements = measurements ?? guestMeasurements;

  // Video & Automatic Telemetry State
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sourceLabel, setSourceLabel] = useState<string>("Interactive Demo Attempt");
  const [contactStartSec, setContactStartSec] = useState<number | null>(null);
  const [takeoffSec, setTakeoffSec] = useState<number>(0.42);
  const [landingSec, setLandingSec] = useState<number>(1.095);
  const [recordedBlobId, setRecordedBlobId] = useState<string | null>(null);

  // CV Frame Overlay Metadata
  const [cvFrames, setCvFrames] = useState<JumpOverlayFrame[]>([]);
  const [cvBaselineY, setCvBaselineY] = useState<number | null>(null);
  const [cvDims, setCvDims] = useState<{ w: number; h: number }>({ w: 360, h: 640 });
  const [activeDetectorModel, setActiveDetectorModel] = useState<string>("canvas2d-jump-silhouette-v1");
  const [activeConfidence, setActiveConfidence] = useState<number | undefined>(undefined);

  // Camera & framing state
  const [cameraActive, setCameraActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveFraming, setLiveFraming] = useState<FramingAssessment | null>(null);
  const [clipFraming, setClipFraming] = useState<FramingAssessment | null>(null);
  const [framingPreview, setFramingPreview] = useState<FramingPreviewPreset | null>(null);

  // Live Metric + HomeCourt AR state
  const [liveSimActive, setLiveSimActive] = useState(false);
  const [liveJumpSnap, setLiveJumpSnap] = useState<LiveJumpSnapshot | null>(null);
  const [audioOn, setAudioOn] = useState(true);
  const [voiceOn, setVoiceOn] = useState(false);
  const [liveSessionSec, setLiveSessionSec] = useState(0);

  // Detection / Feedback / Share PNG
  const [detecting, setDetecting] = useState(false);
  const [detectMsg, setDetectMsg] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [cardUrl, setCardUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const autoAnalyzedUrlRef = useRef<string | null>(null);
  const liveJumpOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const liveJumpTrackerRef = useRef<LiveJumpTracker | null>(null);
  const audioCoachRef = useRef<LiveAudioCoach>(new LiveAudioCoach(true, false));

  useEffect(() => {
    audioCoachRef.current.audioEnabled = audioOn;
    audioCoachRef.current.voiceEnabled = voiceOn;
  }, [audioOn, voiceOn]);

  const isRsiMode = testKind === "rsi" || subProtocol === "drop_rsi" || subProtocol === "repeat_rsi_10_5";
  const protocol: JumpProtocol = isRsiMode ? "drop_rsi" : subProtocol === "cmj" ? verticalVariant : "cmj";
  const side: JumpSide = sideFromSubProtocol(subProtocol);
  const detectorPillLabel = detectorBadgeFromConfig(rfConfig);

  const priorBestJumpCm = useMemo(() => {
    const verts = effectiveMeasurements.filter((m) => m.protocol !== "drop_rsi");
    return verts.length > 0 ? Math.max(...verts.map((m) => m.heightCm)) : null;
  }, [effectiveMeasurements]);

  const priorBestJumpRsi = useMemo(() => {
    const rsis = effectiveMeasurements
      .filter((m) => m.protocol === "drop_rsi" && typeof m.rsi === "number")
      .map((m) => m.rsi as number);
    return rsis.length > 0 ? Math.max(...rsis) : null;
  }, [effectiveMeasurements]);

  const ensureJumpTracker = () => {
    if (!liveJumpTrackerRef.current) {
      liveJumpTrackerRef.current = new LiveJumpTracker({
        isRsiMode,
        repeat10_5: subProtocol === "repeat_rsi_10_5",
        bodyWeightKg,
        priorBestCm: priorBestJumpCm,
        priorBestRsi: priorBestJumpRsi,
      });
    } else {
      liveJumpTrackerRef.current.updateOptions({
        isRsiMode,
        repeat10_5: subProtocol === "repeat_rsi_10_5",
        bodyWeightKg,
        priorBestCm: priorBestJumpCm,
        priorBestRsi: priorBestJumpRsi,
      });
    }
    return liveJumpTrackerRef.current;
  };

  // Keep live AR session clock ticking during camera or simulation mode
  const liveHudActive = (cameraActive || liveSimActive) && suite === "jump" && tab === "capture";
  useEffect(() => {
    if (!liveHudActive) {
      setLiveSessionSec(0);
      return;
    }
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setLiveSessionSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [liveHudActive]);

  // Real-time ~25fps live camera CV tracking loop when cameraActive is true
  useEffect(() => {
    if (!cameraActive || suite !== "jump" || tab !== "capture") {
      return;
    }
    const tracker = ensureJumpTracker();
    tracker.reset();
    setLiveJumpSnap(tracker.getSnapshot());
    if (!liveJumpOffscreenRef.current) {
      liveJumpOffscreenRef.current = document.createElement("canvas");
    }

    const startMs = performance.now();
    const timer = window.setInterval(() => {
      const vid = liveVideoRef.current;
      if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;

      const scale = Math.min(1, 180 / Math.max(vid.videoWidth, vid.videoHeight));
      const sw = Math.max(32, Math.round(vid.videoWidth * scale));
      const sh = Math.max(32, Math.round(vid.videoHeight * scale));
      const off = liveJumpOffscreenRef.current!;
      if (off.width !== sw || off.height !== sh) {
        off.width = sw;
        off.height = sh;
      }
      const offCtx = off.getContext("2d", { willReadFrequently: true });
      if (!offCtx) return;

      offCtx.drawImage(vid, 0, 0, sw, sh);
      const tSec = (performance.now() - startMs) / 1000;
      const { snapshot, event } = tracker.processFrame(offCtx, sw, sh, tSec);
      setLiveJumpSnap(snapshot);

      const coach = audioCoachRef.current;
      if (event === "calibrated") {
        coach.playLockCue();
        coach.speak(isRsiMode ? "Ready to drop." : "Ready to jump.");
      } else if (event === "pr" && snapshot.lastRep) {
        coach.playTargetHitCue(true);
        coach.speak(
          isRsiMode && snapshot.lastRep.rsi !== null
            ? `New best RSI ${snapshot.lastRep.rsi.toFixed(2)}`
            : `New best ${activeUnit === "in" ? `${snapshot.lastRep.heightIn.toFixed(1)} inches` : `${snapshot.lastRep.heightCm.toFixed(1)} centimeters`}`
        );
      } else if (event === "rep" && snapshot.lastRep) {
        coach.playTargetHitCue(false);
        coach.speak(
          isRsiMode && snapshot.lastRep.rsi !== null
            ? `RSI ${snapshot.lastRep.rsi.toFixed(2)}`
            : activeUnit === "in"
              ? `${snapshot.lastRep.heightIn.toFixed(1)} inches`
              : `${snapshot.lastRep.heightCm.toFixed(1)} centimeters`
        );
      } else if (event === "slow_ssc" && snapshot.lastRep) {
        coach.playZoneWarnCue();
        coach.speak(`Slow contact ${snapshot.lastRep.gctMs ?? 0} milliseconds`);
      }

      if (snapshot.lastRep && (event === "rep" || event === "pr" || event === "slow_ssc")) {
        setContactStartSec(snapshot.lastRep.contactStartSec);
        setTakeoffSec(snapshot.lastRep.takeoffSec);
        setLandingSec(snapshot.lastRep.landingSec);
        setSourceLabel(`Live AR Track · Rep ${snapshot.lastRep.repNumber}`);
        setActiveDetectorModel("canvas2d-live-jump-ar-v1");
      }
    }, 40);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive, suite, tab, isRsiMode, subProtocol, bodyWeightKg, activeUnit]);

  const handleSimLiveJumpRep = () => {
    setFramingPreview(null);
    const tracker = ensureJumpTracker();
    if (!liveSimActive) {
      tracker.reset();
      setLiveSimActive(true);
    }
    const { snapshot, event } = tracker.simulateRep();
    setLiveJumpSnap(snapshot);
    const coach = audioCoachRef.current;
    if (event === "pr" && snapshot.lastRep) {
      coach.playTargetHitCue(true);
      coach.speak(
        isRsiMode && snapshot.lastRep.rsi !== null
          ? `New best RSI ${snapshot.lastRep.rsi.toFixed(2)}`
          : `New best ${snapshot.lastRep.heightCm.toFixed(1)} centimeters`
      );
    } else if (event === "slow_ssc" && snapshot.lastRep) {
      coach.playZoneWarnCue();
      coach.speak(`Slow contact ${snapshot.lastRep.gctMs ?? 0} milliseconds`);
    } else if (snapshot.lastRep) {
      coach.playTargetHitCue(false);
      coach.speak(
        isRsiMode && snapshot.lastRep.rsi !== null
          ? `RSI ${snapshot.lastRep.rsi.toFixed(2)}`
          : `${snapshot.lastRep.heightCm.toFixed(1)} centimeters`
      );
    }

    if (snapshot.lastRep) {
      setContactStartSec(snapshot.lastRep.contactStartSec);
      setTakeoffSec(snapshot.lastRep.takeoffSec);
      setLandingSec(snapshot.lastRep.landingSec);
      setSourceLabel(`Live AR Sim · Rep ${snapshot.lastRep.repNumber}`);
      setActiveDetectorModel("canvas2d-live-jump-ar-sim-v1");
    }
  };

  const repeatDemoStats = useMemo(
    () => computeRepeatRsi10_5(DEMO_REPEAT_10_5_HOPS, "ft_div_gct"),
    []
  );
  const jumpPreviewAssessment = useMemo(
    () => (framingPreview ? buildFramingPreviewScenario("jump", framingPreview) : null),
    [framingPreview]
  );

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
      }
    };
  }, [videoUrl]);

  // Live Canvas2D CV Overlay inside full unobstructed 9:16 portrait stage
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas || cameraActive || !cvOverlayOn || suite !== "jump" || tab !== "capture") {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    const startMs = performance.now();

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

      if (videoUrl && cvFrames.length > 0) {
        const t = videoRef.current?.currentTime ?? 0;
        let idx = cvFrames.findIndex((f) => f.timeSec >= t);
        if (idx < 0) idx = cvFrames.length - 1;
        const frame = cvFrames[idx];
        const sx = cssW / Math.max(1, cvDims.w);
        const sy = cssH / Math.max(1, cvDims.h);
        const baseFloorY = (cvBaselineY ?? cvDims.h * 0.9) * sy;

        // Floor baseline reference
        ctx.strokeStyle = "rgba(34, 197, 94, 0.55)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cssW * 0.1, baseFloorY);
        ctx.lineTo(cssW * 0.9, baseFloorY);
        ctx.stroke();
        ctx.setLineDash([]);

        if (frame) {
          drawAthleteOverlay(
            ctx,
            frame.bbox.x * sx,
            frame.bbox.y * sy,
            frame.bbox.width * sx,
            frame.bbox.height * sy,
            frame.hipY * sy,
            frame.ankleY * sy,
            frame.toeY * sy,
            frame.phase,
            frame.confidence
          );
        }
      } else {
        // Subtle animated silhouette tracker over demo floor (unobstructed stage)
        const cycle = prefersReduced ? 0.45 : ((now - startMs) / 1000) % 2.6;
        let airFrac = 0;
        let phase: "ground" | "takeoff" | "airborne" | "landing" = "ground";
        if (cycle > 0.65 && cycle < 1.35) {
          const p = (cycle - 0.65) / 0.7;
          airFrac = Math.sin(Math.PI * p);
          phase = "airborne";
        } else if (cycle >= 0.5 && cycle <= 0.65) {
          phase = "takeoff";
        } else if (cycle >= 1.35 && cycle <= 1.55) {
          phase = "landing";
        }

        const floorY = cssH * 0.72;
        const bw = cssW * 0.34;
        const bh = cssH * 0.42;
        const liftPx = airFrac * (cssH * 0.12);
        const bx = (cssW - bw) / 2;
        const by = floorY - bh - liftPx;

        ctx.strokeStyle = "rgba(34, 197, 94, 0.45)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cssW * 0.12, floorY);
        ctx.lineTo(cssW * 0.88, floorY);
        ctx.stroke();
        ctx.setLineDash([]);

        drawAthleteOverlay(
          ctx,
          bx,
          by,
          bw,
          bh,
          by + bh * 0.5,
          by + bh * 0.9,
          by + bh * 0.98,
          phase,
          0.94
        );
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [cameraActive, cvBaselineY, cvDims, cvFrames, cvOverlayOn, suite, tab, videoUrl]);

  const toggleUnit = () => {
    if (onToggleLengthUnit) {
      onToggleLengthUnit();
    } else {
      setLocalUnit((u) => (u === "cm" ? "in" : "cm"));
    }
  };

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

  const loadCalibratedDemo = (
    kind: "vertical" | "rsi",
    targetBoxCm = boxHeightCm,
    targetSub: JumpSubProtocol = subProtocol
  ) => {
    stopCamera();
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
      setVideoUrl(null);
    }
    autoAnalyzedUrlRef.current = null;
    setRecordedBlobId(null);
    setIsPlaying(false);
    setSaveFeedback(null);
    setCardUrl(null);
    setCvFrames([]);
    setCvBaselineY(null);
    setClipFraming(null);
    setFramingPreview(null);
    setLiveSimActive(false);
    setLiveJumpSnap(null);
    liveJumpTrackerRef.current?.reset();
    setActiveDetectorModel("canvas2d-jump-silhouette-v1");
    setActiveConfidence(undefined);
    setDetectMsg(null);

    if (targetSub === "repeat_rsi_10_5") {
      const topGctSec = (repeatDemoStats.meanTop5GctMs ?? 190) / 1000;
      const topRsi = repeatDemoStats.meanTop5Rsi ?? 2.86;
      const approxFt = topRsi * topGctSec;
      setContactStartSec(0.28);
      setTakeoffSec(0.28 + topGctSec);
      setLandingSec(0.28 + topGctSec + approxFt);
      setSourceLabel("Calibrated Repeat 10/5 Demo (Top-5 Avg)");
      return;
    }

    if (kind === "rsi") {
      setContactStartSec(0.3);
      setTakeoffSec(0.496);
      setLandingSec(1.079);
      setSourceLabel(`Calibrated Depth Jump · ${targetBoxCm} cm box`);
      return;
    }

    if (targetSub === "squat_jump") {
      setContactStartSec(null);
      setTakeoffSec(0.44);
      setLandingSec(1.07); // ~48.7 cm SJ (EUR ~1.15 vs 55.9 cm CMJ)
      setSourceLabel("Calibrated Squat Jump (SJ)");
    } else if (targetSub === "single_leg_left") {
      setContactStartSec(null);
      setTakeoffSec(0.45);
      setLandingSec(0.96); // ~31.9 cm L
      setSourceLabel("Calibrated Single-Leg Left");
    } else if (targetSub === "single_leg_right") {
      setContactStartSec(null);
      setTakeoffSec(0.45);
      setLandingSec(0.94); // ~29.4 cm R (~7.8% asymmetry)
      setSourceLabel("Calibrated Single-Leg Right");
    } else {
      setContactStartSec(null);
      setTakeoffSec(0.42);
      setLandingSec(1.095);
      setSourceLabel(`Calibrated ${PROTOCOL_LABELS[verticalVariant].shortLabel}`);
    }
  };

  const openTestCapture = (
    kind: "vertical" | "rsi",
    nextBoxCm?: number,
    nextSub?: JumpSubProtocol
  ) => {
    const resolvedBox = nextBoxCm ?? boxHeightCm;
    const resolvedSub: JumpSubProtocol = nextSub ?? (kind === "rsi" ? "drop_rsi" : "cmj");
    if (nextBoxCm) setBoxHeightCm(nextBoxCm);
    setTestKind(kind);
    setSubProtocol(resolvedSub);
    if (resolvedSub === "single_leg_left") setSingleLegSide("left");
    if (resolvedSub === "single_leg_right") setSingleLegSide("right");
    loadCalibratedDemo(kind, resolvedBox, resolvedSub);
    setTab("capture");
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopCamera();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    autoAnalyzedUrlRef.current = null;
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setIsPlaying(false);
    setSourceLabel(file.name);
    setDetectMsg("Analyzing clip...");
    setSaveFeedback(null);
    setCardUrl(null);
    setCvFrames([]);
    setClipFraming(null);
    setFramingPreview(null);

    if (profileId) {
      const clipId = `clip-${Date.now()}`;
      await saveMediaBlobLocal({
        id: clipId,
        profileId,
        kind: "jump_clip",
        label: `${subProtocolLabel(subProtocol, verticalVariant)} · ${file.name}`,
        mimeType: file.type || "video/mp4",
        blob: file,
        createdAt: new Date().toISOString(),
      }).catch(() => {});
      setRecordedBlobId(clipId);
    }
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
      setCameraError(err instanceof Error ? err.message : "Could not open rear camera.");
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
      autoAnalyzedUrlRef.current = null;
      const nextUrl = URL.createObjectURL(blob);
      setVideoUrl(nextUrl);
      setSourceLabel(`Camera Capture · ${fps}fps`);
      setCvFrames([]);
      setClipFraming(null);
      stopCamera();

      if (profileId) {
        const clipId = `cam-${Date.now()}`;
        await saveMediaBlobLocal({
          id: clipId,
          profileId,
          kind: "jump_clip",
          label: `${subProtocolLabel(subProtocol, verticalVariant)} Camera Clip`,
          mimeType,
          blob,
          createdAt: new Date().toISOString(),
        }).catch(() => {});
        setRecordedBlobId(clipId);
      }
      setDetectMsg("Analyzing jump clip...");
    };
    recorderRef.current = rec;
    rec.start();
    setIsRecording(true);
  };

  const togglePlayback = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => {});
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const runJumpCvAutoDetect = async () => {
    if (!videoRef.current || !videoUrl || detecting) return;
    setDetecting(true);
    setDetectMsg("Running CV detector...");
    try {
      const vid = videoRef.current;
      vid.pause();
      setIsPlaying(false);

      // 1) Primary: offline-first Canvas2D CV (+ optional 1-shot Roboflow seed)
      const cvRes = await analyzeVideoForJumpCv(vid, {
        protocol: subProtocol,
        bodyWeightKg,
        rsiFormula: "ft_div_gct",
        fps,
        enableRoboflowSeed: true,
      });

      setCvFrames(cvRes.frames);
      setCvBaselineY(cvRes.baselineY);
      setCvDims({ w: cvRes.width, h: cvRes.height });
      setActiveDetectorModel(cvRes.detectorModel);
      setClipFraming(cvRes.framingReport);

      if (cvRes.frames.length > 0) {
        const avgConf =
          cvRes.frames.reduce((s, f) => s + f.confidence, 0) / cvRes.frames.length;
        setActiveConfidence(Math.round(avgConf * 100) / 100);
      }

      if (
        cvRes.takeoffSec !== null &&
        cvRes.landingSec !== null &&
        cvRes.landingSec > cvRes.takeoffSec + 0.04
      ) {
        setContactStartSec(cvRes.contactStartSec);
        setTakeoffSec(cvRes.takeoffSec);
        setLandingSec(cvRes.landingSec);
        vid.currentTime = cvRes.takeoffSec;
        setDetectMsg(
          cvRes.detectorModel.startsWith("roboflow:")
            ? "Auto-detected (RF + CV)"
            : "Auto-detected (Offline CV)"
        );
        return;
      }

      // 2) Clean fallback: luminance spike detector
      const totalDur = Number.isFinite(vid.duration) && vid.duration > 0.2 ? vid.duration : 1.8;
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas context unavailable");

      const sampleCount = Math.min(60, Math.max(20, Math.floor(totalDur * 22)));
      const samples: { timeSec: number; motionEnergy: number }[] = [];
      let prevPixels: Uint8ClampedArray | null = null;

      for (let i = 0; i < sampleCount; i++) {
        const t = (i / Math.max(1, sampleCount - 1)) * totalDur;
        vid.currentTime = t;
        await new Promise<void>((res) => {
          const done = () => res();
          vid.addEventListener("seeked", done, { once: true });
          window.setTimeout(done, 160);
        });
        ctx.drawImage(vid, 0, 0, 64, 64);
        const curr = ctx.getImageData(0, 0, 64, 64).data;
        let energy = 0;
        if (prevPixels) {
          for (let p = 0; p < curr.length; p += 4) {
            const lumA = (curr[p]! + curr[p + 1]! + curr[p + 2]!) / 3;
            const lumB = (prevPixels[p]! + prevPixels[p + 1]! + prevPixels[p + 2]!) / 3;
            energy += Math.abs(lumA - lumB);
          }
          energy /= curr.length / 4;
        }
        prevPixels = new Uint8ClampedArray(curr);
        samples.push({ timeSec: t, motionEnergy: energy });
      }

      const markers = detectMotionSpikesFromSeries(samples, protocol);
      if (markers.takeoffCandidateSec !== null && markers.landingCandidateSec !== null) {
        setContactStartSec(markers.contactCandidateSec);
        setTakeoffSec(markers.takeoffCandidateSec);
        setLandingSec(markers.landingCandidateSec);
        setActiveDetectorModel("luminance-spike-fallback");
        vid.currentTime = markers.takeoffCandidateSec;
        setDetectMsg("Auto-detected (fallback)");
      } else {
        setDetectMsg("Low motion contrast");
      }
    } catch {
      setDetectMsg("Clip ready");
    } finally {
      setDetecting(false);
    }
  };

  const hasValidMarkers =
    landingSec > takeoffSec + 0.04 &&
    (!isRsiMode || (contactStartSec !== null && takeoffSec > contactStartSec + 0.04));

  const baseMetrics = computeJumpMetrics({
    mode: protocol,
    contactStartSec: isRsiMode ? contactStartSec : null,
    takeoffSec,
    landingSec,
    bodyWeightKg,
  });

  // Use exact Sayers SJ vs CMJ peak power equations (Slice 5a)
  const refinedPeakPowerW =
    subProtocol === "squat_jump"
      ? computeSayersPeakPowerSj(baseMetrics.heightCm, bodyWeightKg)
      : subProtocol === "cmj" && protocol === "cmj"
        ? computeSayersPeakPowerCmj(baseMetrics.heightCm, bodyWeightKg)
        : baseMetrics.peakPowerW;

  const isRepeatDemo = subProtocol === "repeat_rsi_10_5" && !videoUrl;
  const displayedRsi = isRepeatDemo ? repeatDemoStats.meanTop5Rsi : baseMetrics.rsi;
  const displayedGctMs = isRepeatDemo
    ? Math.round(repeatDemoStats.meanTop5GctMs ?? 0)
    : baseMetrics.gctMs;
  const displayedHeightCm = isRepeatDemo
    ? (repeatDemoStats.meanTop5HeightCm ?? baseMetrics.heightCm)
    : baseMetrics.heightCm;
  const displayedHeightIn = Math.round((displayedHeightCm / 2.54) * 10) / 10;
  const fastSscValid =
    displayedGctMs !== null ? displayedGctMs <= FAST_SSC_MAX_GCT_MS : undefined;

  const handleSaveAttempt = async () => {
    if (!hasValidMarkers || saving) return;
    setSaving(true);
    setSaveFeedback(null);
    const nowIso = new Date().toISOString();
    const isDropRsi = subProtocol === "drop_rsi";
    const entryBase: Omit<JumpMeasurementRecord, "id" | "syncStatus" | "manilaDate"> = {
      profileId: profileId || "guest",
      protocol,
      subProtocol,
      side,
      ...(isDropRsi ? { boxHeightCm } : {}),
      ...(isRsiMode ? { rsiFormula: "ft_div_gct" as const } : {}),
      ...(isRsiMode && typeof fastSscValid === "boolean" ? { fastSscValid } : {}),
      detectorModel: activeDetectorModel,
      ...(typeof activeConfidence === "number" ? { confidence: activeConfidence } : {}),
      heightCm: displayedHeightCm,
      heightIn: displayedHeightIn,
      flightTimeSec: baseMetrics.flightTimeSec,
      gctSec: isRsiMode
        ? displayedGctMs !== null
          ? Math.round(displayedGctMs) / 1000
          : baseMetrics.gctSec
        : null,
      rsi: isRsiMode ? displayedRsi : null,
      peakPowerW: refinedPeakPowerW,
      fps,
      clipId: recordedBlobId,
      note:
        subProtocol === "repeat_rsi_10_5"
          ? `Repeat 10/5 RSI (FT/GCT) · Top-5 avg · GCT ${displayedGctMs ?? "-"}ms`
          : isDropRsi
            ? `Depth Jump (${boxHeightCm} cm box, FT/GCT) · GCT ${displayedGctMs ?? "-"}ms`
            : `${subProtocolLabel(subProtocol, verticalVariant)} · ${Math.round(baseMetrics.flightTimeSec * 1000)}ms flight`,
      createdAt: nowIso,
    };

    try {
      if (onSaveJumpMeasurement && profileId) {
        await onSaveJumpMeasurement(entryBase);
      } else {
        const guestEntry: JumpMeasurementRecord = {
          ...entryBase,
          id: `guest-jmp-${Date.now()}`,
          manilaDate: getManilaDateKey(),
          syncStatus: "pending",
        };
        const updated = [...guestMeasurements, guestEntry];
        setGuestMeasurements(updated);
        persistGuestMeasurements(updated);
      }
      setSaveFeedback(
        isRsiMode
          ? `Saved ${subProtocol === "repeat_rsi_10_5" ? "10/5 RSI" : "RSI"} ${displayedRsi?.toFixed(2) ?? "-"} (FT/GCT) to Results.`
          : `Saved ${subProtocolLabel(subProtocol, verticalVariant)} ${activeUnit === "in" ? `${displayedHeightIn.toFixed(1)} in` : `${displayedHeightCm.toFixed(1)} cm`} to Results.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    stopCamera();
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
      setVideoUrl(null);
    }
    setRecordedBlobId(null);
    setSaveFeedback(null);
    setCardUrl(null);
    setCvFrames([]);
    setClipFraming(null);
    setFramingPreview(null);
    setTab("tests");
  };

  const exportHudCard = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 420;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#0b0d0a";
    ctx.fillRect(0, 0, 720, 420);
    ctx.strokeStyle = isRsiMode ? "#22c55e" : "#f97316";
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 684, 384);

    ctx.fillStyle = isRsiMode ? "#22c55e" : "#f97316";
    ctx.font = "700 18px sans-serif";
    ctx.fillText(
      subProtocol === "repeat_rsi_10_5"
        ? "FA ZONE LAB · REPEAT 10/5 RSI (FT/GCT)"
        : isRsiMode
          ? `FA ZONE LAB · DEPTH JUMP RSI (${boxHeightCm} CM · FT/GCT)`
          : `FA ZONE LAB · ${subProtocolLabel(subProtocol, verticalVariant).toUpperCase()}`,
      44,
      66
    );

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 84px monospace";
    if (isRsiMode && displayedRsi !== null) {
      ctx.fillText(`RSI ${displayedRsi.toFixed(2)}`, 44, 175);
    } else {
      const hero =
        activeUnit === "in"
          ? `${displayedHeightIn.toFixed(1)} in`
          : `${displayedHeightCm.toFixed(1)} cm`;
      ctx.fillText(hero, 44, 175);
    }

    ctx.fillStyle = "#9ba399";
    ctx.font = "600 24px monospace";
    const flightMsText = `${Math.round(baseMetrics.flightTimeSec * 1000)} ms flight`;
    const htText =
      activeUnit === "in"
        ? `${displayedHeightIn.toFixed(1)} in`
        : `${displayedHeightCm.toFixed(1)} cm`;
    if (isRsiMode && displayedGctMs !== null) {
      ctx.fillText(`FT/GCT · GCT ${displayedGctMs} ms · ${htText}`, 44, 226);
    } else {
      ctx.fillText(`${flightMsText} · ${displayedHeightIn.toFixed(1)} in (${displayedHeightCm.toFixed(1)} cm)`, 44, 226);
    }

    ctx.fillStyle = "#7b8479";
    ctx.font = "500 16px sans-serif";
    ctx.fillText(`Offline Kinematics · ${activeDetectorModel} · ${fps} fps`, 44, 368);

    setCardUrl(canvas.toDataURL("image/png"));
  };

  // Summary counts for Picker cards
  const todayIso = getManilaDateKey();
  const vertToday = effectiveMeasurements.filter(
    (m) => m.protocol !== "drop_rsi" && m.manilaDate === todayIso
  );
  const vertTodayBest =
    vertToday.length > 0 ? Math.max(...vertToday.map((m) => m.heightCm)) : null;

  const rsiToday = effectiveMeasurements.filter(
    (m) =>
      m.protocol === "drop_rsi" &&
      m.subProtocol !== "repeat_rsi_10_5" &&
      m.manilaDate === todayIso &&
      typeof m.rsi === "number"
  );
  const rsiTodayBest =
    rsiToday.length > 0 ? Math.max(...rsiToday.map((m) => m.rsi ?? 0)) : null;

  const sjCount = effectiveMeasurements.filter((m) => m.subProtocol === "squat_jump").length;
  const slLeftCount = effectiveMeasurements.filter(
    (m) => m.side === "left" || m.subProtocol === "single_leg_left"
  ).length;
  const slRightCount = effectiveMeasurements.filter(
    (m) => m.side === "right" || m.subProtocol === "single_leg_right"
  ).length;
  const repeatCount = effectiveMeasurements.filter((m) => m.subProtocol === "repeat_rsi_10_5").length;

  const flightMs = Math.round(baseMetrics.flightTimeSec * 1000);
  const boxDisplay = (cm: number) =>
    activeUnit === "in" ? `${Math.round(cm / 2.54)} in` : `${cm} cm`;

  return (
    <div className={embedded ? "app-section" : "page"} style={embedded ? undefined : { maxWidth: "56rem" }}>
      {!embedded && go && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: "0.75rem" }}>
          <button type="button" className="flow-back" onClick={() => go("home")} style={{ margin: 0 }}>
            <Icon name="back" size={18} /> Back to Website
          </button>
          <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => go("app")}>
            Open Full Training App →
          </button>
        </div>
      )}

      <div className="ja-shell">
        {/* Top Metric-Style 3-Suite Switcher + CV Model Button */}
        <div className="mlab-suite-bar">
          <div className="mlab-suite-tabs" role="tablist" aria-label="Testing lab suites">
            <button
              type="button"
              role="tab"
              aria-selected={suite === "jump"}
              className={`mlab-suite-tab ${suite === "jump" ? "is-active" : ""}`}
              onClick={() => setSuite("jump")}
            >
              <Icon name="jump" size={16} />
              <span>Jump</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={suite === "lift"}
              className={`mlab-suite-tab ${suite === "lift" ? "is-active" : ""}`}
              onClick={() => setSuite("lift")}
            >
              <Icon name="barbell" size={16} />
              <span>Lift VBT</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={suite === "sprint"}
              className={`mlab-suite-tab ${suite === "sprint" ? "is-active" : ""}`}
              onClick={() => setSuite("sprint")}
            >
              <Icon name="timer" size={16} />
              <span>Sprint</span>
            </button>
          </div>

          <button
            type="button"
            className={`mlab-cv-btn ${rfConfig.enabled ? "is-cloud" : ""}`}
            onClick={() => setCvDrawerOpen(true)}
            title="Inspect verified Roboflow CV benchmarks and optional local connector"
          >
            <Icon name="cpu" size={15} />
            <span>CV Model</span>
          </button>
        </div>

        {/* PILLAR 2: LIFT VBT LAB */}
        {suite === "lift" && (
          <LiftVbtLab
            profileId={profileId}
            weightUnit={weightUnit}
            liftSessions={liftSessions}
            onSaveLiftSession={onSaveLiftSession}
            detectorLabel={detectorPillLabel}
            onOpenCvDrawer={() => setCvDrawerOpen(true)}
          />
        )}

        {/* PILLAR 3: SPRINT TIMING LAB */}
        {suite === "sprint" && (
          <SprintTimingLab
            profileId={profileId}
            sprintSessions={sprintSessions}
            onSaveSprintSession={onSaveSprintSession}
            detectorLabel={detectorPillLabel}
            onOpenCvDrawer={() => setCvDrawerOpen(true)}
          />
        )}

        {/* PILLAR 1: JUMP & RSI SUITE */}
        {suite === "jump" && (
          <>
            <header className="ja-topbar">
              <div>
                <h1 className="ja-title">Jump &amp; RSI Lab</h1>
                <p className="muted" style={{ margin: "0.15rem 0 0", fontSize: "0.84rem" }}>
                  CMJ, Squat Jump (EUR), Single-Leg asymmetry, Depth Jump RSI &amp; Repeat 10/5 RSI.
                </p>
              </div>

              <div className="ja-topbar-controls">
                <div className="ja-nav-pills" role="tablist" aria-label="Jump Lab views">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "tests"}
                    className={`ja-nav-pill ${tab === "tests" ? "is-active" : ""}`}
                    onClick={() => setTab("tests")}
                  >
                    Tests
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "capture"}
                    className={`ja-nav-pill ${tab === "capture" ? "is-active" : ""}`}
                    onClick={() => {
                      if (tab !== "capture") openTestCapture(testKind, boxHeightCm, subProtocol);
                    }}
                  >
                    Analyze
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "results"}
                    className={`ja-nav-pill ${tab === "results" ? "is-active" : ""}`}
                    onClick={() => setTab("results")}
                  >
                    Results ({effectiveMeasurements.length})
                  </button>
                </div>

                <button
                  type="button"
                  className="mini-pill"
                  onClick={toggleUnit}
                  title="Switch Metric (cm) or Imperial (in)"
                >
                  {activeUnit === "cm" ? "Unit: cm" : "Unit: in"}
                </button>
              </div>
            </header>

            {/* VIEW 1: EXPANDED TEST PICKER */}
            {tab === "tests" && (
              <div className="ja-picker-stack">
                {/* 1. VERTICAL (CMJ / APPROACH) */}
                <div
                  role="button"
                  tabIndex={0}
                  className="ja-mode-card ja-mode-card--vert"
                  onClick={() => openTestCapture("vertical", undefined, "cmj")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openTestCapture("vertical", undefined, "cmj");
                    }
                  }}
                >
                  <div className="ja-mode-card__top">
                    <span className="ja-mode-badge ja-mode-badge--vert">
                      <Icon name="jump" size={20} />
                    </span>
                    <span className="ja-mode-tag">Auto CV · Bilateral Jump Height</span>
                  </div>

                  <div className="ja-mode-card__body">
                    <h2>Vertical (CMJ)</h2>
                    <p>
                      Countermovement or approach jump. Flight time converts automatically to jump height and Sayers peak power.
                    </p>
                  </div>

                  <div
                    className="ja-inline-choices"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    {(["cmj", "approach_2ft", "approach_1ft"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={`mini-pill ${verticalVariant === v ? "is-active" : ""}`}
                        onClick={() => setVerticalVariant(v)}
                      >
                        {PROTOCOL_LABELS[v].shortLabel}
                      </button>
                    ))}
                  </div>

                  <div className="ja-mode-card__foot">
                    <span>
                      {vertToday.length === 0
                        ? "No attempts today"
                        : `${vertToday.length} ${vertToday.length === 1 ? "attempt" : "attempts"} today · Best ${
                            activeUnit === "in" && vertTodayBest !== null
                              ? `${(vertTodayBest / 2.54).toFixed(1)} in`
                              : `${vertTodayBest?.toFixed(1)} cm`
                          }`}
                    </span>
                    <span className="ja-mode-go">
                      Start Vertical <Icon name="chevron" size={16} />
                    </span>
                  </div>
                </div>

                {/* 2. SQUAT JUMP + SINGLE-LEG COMPACT GRID */}
                <div className="mlab-grid-2">
                  {/* SQUAT JUMP (SJ) */}
                  <div
                    role="button"
                    tabIndex={0}
                    className="ja-mode-card mlab-mode-card--sj"
                    onClick={() => openTestCapture("vertical", undefined, "squat_jump")}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openTestCapture("vertical", undefined, "squat_jump");
                      }
                    }}
                  >
                    <div className="ja-mode-card__top">
                      <span className="ja-mode-badge mlab-badge--sj">
                        <Icon name="activity" size={20} />
                      </span>
                      <span className="ja-mode-tag">EUR Pair · No Dip</span>
                    </div>
                    <div className="ja-mode-card__body">
                      <h2>Squat Jump (SJ)</h2>
                      <p>Pause in bottom position then explode upward. Pairs with CMJ to compute your EUR ratio.</p>
                    </div>
                    <div className="ja-mode-card__foot">
                      <span>{sjCount} logged</span>
                      <span className="ja-mode-go" style={{ color: "#38bdf8" }}>
                        Start SJ <Icon name="chevron" size={16} />
                      </span>
                    </div>
                  </div>

                  {/* SINGLE-LEG LEFT / RIGHT */}
                  <div
                    role="button"
                    tabIndex={0}
                    className="ja-mode-card mlab-mode-card--sl"
                    onClick={() =>
                      openTestCapture(
                        "vertical",
                        undefined,
                        singleLegSide === "left" ? "single_leg_left" : "single_leg_right"
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openTestCapture(
                          "vertical",
                          undefined,
                          singleLegSide === "left" ? "single_leg_left" : "single_leg_right"
                        );
                      }
                    }}
                  >
                    <div className="ja-mode-card__top">
                      <span className="ja-mode-badge mlab-badge--sl">
                        <Icon name="swap" size={20} />
                      </span>
                      <span className="ja-mode-tag">L/R Asymmetry %</span>
                    </div>
                    <div className="ja-mode-card__body">
                      <h2>Single-Leg Jump</h2>
                      <p>Compare left and right unilateral height to flag &gt;=10% / &gt;=15% limb asymmetry.</p>
                    </div>
                    <div
                      className="ja-inline-choices"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className={`mini-pill ${singleLegSide === "left" ? "is-active" : ""}`}
                        onClick={() => {
                          setSingleLegSide("left");
                          openTestCapture("vertical", undefined, "single_leg_left");
                        }}
                      >
                        Left Leg ({slLeftCount})
                      </button>
                      <button
                        type="button"
                        className={`mini-pill ${singleLegSide === "right" ? "is-active" : ""}`}
                        onClick={() => {
                          setSingleLegSide("right");
                          openTestCapture("vertical", undefined, "single_leg_right");
                        }}
                      >
                        Right Leg ({slRightCount})
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3. DEPTH JUMP RSI */}
                <div
                  role="button"
                  tabIndex={0}
                  className="ja-mode-card ja-mode-card--rsi"
                  onClick={() => openTestCapture("rsi", boxHeightCm, "drop_rsi")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openTestCapture("rsi", boxHeightCm, "drop_rsi");
                    }
                  }}
                >
                  <div className="ja-mode-card__top">
                    <span className="ja-mode-badge ja-mode-badge--rsi">
                      <Icon name="zap" size={20} />
                    </span>
                    <span className="ja-mode-tag">FT/GCT · Box-Grouped RSI</span>
                  </div>

                  <div className="ja-mode-card__body">
                    <h2>Depth Jump (RSI)</h2>
                    <p>
                      Drop, rebound, land. Contact time vs flight time computes Reactive Strength Index (FT/GCT) at your exact box height.
                    </p>
                  </div>

                  <div
                    className="ja-box-picker"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <span className="ja-box-picker__label">Box Height:</span>
                    <div className="ja-inline-choices">
                      {BOX_HEIGHT_PRESETS_CM.map((cm) => (
                        <button
                          key={cm}
                          type="button"
                          className={`mini-pill ${boxHeightCm === cm ? "is-active" : ""}`}
                          onClick={() => setBoxHeightCm(cm)}
                        >
                          {boxDisplay(cm)}
                        </button>
                      ))}
                      <label className="ja-custom-box">
                        <span className="sr-only">Custom box height in cm</span>
                        <input
                          type="number"
                          min={10}
                          max={120}
                          aria-label="Custom box height in cm"
                          value={boxHeightCm}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) setBoxHeightCm(Math.max(10, Math.min(120, Math.round(val))));
                          }}
                        />
                        <span>cm</span>
                      </label>
                    </div>
                  </div>

                  <div className="ja-mode-card__foot">
                    <span>
                      {rsiToday.length === 0
                        ? "No attempts today"
                        : `${rsiToday.length} ${rsiToday.length === 1 ? "attempt" : "attempts"} today · Best ${rsiTodayBest?.toFixed(2)}`}
                    </span>
                    <span className="ja-mode-go" style={{ color: "var(--fa-green)" }}>
                      Start {boxDisplay(boxHeightCm)} RSI <Icon name="chevron" size={16} />
                    </span>
                  </div>
                </div>

                {/* 4. REPEAT 10/5 RSI */}
                <div
                  role="button"
                  tabIndex={0}
                  className="ja-mode-card mlab-mode-card--repeat"
                  onClick={() => openTestCapture("rsi", undefined, "repeat_rsi_10_5")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openTestCapture("rsi", undefined, "repeat_rsi_10_5");
                    }
                  }}
                >
                  <div className="ja-mode-card__top">
                    <span className="ja-mode-badge mlab-badge--repeat">
                      <Icon name="layers" size={20} />
                    </span>
                    <span className="ja-mode-tag">FT/GCT · Top-5 of 10 Rebounds</span>
                  </div>
                  <div className="ja-mode-card__body">
                    <h2>Repeat 10/5 RSI</h2>
                    <p>
                      Ten continuous pogo rebounds averaged across your best five fast-SSC reps (&lt;=250 ms ground contact target).
                    </p>
                  </div>
                  <div className="ja-mode-card__foot">
                    <span>{repeatCount} logged</span>
                    <span className="ja-mode-go" style={{ color: "#a78bfa" }}>
                      Start 10/5 RSI <Icon name="chevron" size={16} />
                    </span>
                  </div>
                </div>

                <div className="ja-privacy-note">
                  <Icon name="shield" size={16} />
                  <span>
                    Offline Canvas2D CV runs locally on your device. Video clips never leave your phone; only jump height, flight time, ground contact, RSI, and detector metadata sync to your account.
                  </span>
                </div>
              </div>
            )}

            {/* VIEW 2: FULL UNOBSTRUCTED 9:16 PORTRAIT CAPTURE STAGE */}
            {tab === "capture" && (
              <div className="ja-capture">
                <div className="ja-capture-head">
                  <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
                    <button type="button" className="mini-pill" onClick={() => setTab("tests")}>
                      ← Tests
                    </button>
                    <span className={`inline-status-chip ${isRsiMode ? "" : "inline-status-chip--warn"}`}>
                      {subProtocol === "repeat_rsi_10_5"
                        ? "Repeat 10/5 RSI · FT/GCT"
                        : isRsiMode
                          ? `Depth Jump RSI · ${boxDisplay(boxHeightCm)} · FT/GCT`
                          : subProtocolLabel(subProtocol, verticalVariant)}
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                    {subProtocol === "drop_rsi" && (
                      <label className="compact-select">
                        <span>Box</span>
                        <select
                          value={boxHeightCm}
                          onChange={(e) => setBoxHeightCm(Number(e.target.value))}
                        >
                          {BOX_HEIGHT_PRESETS_CM.map((cm) => (
                            <option key={cm} value={cm}>
                              {boxDisplay(cm)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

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
                </div>

                {/* Video Input Controls */}
                <div className="ja-source-bar">
                  {!cameraActive ? (
                    <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={startCamera}>
                      <Icon name="video" size={15} /> Film Live ({fps}fps)
                    </button>
                  ) : (
                    <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={stopCamera}>
                      Stop Camera
                    </button>
                  )}

                  <label className="fa-btn fa-btn--ghost fa-btn--small" style={{ cursor: "pointer" }}>
                    <Icon name="upload" size={15} /> Upload Slow-Mo Video
                    <input type="file" accept="video/*" onChange={handleUploadFile} style={{ display: "none" }} />
                  </label>

                  <button
                    type="button"
                    className={`mini-pill ${liveSimActive ? "is-active" : ""}`}
                    onClick={handleSimLiveJumpRep}
                  >
                    <Icon name="zap" size={14} /> {liveSimActive ? "Next Sim Rep" : "Sim Live Rep"}
                  </button>

                  {liveSimActive && (
                    <button
                      type="button"
                      className="mini-pill"
                      onClick={() => {
                        setLiveSimActive(false);
                        setLiveJumpSnap(null);
                        liveJumpTrackerRef.current?.reset();
                      }}
                    >
                      Exit Sim
                    </button>
                  )}

                  <button
                    type="button"
                    className="mini-pill"
                    onClick={() => loadCalibratedDemo(testKind, boxHeightCm, subProtocol)}
                  >
                    Reset Sample
                  </button>
                </div>

                {cameraError && <p className="field-error" style={{ margin: 0 }}>{cameraError}</p>}

                {/* Large Unobstructed 9:16 Portrait Capture Stage */}
                <div className="ja-portrait-column">
                  {!cameraActive && (
                    <FramingStatusBadge
                      assessment={clipFraming}
                      previewPreset={framingPreview}
                      onSelectPreview={setFramingPreview}
                      compact
                    />
                  )}
                  <div className="ja-stage ja-stage--portrait">
                    {cameraActive ? (
                      <div className="ja-camera-live">
                        <video ref={liveVideoRef} playsInline muted className="ja-video ja-video--live" />
                        <CameraFramingGuide
                          mode="jump"
                          videoRef={liveVideoRef}
                          active={cameraActive && (!liveFraming?.ready || liveJumpSnap?.phase === "calibrating")}
                          onAssessmentChange={setLiveFraming}
                        />
                        <LiveMetricArHud
                          suite="jump"
                          active={cameraActive}
                          sessionElapsedSec={liveSessionSec}
                          statusLabel={
                            liveJumpSnap?.phase === "airborne"
                              ? "AIRBORNE"
                              : liveJumpSnap?.phase === "calibrating"
                                ? `CAL ${Math.round((liveJumpSnap?.calibrationProgress ?? 0) * 100)}%`
                                : "ARMED"
                          }
                          statusTone={
                            liveJumpSnap?.phase === "airborne"
                              ? "active"
                              : liveJumpSnap?.phase === "calibrating"
                                ? "idle"
                                : "ready"
                          }
                          counterLabel={subProtocol === "repeat_rsi_10_5" ? "HOP" : "REPS"}
                          counterValue={
                            subProtocol === "repeat_rsi_10_5"
                              ? `${liveJumpSnap?.repCount ?? 0}/10`
                              : String(liveJumpSnap?.repCount ?? 0).padStart(2, "0")
                          }
                          streakCount={liveJumpSnap?.streakCount ?? 0}
                          streakLabel={isRsiMode ? "FAST SSC" : "STREAK"}
                          flash={liveJumpSnap?.flash ?? null}
                          audioEnabled={audioOn}
                          voiceEnabled={voiceOn}
                          onToggleAudio={() => setAudioOn((v) => !v)}
                          onToggleVoice={() => setVoiceOn((v) => !v)}
                          jumpSnapshot={liveJumpSnap}
                          targetHeightCm={priorBestJumpCm ?? 60}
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
                              ? "Stop & Analyze Clip"
                              : liveFraming && !liveFraming.ready
                                ? "Record Anyway · Adjust Frame"
                                : "Start Recording Jump"}
                          </button>
                        </div>
                      </div>
                    ) : videoUrl ? (
                      <video
                        ref={videoRef}
                        src={videoUrl}
                        playsInline
                        muted
                        onEnded={() => setIsPlaying(false)}
                        onLoadedData={() => {
                          if (autoAnalyzedUrlRef.current !== videoUrl) {
                            autoAnalyzedUrlRef.current = videoUrl;
                            void runJumpCvAutoDetect();
                          }
                        }}
                        className="ja-video"
                      />
                    ) : (
                      <div className="ja-demo-stage">
                        <img
                          src="/assets/photos/court.jpg"
                          alt="FA Zone Jump Testing Floor"
                          className="ja-demo-stage__bg"
                        />
                      </div>
                    )}

                    {/* Live Canvas2D CV Overlay */}
                    {!cameraActive && cvOverlayOn && (
                      <canvas
                        ref={overlayCanvasRef}
                        className="mlab-cv-canvas"
                        aria-label="Live athlete bounding box and hip/ankle/toe tracking overlay"
                      />
                    )}

                    {!cameraActive && jumpPreviewAssessment && (
                      <CameraFramingGuide
                        mode="jump"
                        active={false}
                        previewAssessment={jumpPreviewAssessment}
                      />
                    )}

                    {!cameraActive && liveSimActive && liveJumpSnap && (
                      <LiveMetricArHud
                        suite="jump"
                        active={liveSimActive}
                        sessionElapsedSec={liveSessionSec}
                        statusLabel={isRsiMode ? "LIVE RSI SIM" : "LIVE SIM"}
                        statusTone={liveJumpSnap.lastRep?.fastSscValid === false ? "warn" : "active"}
                        counterLabel={subProtocol === "repeat_rsi_10_5" ? "HOP" : "REPS"}
                        counterValue={
                          subProtocol === "repeat_rsi_10_5"
                            ? `${liveJumpSnap.repCount}/10`
                            : String(liveJumpSnap.repCount).padStart(2, "0")
                        }
                        streakCount={liveJumpSnap.streakCount}
                        streakLabel={isRsiMode ? "FAST SSC" : "STREAK"}
                        flash={liveJumpSnap.flash}
                        audioEnabled={audioOn}
                        voiceEnabled={voiceOn}
                        onToggleAudio={() => setAudioOn((v) => !v)}
                        onToggleVoice={() => setVoiceOn((v) => !v)}
                        jumpSnapshot={liveJumpSnap}
                        targetHeightCm={priorBestJumpCm ?? 60}
                      />
                    )}

                    {!cameraActive && !liveSimActive && (
                      <div className="ja-stage-top-meta">
                        <span className="ja-demo-pill">{sourceLabel}</span>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className={`mlab-detector-pill ${rfConfig.enabled ? "is-cloud" : ""}`}
                            onClick={() => setCvDrawerOpen(true)}
                            style={{ pointerEvents: "auto", cursor: "pointer" }}
                          >
                            {detectorPillLabel}
                          </button>
                          <button
                            type="button"
                            className={`mlab-cv-toggle ${cvOverlayOn ? "is-on" : ""}`}
                            onClick={() => setCvOverlayOn((on) => !on)}
                          >
                            CV Overlay: {cvOverlayOn ? "ON" : "OFF"}
                          </button>
                          {videoUrl && (
                            <>
                              {detectMsg && <span className="ja-demo-phase">{detectMsg}</span>}
                              <button type="button" className="ja-stage-play-btn" onClick={togglePlayback}>
                                {isPlaying ? "Pause" : "Play"}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Floating Telemetry HUD Pinned Cleanly Over Full 9:16 Portrait Stage */}
                    {!cameraActive && (
                      <div className="ja-hud-overlay" aria-live="polite">
                        {!isRsiMode ? (
                          <div className="ja-hud-stack">
                            <span className="ja-hud-label">
                              {subProtocolLabel(subProtocol, verticalVariant).toUpperCase()} · JUMP HEIGHT
                            </span>
                            <div className="ja-hud-hero ja-hud-hero--vert">
                              <strong>
                                {activeUnit === "in"
                                  ? displayedHeightIn.toFixed(1)
                                  : displayedHeightCm.toFixed(1)}
                              </strong>
                              <span>{activeUnit === "in" ? "in" : "cm"}</span>
                            </div>
                            <div className="ja-hud-row">
                              <div className="ja-hud-tile">
                                <span>FLIGHT TIME</span>
                                <strong>{flightMs} ms</strong>
                              </div>
                              {refinedPeakPowerW !== null && (
                                <div className="ja-hud-tile">
                                  <span>PEAK POWER</span>
                                  <strong>{refinedPeakPowerW} W</strong>
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="ja-hud-stack">
                            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                              <span className="ja-hud-label">
                                {subProtocol === "repeat_rsi_10_5" ? "REPEAT 10/5 RSI" : "RSI"} · FT/GCT
                              </span>
                              {subProtocol === "drop_rsi" && (
                                <span className="ja-hud-label">{boxDisplay(boxHeightCm)} box</span>
                              )}
                              {typeof fastSscValid === "boolean" && (
                                <span className={`mlab-flag ${fastSscValid ? "is-good" : "is-warn"}`}>
                                  {fastSscValid ? "Fast SSC <=250ms" : "Slow SSC >250ms"}
                                </span>
                              )}
                            </div>
                            <div className="ja-hud-hero ja-hud-hero--rsi">
                              <strong>{displayedRsi !== null ? displayedRsi.toFixed(2) : "—"}</strong>
                            </div>
                            <div className="ja-hud-row ja-hud-row--3">
                              <div className="ja-hud-tile">
                                <span>GROUND CONTACT</span>
                                <strong>{displayedGctMs !== null ? `${displayedGctMs} ms` : "—"}</strong>
                              </div>
                              <div className="ja-hud-tile">
                                <span>FLIGHT TIME</span>
                                <strong>{flightMs} ms</strong>
                              </div>
                              <div className="ja-hud-tile">
                                <span>JUMP HEIGHT</span>
                                <strong>
                                  {activeUnit === "in"
                                    ? `${displayedHeightIn.toFixed(1)} in`
                                    : `${displayedHeightCm.toFixed(1)} cm`}
                                </strong>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Clean Discard & Save Row Directly Below Portrait Frame */}
                  <div className="ja-save-row">
                    <button type="button" className="fa-btn fa-btn--ghost" onClick={handleDiscard}>
                      Discard
                    </button>
                    <button
                      type="button"
                      className="fa-btn fa-btn--primary"
                      disabled={!hasValidMarkers || saving}
                      onClick={() => void handleSaveAttempt()}
                    >
                      {saving ? "Saving..." : "Save"}
                    </button>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                    <button type="button" className="mini-pill" onClick={exportHudCard}>
                      <Icon name="download" size={14} /> Export HUD Card (PNG)
                    </button>
                    {saveFeedback && (
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        <span style={{ color: "var(--fa-green)", fontSize: "0.82rem", fontWeight: 600 }}>
                          {saveFeedback}
                        </span>
                        <button type="button" className="mini-pill is-active" onClick={() => setTab("results")}>
                          View Results →
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {cardUrl && (
                  <div className="dcard" style={{ display: "grid", gap: "0.6rem" }}>
                    <img
                      src={cardUrl}
                      alt="FA Zone Jump Telemetry HUD Card"
                      style={{ width: "100%", borderRadius: "0.5rem", border: "1px solid var(--fa-border)" }}
                    />
                    <a
                      href={cardUrl}
                      download={`fazone-${subProtocol}-${displayedHeightCm}cm.png`}
                      className="mini-pill is-active"
                      style={{ justifyContent: "center" }}
                    >
                      Download PNG Card
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* VIEW 3: INTERACTIVE RESULTS */}
            {tab === "results" && (
              <JumpResultsView
                measurements={effectiveMeasurements}
                lengthUnit={activeUnit}
                onStartTest={(kind, boxCm, sub) => openTestCapture(kind, boxCm, sub)}
              />
            )}
          </>
        )}
      </div>

      <VisionModelDrawer
        open={cvDrawerOpen}
        onClose={() => setCvDrawerOpen(false)}
        onConfigChange={(cfg) => setRfConfig(cfg)}
      />
    </div>
  );
}

function drawAthleteOverlay(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  hipY: number,
  ankleY: number,
  toeY: number,
  phase: "ground" | "takeoff" | "airborne" | "landing",
  confidence: number
) {
  const boxColor =
    phase === "airborne"
      ? "#22c55e"
      : phase === "takeoff" || phase === "landing"
        ? "#f97316"
        : "#38bdf8";

  // Bounding box
  ctx.strokeStyle = boxColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(bx, by, bw, bh);

  // Corner ticks
  const t = 10;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(bx, by + t); ctx.lineTo(bx, by); ctx.lineTo(bx + t, by);
  ctx.moveTo(bx + bw - t, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + t);
  ctx.moveTo(bx, by + bh - t); ctx.lineTo(bx, by + bh); ctx.lineTo(bx + t, by + bh);
  ctx.moveTo(bx + bw - t, by + bh); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by + bh - t);
  ctx.stroke();

  // Hip, Ankle & Toe horizontal marker lines + dots
  const cx = bx + bw * 0.5;
  const markers: [number, string, string][] = [
    [hipY, "#f59e0b", "HIP"],
    [ankleY, "#38bdf8", "ANKLE"],
    [toeY, "#22c55e", "TOE"],
  ];

  ctx.lineWidth = 1.25;
  for (const [my, col, label] of markers) {
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.moveTo(bx + 6, my);
    ctx.lineTo(bx + bw - 6, my);
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, my, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(11, 13, 10, 0.85)";
    ctx.fillRect(bx + bw + 4, my - 7, 42, 14);
    ctx.fillStyle = col;
    ctx.font = "700 8.5px monospace";
    ctx.textAlign = "left";
    ctx.fillText(label, bx + bw + 7, my + 3);
  }

  // Phase badge above bbox
  ctx.fillStyle = "rgba(11, 13, 10, 0.86)";
  ctx.fillRect(bx, Math.max(46, by - 20), 112, 17);
  ctx.fillStyle = boxColor;
  ctx.font = "800 9.5px monospace";
  ctx.textAlign = "left";
  ctx.fillText(`${phase.toUpperCase()} ${Math.round(confidence * 100)}%`, bx + 5, Math.max(58, by - 8));
}
