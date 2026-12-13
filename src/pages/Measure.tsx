import { useEffect, useRef, useState } from "react";
import type { JumpProtocol } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import JumpResultsView from "../components/JumpResultsView";
import { computeJumpMetrics, detectMotionSpikesFromSeries } from "../data/jumpPhysics";
import { PROTOCOL_LABELS } from "../data/programSystem";
import {
  getManilaDateKey,
  saveMediaBlobLocal,
  type JumpMeasurementRecord,
  type LengthUnit,
} from "../db/fazoneDb";
import type { Route } from "../router";

type AnalyzerTab = "tests" | "capture" | "results";
type VerticalVariant = "cmj" | "approach_2ft" | "approach_1ft";

const BOX_HEIGHT_PRESETS_CM = [20, 30, 40, 45, 50, 60] as const;
const GUEST_HISTORY_KEY = "fazone_measure_guest_results_v1";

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

export default function Measure({
  go,
  embedded = false,
  profileId,
  bodyWeightKg = 68,
  lengthUnit,
  measurements,
  onToggleLengthUnit,
  onSaveJumpMeasurement,
}: {
  go?: (r: Route, q?: string) => void;
  embedded?: boolean;
  profileId?: string;
  bodyWeightKg?: number;
  lengthUnit?: LengthUnit;
  measurements?: JumpMeasurementRecord[];
  onToggleLengthUnit?: () => void;
  onSaveJumpMeasurement?: (
    entry: Omit<JumpMeasurementRecord, "id" | "syncStatus" | "manilaDate">
  ) => Promise<void> | void;
}) {
  const [localUnit, setLocalUnit] = useState<LengthUnit>(lengthUnit ?? "cm");
  const activeUnit: LengthUnit = lengthUnit ?? localUnit;

  const [tab, setTab] = useState<AnalyzerTab>("tests");
  const [testKind, setTestKind] = useState<"vertical" | "rsi">("vertical");
  const [verticalVariant, setVerticalVariant] = useState<VerticalVariant>("cmj");
  const [boxHeightCm, setBoxHeightCm] = useState<number>(30);
  const [fps, setFps] = useState<number>(120);

  const [guestMeasurements, setGuestMeasurements] = useState<JumpMeasurementRecord[]>(() =>
    loadGuestMeasurements()
  );
  const effectiveMeasurements = measurements ?? guestMeasurements;

  // Video & Interactive Timeline State
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sourceLabel, setSourceLabel] = useState<string>("Interactive Demo Attempt");
  const [durationSec, setDurationSec] = useState<number>(1.8);
  const [currentSec, setCurrentSec] = useState<number>(0.42);
  const [contactStartSec, setContactStartSec] = useState<number | null>(null);
  const [takeoffSec, setTakeoffSec] = useState<number>(0.42);
  const [landingSec, setLandingSec] = useState<number>(1.095);
  const [recordedBlobId, setRecordedBlobId] = useState<string | null>(null);

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Detection / Feedback / Share PNG
  const [detecting, setDetecting] = useState(false);
  const [detectMsg, setDetectMsg] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [cardUrl, setCardUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const protocol: JumpProtocol = testKind === "rsi" ? "drop_rsi" : verticalVariant;

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
      }
    };
  }, [videoUrl]);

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
  };

  const loadCalibratedDemo = (kind: "vertical" | "rsi", targetBoxCm = boxHeightCm) => {
    stopCamera();
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
      setVideoUrl(null);
    }
    setRecordedBlobId(null);
    setIsPlaying(false);
    setDurationSec(1.8);
    setSaveFeedback(null);
    setCardUrl(null);
    if (kind === "rsi") {
      setContactStartSec(0.3);
      setTakeoffSec(0.496);
      setLandingSec(1.079);
      setCurrentSec(0.496);
      setSourceLabel(`Calibrated Depth Jump · ${targetBoxCm} cm box`);
      setDetectMsg("Sample loaded (196 ms GCT, 583 ms flight). Film live, upload slow-mo video, or adjust markers below.");
    } else {
      setContactStartSec(null);
      setTakeoffSec(0.42);
      setLandingSec(1.095);
      setCurrentSec(0.758);
      setSourceLabel(`Calibrated ${PROTOCOL_LABELS[verticalVariant].shortLabel}`);
      setDetectMsg("Sample loaded (675 ms flight, 55.9 cm). Film live, upload video, or step frames below.");
    }
  };

  const openTestCapture = (kind: "vertical" | "rsi", nextBoxCm?: number) => {
    const resolvedBox = nextBoxCm ?? boxHeightCm;
    if (nextBoxCm) setBoxHeightCm(nextBoxCm);
    setTestKind(kind);
    loadCalibratedDemo(kind, resolvedBox);
    setTab("capture");
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopCamera();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setIsPlaying(false);
    setSourceLabel(file.name);
    setDetectMsg("Clip ready on device. Scrub frames or run Auto-Detect to pinpoint takeoff and landing.");
    setSaveFeedback(null);
    setCardUrl(null);

    if (profileId) {
      const clipId = `clip-${Date.now()}`;
      await saveMediaBlobLocal({
        id: clipId,
        profileId,
        kind: "jump_clip",
        label: `${PROTOCOL_LABELS[protocol].shortLabel} · ${file.name}`,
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
      const nextUrl = URL.createObjectURL(blob);
      setVideoUrl(nextUrl);
      setSourceLabel(`Camera Capture · ${fps}fps`);
      stopCamera();

      if (profileId) {
        const clipId = `cam-${Date.now()}`;
        await saveMediaBlobLocal({
          id: clipId,
          profileId,
          kind: "jump_clip",
          label: `${PROTOCOL_LABELS[protocol].shortLabel} Camera Clip`,
          mimeType,
          blob,
          createdAt: new Date().toISOString(),
        }).catch(() => {});
        setRecordedBlobId(clipId);
      }
      setDetectMsg("Recording saved locally on device. Scrub frame-by-frame or run Auto-Detect.");
    };
    recorderRef.current = rec;
    rec.start();
    setIsRecording(true);
  };

  const seekTo = (sec: number) => {
    const clean = Math.max(0, Math.min(durationSec, sec));
    setCurrentSec(clean);
    if (videoRef.current) {
      videoRef.current.currentTime = clean;
    }
  };

  const stepFrame = (deltaFrames: number) => {
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
    const step = deltaFrames / Math.max(15, fps);
    seekTo(currentSec + step);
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

  const runMotionAutoDetect = async () => {
    if (!videoRef.current || !videoUrl || detecting) return;
    setDetecting(true);
    setDetectMsg("Scanning high-speed luminance deltas across frames...");
    try {
      const vid = videoRef.current;
      vid.pause();
      setIsPlaying(false);
      const totalDur = Number.isFinite(vid.duration) && vid.duration > 0.2 ? vid.duration : durationSec;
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
        seekTo(markers.takeoffCandidateSec);
        setDetectMsg("Auto-detected contact, takeoff, and landing frames. Adjust +-1f if needed.");
      } else {
        setDetectMsg("Could not isolate a clean quiet apex. Set markers manually with -1f / +1f.");
      }
    } catch {
      setDetectMsg("Auto-Detect skipped. Scrub frames manually with -1f / +1f buttons.");
    } finally {
      setDetecting(false);
    }
  };

  const hasValidMarkers =
    landingSec > takeoffSec + 0.04 &&
    (testKind === "vertical" || (contactStartSec !== null && takeoffSec > contactStartSec + 0.04));

  const metrics = computeJumpMetrics({
    mode: protocol,
    contactStartSec: testKind === "rsi" ? contactStartSec : null,
    takeoffSec,
    landingSec,
    bodyWeightKg,
  });

  const handleSaveAttempt = async () => {
    if (!hasValidMarkers || saving) return;
    setSaving(true);
    setSaveFeedback(null);
    const nowIso = new Date().toISOString();
    const entryBase: Omit<JumpMeasurementRecord, "id" | "syncStatus" | "manilaDate"> = {
      profileId: profileId || "guest",
      protocol,
      ...(testKind === "rsi" ? { boxHeightCm } : {}),
      heightCm: metrics.heightCm,
      heightIn: metrics.heightInches,
      flightTimeSec: metrics.flightTimeSec,
      gctSec: testKind === "rsi" ? metrics.gctSec : null,
      rsi: testKind === "rsi" ? metrics.rsi : null,
      peakPowerW: metrics.peakPowerW,
      fps,
      clipId: recordedBlobId,
      note:
        testKind === "rsi"
          ? `Depth Jump (${boxHeightCm} cm box) · GCT ${metrics.gctMs ?? "-"}ms`
          : `${PROTOCOL_LABELS[verticalVariant].shortLabel} · ${Math.round(metrics.flightTimeSec * 1000)}ms flight`,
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
        testKind === "rsi"
          ? `Saved RSI ${metrics.rsi?.toFixed(2) ?? "-"} (${boxHeightCm} cm box) to Results.`
          : `Saved ${activeUnit === "in" ? `${metrics.heightInches.toFixed(1)} in` : `${metrics.heightCm.toFixed(1)} cm`} (${Math.round(metrics.flightTimeSec * 1000)} ms) to Results.`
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
    ctx.strokeStyle = testKind === "rsi" ? "#22c55e" : "#f97316";
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 684, 384);

    ctx.fillStyle = testKind === "rsi" ? "#22c55e" : "#f97316";
    ctx.font = "700 18px sans-serif";
    ctx.fillText(
      testKind === "rsi"
        ? `FA ZONE JUMP ANALYZER · DEPTH JUMP RSI (${boxHeightCm} CM BOX)`
        : `FA ZONE JUMP ANALYZER · ${PROTOCOL_LABELS[protocol].label.toUpperCase()}`,
      44,
      66
    );

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 84px monospace";
    if (testKind === "rsi" && metrics.rsi !== null) {
      ctx.fillText(`RSI ${metrics.rsi.toFixed(2)}`, 44, 175);
    } else {
      const hero =
        activeUnit === "in"
          ? `${metrics.heightInches.toFixed(1)} in`
          : `${metrics.heightCm.toFixed(1)} cm`;
      ctx.fillText(hero, 44, 175);
    }

    ctx.fillStyle = "#9ba399";
    ctx.font = "600 26px monospace";
    const flightMsText = `${Math.round(metrics.flightTimeSec * 1000)} ms flight`;
    const htText =
      activeUnit === "in"
        ? `${metrics.heightInches.toFixed(1)} in`
        : `${metrics.heightCm.toFixed(1)} cm`;
    if (testKind === "rsi" && metrics.gctMs !== null) {
      ctx.fillText(`GCT ${metrics.gctMs} ms · ${flightMsText} · ${htText}`, 44, 226);
    } else {
      ctx.fillText(`${flightMsText} · ${metrics.heightInches.toFixed(1)} in (${metrics.heightCm.toFixed(1)} cm)`, 44, 226);
    }

    ctx.fillStyle = "#7b8479";
    ctx.font = "500 16px sans-serif";
    ctx.fillText(`Frame-Accurate Offline Kinematics · ${fps} fps · recordings kept on device`, 44, 368);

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
    (m) => m.protocol === "drop_rsi" && m.manilaDate === todayIso && typeof m.rsi === "number"
  );
  const rsiTodayBest =
    rsiToday.length > 0 ? Math.max(...rsiToday.map((m) => m.rsi ?? 0)) : null;

  const flightMs = Math.round(metrics.flightTimeSec * 1000);
  const currentFrame = Math.max(0, Math.round(currentSec * fps));
  const boxDisplay = (cm: number) =>
    activeUnit === "in" ? `${Math.round(cm / 2.54)} in` : `${cm} cm`;

  // Position helpers on timeline (0..100%)
  const pctAt = (t: number) => `${Math.max(0, Math.min(100, (t / Math.max(0.2, durationSec)) * 100)).toFixed(1)}%`;

  // Demo visual phase helper when no <video> blob is active
  const demoPhaseLabel = (() => {
    if (testKind === "rsi" && contactStartSec !== null && currentSec < takeoffSec && currentSec >= contactStartSec) {
      return "Ground Contact Phase";
    }
    if (currentSec >= takeoffSec && currentSec <= landingSec) {
      return "Flight Phase (Airborne)";
    }
    if (currentSec > landingSec) {
      return "Landing Absorption";
    }
    return testKind === "rsi" ? "Box Drop Approach" : "Countermovement Setup";
  })();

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
        {/* Top Analyzer Header + Segmented View Tabs + Unit Toggle */}
        <header className="ja-topbar">
          <div>
            <h1 className="ja-title">Jump Analyzer</h1>
            <p className="muted" style={{ margin: "0.15rem 0 0", fontSize: "0.84rem" }}>
              Pick a test and mark takeoff &amp; landing to the exact frame.
            </p>
          </div>

          <div className="ja-topbar-controls">
            <div className="ja-nav-pills" role="tablist" aria-label="Jump Analyzer views">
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
                  if (tab !== "capture") openTestCapture(testKind);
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

        {/* VIEW 1: TWO-TEST HOME PICKER (Tests) */}
        {tab === "tests" && (
          <div className="ja-picker-stack">
            {/* TEST VERTICAL CARD */}
            <div
              role="button"
              tabIndex={0}
              className="ja-mode-card ja-mode-card--vert"
              onClick={() => openTestCapture("vertical")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openTestCapture("vertical");
                }
              }}
            >
              <div className="ja-mode-card__top">
                <span className="ja-mode-badge ja-mode-badge--vert">
                  <Icon name="jump" size={20} />
                </span>
                <span className="ja-mode-tag">2 Markers · Takeoff &amp; Landing</span>
              </div>

              <div className="ja-mode-card__body">
                <h2>Test Vertical</h2>
                <p>
                  Two markers: takeoff and landing. Flight time becomes jump height.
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

            {/* TEST RSI CARD (DEPTH JUMP AT CHOSEN BOX HEIGHT) */}
            <div
              role="button"
              tabIndex={0}
              className="ja-mode-card ja-mode-card--rsi"
              onClick={() => openTestCapture("rsi", boxHeightCm)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openTestCapture("rsi", boxHeightCm);
                }
              }}
            >
              <div className="ja-mode-card__top">
                <span className="ja-mode-badge ja-mode-badge--rsi">
                  <Icon name="zap" size={20} />
                </span>
                <span className="ja-mode-tag">3 Markers · GCT, Flight &amp; RSI</span>
              </div>

              <div className="ja-mode-card__body">
                <h2>Test RSI (Depth Jump)</h2>
                <p>
                  Drop, rebound, land. Contact time against flight time gives your Reactive Strength Index at your chosen box height.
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

            <div className="ja-privacy-note">
              <Icon name="shield" size={16} />
              <span>
                High-speed camera up to 240fps offline. Video clips remain on your device; only jump height, flight time, ground contact, and RSI numbers sync to your account.
              </span>
            </div>
          </div>
        )}

        {/* VIEW 2: INTERACTIVE CAPTURE & FRAME-ACCURATE REVIEW */}
        {tab === "capture" && (
          <div className="ja-capture">
            <div className="ja-capture-head">
              <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
                <button type="button" className="mini-pill" onClick={() => setTab("tests")}>
                  ← Tests
                </button>
                <span className={`inline-status-chip ${testKind === "rsi" ? "" : "inline-status-chip--warn"}`}>
                  {testKind === "rsi"
                    ? `Depth Jump RSI · ${boxDisplay(boxHeightCm)} box`
                    : `Vertical Jump · ${PROTOCOL_LABELS[verticalVariant].shortLabel}`}
                </span>
              </div>

              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                {testKind === "rsi" && (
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
                className="mini-pill"
                onClick={() => loadCalibratedDemo(testKind, boxHeightCm)}
              >
                Reset Sample ({testKind === "rsi" ? "2.97 RSI" : "55.9 cm"})
              </button>
            </div>

            {cameraError && <p className="field-error" style={{ margin: 0 }}>{cameraError}</p>}

            {/* Large 9:16 Portrait Capture & Interactive Review Stage */}
            <div className="ja-portrait-column">
              <div className="ja-stage ja-stage--portrait">
                {cameraActive ? (
                  <div className="ja-camera-live">
                    <video ref={liveVideoRef} playsInline muted className="ja-video ja-video--live" />
                    <div className="ja-camera-controls">
                      <button
                        type="button"
                        className={`fa-btn ${isRecording ? "fa-btn--danger-ghost" : "fa-btn--primary"}`}
                        onClick={toggleRecording}
                      >
                        {isRecording ? "Stop & Analyze Clip" : "Start Recording Jump"}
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
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      const d = vid.duration;
                      if (Number.isFinite(d) && d > 0) {
                        setDurationSec(d);
                      } else if (d === Infinity) {
                        vid.currentTime = 1e7;
                        vid.ontimeupdate = () => {
                          vid.ontimeupdate = null;
                          if (Number.isFinite(vid.duration) && vid.duration > 0) {
                            setDurationSec(vid.duration);
                          }
                          vid.currentTime = 0;
                        };
                      }
                    }}
                    onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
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

                {!cameraActive && (
                  <div className="ja-stage-top-meta">
                    <span className="ja-demo-pill">{sourceLabel}</span>
                    {!videoUrl && <span className="ja-demo-phase">{demoPhaseLabel}</span>}
                  </div>
                )}

                {/* Floating HUD + Compact Frame Scrubbing Dock Integrated Inside Portrait Frame */}
                {!cameraActive && (
                  <div className="ja-hud-overlay" aria-live="polite">
                    {testKind === "vertical" ? (
                      <div className="ja-hud-stack">
                        <span className="ja-hud-label">JUMP HEIGHT</span>
                        <div className="ja-hud-hero ja-hud-hero--vert">
                          <strong>
                            {activeUnit === "in"
                              ? metrics.heightInches.toFixed(1)
                              : metrics.heightCm.toFixed(1)}
                          </strong>
                          <span>{activeUnit === "in" ? "in" : "cm"}</span>
                        </div>
                        <div className="ja-hud-row">
                          <div className="ja-hud-tile">
                            <span>FLIGHT TIME</span>
                            <strong>{flightMs} ms</strong>
                          </div>
                          {metrics.peakPowerW !== null && (
                            <div className="ja-hud-tile">
                              <span>PEAK POWER</span>
                              <strong>{metrics.peakPowerW} W</strong>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="ja-hud-stack">
                        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                          <span className="ja-hud-label">RSI</span>
                          <span className="ja-hud-label">{boxDisplay(boxHeightCm)} box</span>
                        </div>
                        <div className="ja-hud-hero ja-hud-hero--rsi">
                          <strong>{metrics.rsi !== null ? metrics.rsi.toFixed(2) : "—"}</strong>
                        </div>
                        <div className="ja-hud-row ja-hud-row--3">
                          <div className="ja-hud-tile">
                            <span>GROUND CONTACT</span>
                            <strong>{metrics.gctMs !== null ? `${metrics.gctMs} ms` : "—"}</strong>
                          </div>
                          <div className="ja-hud-tile">
                            <span>FLIGHT TIME</span>
                            <strong>{flightMs} ms</strong>
                          </div>
                          <div className="ja-hud-tile">
                            <span>JUMP HEIGHT</span>
                            <strong>
                              {activeUnit === "in"
                                ? `${metrics.heightInches.toFixed(1)} in`
                                : `${metrics.heightCm.toFixed(1)} cm`}
                            </strong>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Slim In-Frame Scrub & Marker Controls */}
                    <div className="ja-inline-scrub">
                      <div className="ja-timeline-wrap">
                        <div className="ja-marker-track" aria-hidden="true">
                          {testKind === "rsi" && contactStartSec !== null && (
                            <span
                              className="ja-marker-pin ja-marker-pin--touch"
                              style={{ left: pctAt(contactStartSec) }}
                            />
                          )}
                          <span
                            className="ja-marker-pin ja-marker-pin--takeoff"
                            style={{ left: pctAt(takeoffSec) }}
                          />
                          <span
                            className="ja-marker-pin ja-marker-pin--landing"
                            style={{ left: pctAt(landingSec) }}
                          />
                        </div>
                        <input
                          type="range"
                          aria-label="Frame timeline scrubber"
                          min={0}
                          max={durationSec}
                          step={1 / Math.max(30, fps)}
                          value={currentSec}
                          onChange={(e) => seekTo(Number(e.target.value))}
                          style={{ width: "100%", accentColor: testKind === "rsi" ? "#22c55e" : "#f97316" }}
                        />
                      </div>

                      <div className="ja-inline-scrub__row">
                        <span className="ja-frame-readout">
                          f{currentFrame} · {currentSec.toFixed(3)}s
                        </span>
                        <div className="ja-step-btns">
                          <button type="button" className="ja-micro-pill" onClick={() => stepFrame(-1)}>
                            -1f
                          </button>
                          {videoUrl && (
                            <button type="button" className="ja-micro-pill is-active" onClick={togglePlayback}>
                              {isPlaying ? "Pause" : "Play"}
                            </button>
                          )}
                          <button type="button" className="ja-micro-pill" onClick={() => stepFrame(1)}>
                            +1f
                          </button>
                          {videoUrl && (
                            <button
                              type="button"
                              className="ja-micro-pill is-active"
                              disabled={detecting}
                              onClick={runMotionAutoDetect}
                            >
                              {detecting ? "..." : "Auto"}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="ja-inline-markers">
                        {testKind === "rsi" && (
                          <button
                            type="button"
                            className="ja-mark-chip is-touch"
                            onClick={() => setContactStartSec(Math.round(currentSec * 1000) / 1000)}
                          >
                            <span>Contact</span>
                            <strong>{contactStartSec !== null ? `${contactStartSec.toFixed(3)}s` : "--"}</strong>
                          </button>
                        )}
                        <button
                          type="button"
                          className="ja-mark-chip is-takeoff"
                          onClick={() => setTakeoffSec(Math.round(currentSec * 1000) / 1000)}
                        >
                          <span>{testKind === "rsi" ? "Rebound" : "Takeoff"}</span>
                          <strong>{takeoffSec.toFixed(3)}s</strong>
                        </button>
                        <button
                          type="button"
                          className="ja-mark-chip is-landing"
                          onClick={() => setLandingSec(Math.round(currentSec * 1000) / 1000)}
                        >
                          <span>Landing</span>
                          <strong>{landingSec.toFixed(3)}s</strong>
                        </button>
                      </div>

                      {!hasValidMarkers && (
                        <p className="field-error" style={{ margin: "0.2rem 0 0", fontSize: "0.74rem" }}>
                          {testKind === "rsi"
                            ? "Keep chronological order: Contact < Rebound < Landing."
                            : "Landing timestamp must come after Takeoff."}
                        </p>
                      )}
                    </div>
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
                  download={`fazone-${testKind}-${metrics.heightCm}cm.png`}
                  className="mini-pill is-active"
                  style={{ justifyContent: "center" }}
                >
                  Download PNG Card
                </a>
              </div>
            )}
          </div>
        )}

        {/* VIEW 3: INTERACTIVE RESULTS & LIKE-FOR-LIKE BOX CHARTS (Screens 3 & 4) */}
        {tab === "results" && (
          <JumpResultsView
            measurements={effectiveMeasurements}
            lengthUnit={activeUnit}
            onStartTest={(kind, boxCm) => openTestCapture(kind, boxCm)}
          />
        )}
      </div>
    </div>
  );
}
