import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icons";
import { type CoachId } from "../config";
import type { ProgramId } from "../data";
import type { Route } from "../router";
import type { CalcPrefill } from "./DeficitTest";

type JumpTestMode = "cmj" | "rsi";

interface PresetClip {
  id: string;
  mode: JumpTestMode;
  contactStartSec: number | null;
  takeoffSec: number;
  landingSec: number;
  bgImage: string;
  baseLabel: string;
}

const PRESET_CLIPS: PresetClip[] = [
  {
    id: "preset-cmj",
    mode: "cmj",
    contactStartSec: null,
    takeoffSec: 1.15,
    landingSec: 1.924, // flight 0.774s = 73.5 cm (28.9 in)
    bgImage: "/assets/photos/basketball-action.jpg",
    baseLabel: "Court CMJ Test",
  },
  {
    id: "preset-rsi",
    mode: "rsi",
    contactStartSec: 0.97,
    takeoffSec: 1.15,   // GCT 0.18s
    landingSec: 1.956,  // flight 0.806s = 79.7 cm (31.4 in), standard RSI = 0.797 / 0.18 = 4.43
    bgImage: "/assets/photos/volleyball-jump.jpg",
    baseLabel: "Reactive Drop Jump",
  },
  {
    id: "preset-dunk",
    mode: "rsi",
    contactStartSec: 0.99,
    takeoffSec: 1.15,   // GCT 0.16s
    landingSec: 2.0,    // flight 0.850s = 88.6 cm (34.9 in), standard RSI = 0.886 / 0.16 = 5.54
    bgImage: "/assets/photos/basketball-training.jpg",
    baseLabel: "Two-Foot Rim Attack",
  },
  {
    id: "preset-empty",
    mode: "rsi",
    contactStartSec: null,
    takeoffSec: 0,
    landingSec: 0,
    bgImage: "/assets/photos/fa-zone-facility.jpg",
    baseLabel: "Custom Video Calibration",
  },
];

const DEFAULT_PRESET: PresetClip = PRESET_CLIPS[0]!;

// Physics: h (m) = 1.22625 * flightTime^2; Standard Drop Jump RSI = jumpHeightMeters / groundContactSec
function computeJumpMetrics(
  mode: JumpTestMode,
  contactStartSec: number | null,
  takeoffSec: number,
  landingSec: number
) {
  const flightTimeSec = landingSec > takeoffSec ? landingSec - takeoffSec : 0;
  const heightMeters = flightTimeSec > 0 ? 1.22625 * flightTimeSec * flightTimeSec : 0;
  const heightInches = heightMeters * 39.3700787;
  const heightCm = heightMeters * 100;

  const hasGct =
    mode === "rsi" &&
    contactStartSec !== null &&
    takeoffSec > contactStartSec &&
    takeoffSec - contactStartSec >= 0.05 &&
    takeoffSec - contactStartSec <= 1.2;

  const gctSec = hasGct ? takeoffSec - (contactStartSec as number) : null;
  const rsiValue =
    hasGct && gctSec && heightMeters > 0
      ? Math.round((heightMeters / gctSec) * 100) / 100
      : null;

  return {
    flightTimeSec,
    heightMeters,
    heightInches,
    heightCm,
    gctSec,
    rsiValue,
  };
}

export default function Measure({
  go,
  book,
}: {
  go: (r: Route, q?: string) => void;
  book?: (program?: ProgramId, coach?: CoachId, calcPrefill?: CalcPrefill) => void;
}) {
  const [mode, setMode] = useState<JumpTestMode>("cmj");
  const [unit, setUnit] = useState<"cm" | "in">("cm");
  const [fps, setFps] = useState<number>(120);
  const [showPipCard, setShowPipCard] = useState<boolean>(true);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_PRESET.id);

  const [contactStartSec, setContactStartSec] = useState<number | null>(DEFAULT_PRESET.contactStartSec);
  const [takeoffSec, setTakeoffSec] = useState<number>(DEFAULT_PRESET.takeoffSec);
  const [landingSec, setLandingSec] = useState<number>(DEFAULT_PRESET.landingSec);
  const [playheadSec, setPlayheadSec] = useState<number>(1.53);
  const [videoDuration, setVideoDuration] = useState<number>(2.5);

  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevUrlRef = useRef<string | null>(null);

  const activePreset = PRESET_CLIPS.find((p) => p.id === activePresetId) ?? DEFAULT_PRESET;

  // Bind live camera stream AFTER React mounts the <video> element
  useEffect(() => {
    if (cameraActive && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {
        setCameraError("Camera stream started, tap the video frame to play preview.");
      });
    }
  }, [cameraActive]);

  // Clean up object URLs and webcam tracks on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (prevUrlRef.current) {
        URL.revokeObjectURL(prevUrlRef.current);
      }
    };
  }, []);

  const stopCamera = () => {
    setIsPlaying(false);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const applyPreset = (preset: PresetClip) => {
    setIsPlaying(false);
    setActivePresetId(preset.id);
    setMode(preset.mode);
    setContactStartSec(preset.contactStartSec);
    setTakeoffSec(preset.takeoffSec);
    setLandingSec(preset.landingSec);
    setVideoDuration(2.5);
    setPlayheadSec(
      preset.landingSec > preset.takeoffSec
        ? Number(((preset.takeoffSec + preset.landingSec) / 2).toFixed(3))
        : 0.5
    );
  };

  const handleVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    setIsPlaying(false);
    if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    const url = URL.createObjectURL(file);
    prevUrlRef.current = url;
    setVideoUrl(url);
    setPlayheadSec(0);
    setActivePresetId("preset-empty");
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Browser camera API is unavailable here. Upload a jump clip or test the court presets.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 720 }, height: { ideal: 1280 } },
        audio: false,
      });
      if (prevUrlRef.current) {
        URL.revokeObjectURL(prevUrlRef.current);
        prevUrlRef.current = null;
      }
      streamRef.current = stream;
      setVideoUrl(null);
      setCameraActive(true);
    } catch {
      setCameraError("Camera access was declined or no camera was detected. Upload a jump clip or test the court presets.");
    }
  };

  const stepFrame = (deltaFrames: number) => {
    const frameDuration = 1 / fps;
    const nextTime = Math.min(videoDuration, Math.max(0, Number((playheadSec + deltaFrames * frameDuration).toFixed(4))));
    setPlayheadSec(nextTime);
    if (videoRef.current && !cameraActive) {
      videoRef.current.currentTime = nextTime;
    }
  };

  const togglePlayPause = () => {
    const vid = videoRef.current;
    if (!vid || cameraActive) return;
    if (vid.paused || vid.ended) {
      void vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  };

  const metrics = computeJumpMetrics(mode, contactStartSec, takeoffSec, landingSec);
  const hasJumpHeight = metrics.heightCm >= 5;
  const displayHeight = hasJumpHeight
    ? unit === "cm"
      ? metrics.heightCm.toFixed(1)
      : metrics.heightInches.toFixed(1)
    : "--";

  const displayRsi = metrics.rsiValue !== null ? metrics.rsiValue.toFixed(2) : "--";
  const displayGct = metrics.gctSec !== null ? metrics.gctSec.toFixed(2) : "--";

  const rsiPct = metrics.rsiValue !== null ? Math.min(100, Math.max(12, Math.round((metrics.rsiValue / 6.0) * 100))) : 100;
  const ringRadius = 54;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (rsiPct / 100) * ringCircumference;

  const formatPresetStat = (preset: PresetClip): string => {
    const pm = computeJumpMetrics(preset.mode, preset.contactStartSec, preset.takeoffSec, preset.landingSec);
    if (pm.heightCm < 5) return "Mark T1/T2 frames on timeline";
    const hText = unit === "cm" ? `${pm.heightCm.toFixed(1)} cm` : `${pm.heightInches.toFixed(1)} in`;
    return pm.rsiValue !== null && pm.gctSec !== null
      ? `${hText} · ${pm.rsiValue.toFixed(2)} RSI · ${pm.gctSec.toFixed(2)}s GCT`
      : `${hText} · CMJ Height Mode`;
  };

  const handleShareOrExportCard = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 1280;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 0, 1280);
    grad.addColorStop(0, "#111210");
    grad.addColorStop(0.6, "#181a17");
    grad.addColorStop(1, "#0a0a0a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 1280);

    ctx.fillStyle = "#f5f5f4";
    ctx.font = "800 42px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FA ZONE JUMP ANALYSIS", 360, 140);

    ctx.fillStyle = "#22c55e";
    ctx.font = "600 22px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText("THUNDERBIRD, NORTH CALOOCAN", 360, 185);

    ctx.fillStyle = "#f5f5f4";
    ctx.font = "700 32px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText("fazone.ph · jump analysis", 360, 920);

    const drawBox = (x: number, title: string, value: string, sub: string) => {
      ctx.fillStyle = "rgba(24, 26, 23, 0.92)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, 980, 200, 220, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#c7c5be";
      ctx.font = "600 18px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(title, x + 100, 1028);
      ctx.fillStyle = "#f5f5f4";
      ctx.font = "800 58px 'JetBrains Mono', monospace";
      ctx.fillText(value, x + 100, 1112);
      ctx.fillStyle = "#22c55e";
      ctx.font = "600 22px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(sub, x + 100, 1168);
    };

    drawBox(40, "JUMP HEIGHT", displayHeight, unit);
    drawBox(260, "REACTIVE RSI", displayRsi, "m/s");
    drawBox(480, "CONTACT TIME", displayGct, "sec");

    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = `fazone-jump-${displayHeight}${unit}.png`;
    link.href = dataUrl;
    link.click();
    setShareNotice("Saved FA Zone HUD story card PNG.");
  };

  return (
    <div className="page measure-page">
      <header className="page-head">
        <p className="eyebrow">FA Zone Jump &amp; RSI Analyzer</p>
        <h1 className="page-title">Measure vertical height, RSI &amp; ground contact</h1>
        <p className="page-copy">
          Upload a jump clip from your phone, start your camera, or scrub our court test presets to measure flight-time jump height in cm and inches, RSI, and ground contact time.
        </p>
      </header>

      <div className="ja-studio">
        {/* LEFT: Video / Camera Telemetry HUD */}
        <div className="ja-viewport-wrap">
          <div className="ja-viewport">
            {videoUrl || cameraActive ? (
              <video
                ref={videoRef}
                src={videoUrl ?? undefined}
                className="ja-video"
                playsInline
                autoPlay={cameraActive}
                muted
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 0) setVideoDuration(Number(dur.toFixed(2)));
                }}
                onTimeUpdate={(e) => {
                  if (!cameraActive) setPlayheadSec(Number(e.currentTarget.currentTime.toFixed(4)));
                }}
              />
            ) : (
              <img src={activePreset.bgImage} alt={activePreset.baseLabel} className="ja-video" />
            )}

            <div className="ja-scrim" />

            <div className="ja-topbar">
              <span className="ja-mode-pill">
                {mode === "cmj" ? "CMJ HEIGHT" : "DROP JUMP · RSI"} · {fps} FPS
              </span>
              <button
                type="button"
                className="ja-unit-btn"
                onClick={() => setUnit((u) => (u === "cm" ? "in" : "cm"))}
                title="Switch cm and inches"
              >
                Unit: <strong>{unit.toUpperCase()}</strong>
              </button>
            </div>

            {showPipCard ? (
              <div className="ja-pip-card" aria-label="Shareable preview card">
                <div className="ja-pip-media">
                  <img src={activePreset.bgImage} alt="Jump analysis preview card" />
                  <span className="ja-pip-title">FA ZONE HUD</span>
                  <button type="button" className="ja-pip-close" aria-label="Hide preview card" onClick={() => setShowPipCard(false)}>
                    x
                  </button>
                  <div className="ja-pip-mini-hud">
                    <div className="ja-pip-mini-box">
                      <span>HEIGHT</span>
                      <strong>{displayHeight}</strong>
                      <small>{unit}</small>
                    </div>
                    <div className="ja-pip-mini-ring">
                      <strong>{displayRsi}</strong>
                      <small>RSI</small>
                    </div>
                    <div className="ja-pip-mini-box">
                      <span>GCT</span>
                      <strong>{displayGct}</strong>
                      <small>s</small>
                    </div>
                  </div>
                </div>
                <button type="button" className="ja-pip-share-btn" onClick={handleShareOrExportCard}>
                  <Icon name="external" size={14} /> Save Card
                </button>
              </div>
            ) : (
              <button type="button" className="ja-pip-restore" onClick={() => setShowPipCard(true)}>
                Show Card
              </button>
            )}

            <div className="ja-brand-mark">
              <strong>
                fazone<span style={{ color: "var(--fa-green)" }}>.</span>
              </strong>
              <span>jump analyzer</span>
            </div>

            <div className="ja-hud" aria-label="Jump analysis telemetry readout">
              <div className="ja-hud-box">
                <span className="ja-hud-label">HEIGHT</span>
                <strong className="ja-hud-value" data-testid="hud-jump-height">
                  {displayHeight}
                </strong>
                <span className="ja-hud-unit">{unit}</span>
              </div>

              <div className="ja-hud-ring-wrap">
                <svg className="ja-hud-ring-svg" viewBox="0 0 128 128" aria-hidden="true">
                  <circle cx="64" cy="64" r={ringRadius} fill="rgba(17, 18, 16, 0.9)" stroke="rgba(34, 197, 94, 0.2)" strokeWidth="10" />
                  <circle
                    cx="64"
                    cy="64"
                    r={ringRadius}
                    fill="none"
                    stroke="#22c55e"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 64 64)"
                  />
                </svg>
                <div className="ja-hud-ring-content">
                  <strong className="ja-hud-ring-value" data-testid="hud-rsi">{displayRsi}</strong>
                  <span className="ja-hud-ring-label">RSI</span>
                </div>
              </div>

              <div className="ja-hud-box">
                <span className="ja-hud-label">CONTACT TIME</span>
                <strong className="ja-hud-value" data-testid="hud-gct">{displayGct}</strong>
                <span className="ja-hud-unit">s</span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Controls & Next Step */}
        <div className="ja-controls">
          <section className="dcard" aria-label="Video source and court presets">
            <p className="card-kicker">Step 1 · Select Clip or Live Camera</p>
            <h2 className="dcard-title" style={{ marginBottom: "0.5rem" }}>Court presets &amp; video input</h2>
            <div className="ja-preset-grid">
              {PRESET_CLIPS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`ja-preset-btn${activePresetId === p.id && !videoUrl && !cameraActive ? " is-active" : ""}`}
                  onClick={() => {
                    stopCamera();
                    setVideoUrl(null);
                    applyPreset(p);
                  }}
                >
                  <strong>{p.baseLabel}</strong>
                  <small>{formatPresetStat(p)}</small>
                </button>
              ))}
            </div>

            <div className="ja-source-actions">
              <label className="fa-btn fa-btn--ghost fa-btn--small" style={{ cursor: "pointer" }}>
                <Icon name="jump" size={16} /> Upload Jump Video
                <input type="file" accept="video/*" onChange={handleVideoUpload} className="sr-only-focusable" />
              </label>

              {!cameraActive ? (
                <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={startCamera}>
                  <Icon name="star" size={16} /> Open Live Camera
                </button>
              ) : (
                <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={stopCamera}>
                  Stop Camera
                </button>
              )}

              <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={handleShareOrExportCard}>
                <Icon name="external" size={16} /> Export HUD Card (.PNG)
              </button>
            </div>

            {cameraError && (
              <p className="form-note" style={{ color: "#f59e0b", marginTop: "0.5rem" }}>{cameraError}</p>
            )}
            {shareNotice && (
              <p className="form-note" style={{ color: "var(--fa-green)", marginTop: "0.5rem" }}>{shareNotice}</p>
            )}
          </section>

          <section className="dcard" aria-label="Frame-by-frame timestamp calibration">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
              <div>
                <p className="card-kicker">Step 2 · Frame Calibration</p>
                <h2 className="dcard-title">Mark takeoff, landing &amp; contact</h2>
              </div>
              <div style={{ display: "flex", gap: "0.4rem" }}>
                <button
                  type="button"
                  className={`fa-btn fa-btn--small ${mode === "cmj" ? "fa-btn--primary" : "fa-btn--ghost"}`}
                  onClick={() => {
                    setMode("cmj");
                    setContactStartSec(null);
                  }}
                >
                  CMJ
                </button>
                <button
                  type="button"
                  className={`fa-btn fa-btn--small ${mode === "rsi" ? "fa-btn--primary" : "fa-btn--ghost"}`}
                  onClick={() => {
                    setMode("rsi");
                    if (contactStartSec === null) setContactStartSec(Math.max(0, Number((takeoffSec - 0.18).toFixed(3))));
                  }}
                >
                  RSI + GCT
                </button>
              </div>
            </div>

            <div className="ja-scrubber-box">
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", fontSize: "0.82rem", marginBottom: "0.6rem" }}>
                <span className="muted">Playhead: <strong style={{ color: "var(--fa-white)", fontFamily: "var(--fa-mono)" }}>{playheadSec.toFixed(3)}s</strong></span>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                  <span className="muted">FPS</span>
                  <select value={fps} onChange={(e) => setFps(Number(e.target.value))} style={{ background: "var(--fa-black)", color: "var(--fa-white)", border: "1px solid var(--fa-border)", borderRadius: "0.35rem", padding: "0.15rem 0.4rem" }}>
                    <option value={60}>60 fps</option>
                    <option value={120}>120 fps</option>
                    <option value={240}>240 fps</option>
                  </select>
                </label>
              </div>

              <div className="ja-timeline-row">
                {videoUrl && !cameraActive && (
                  <button
                    type="button"
                    className="fa-btn fa-btn--primary fa-btn--small"
                    onClick={togglePlayPause}
                    aria-label={isPlaying ? "Pause video" : "Play video"}
                  >
                    {isPlaying ? "Pause" : "Play"}
                  </button>
                )}
                <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => stepFrame(-5)}>-5f</button>
                <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => stepFrame(-1)}>-1f</button>
                <input
                  type="range"
                  min={0}
                  max={videoDuration}
                  step={0.002}
                  value={Math.min(playheadSec, videoDuration)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setPlayheadSec(val);
                    if (videoRef.current && !cameraActive) videoRef.current.currentTime = val;
                  }}
                  style={{ flex: "1 1 8rem", minWidth: "6rem", accentColor: "#22c55e" }}
                  aria-label="Video timeline playhead"
                />
                <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => stepFrame(1)}>+1f</button>
                <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => stepFrame(5)}>+5f</button>
              </div>

              <div className="ja-mark-grid">
                {mode === "rsi" && (
                  <button type="button" className="ja-mark-btn" onClick={() => setContactStartSec(playheadSec)}>
                    <span>1. Plant Contact (T1)</span>
                    <strong>{contactStartSec !== null ? `${contactStartSec.toFixed(3)}s` : "Not set"}</strong>
                  </button>
                )}
                <button type="button" className="ja-mark-btn" onClick={() => setTakeoffSec(playheadSec)}>
                  <span>{mode === "rsi" ? "2. Takeoff (T2)" : "1. Takeoff"}</span>
                  <strong>{takeoffSec > 0 ? `${takeoffSec.toFixed(3)}s` : "Not set"}</strong>
                </button>
                <button type="button" className="ja-mark-btn" onClick={() => setLandingSec(playheadSec)}>
                  <span>{mode === "rsi" ? "3. Landing (T3)" : "2. Landing"}</span>
                  <strong>{landingSec > 0 ? `${landingSec.toFixed(3)}s` : "Not set"}</strong>
                </button>
              </div>
            </div>

            <div className="ja-sliders">
              <div className="dunk-slider">
                <div className="dunk-slider__row">
                  <label htmlFor="ja-flight-slider">Flight Time (Takeoff to Landing)</label>
                  <output htmlFor="ja-flight-slider">
                    {metrics.flightTimeSec.toFixed(3)} s → {hasJumpHeight ? `${metrics.heightCm.toFixed(1)} cm (${metrics.heightInches.toFixed(1)} in)` : "0 cm"}
                  </output>
                </div>
                <input
                  id="ja-flight-slider"
                  type="range"
                  min={0.45}
                  max={0.96}
                  step={0.002}
                  value={metrics.flightTimeSec || 0.774}
                  onChange={(e) => {
                    const ft = Number(e.target.value);
                    const baseTakeoff = takeoffSec > 0 ? takeoffSec : 1.15;
                    setTakeoffSec(baseTakeoff);
                    setLandingSec(Number((baseTakeoff + ft).toFixed(4)));
                  }}
                />
              </div>

              {mode === "rsi" && (
                <div className="dunk-slider" style={{ marginTop: "0.75rem" }}>
                  <div className="dunk-slider__row">
                    <label htmlFor="ja-gct-slider">Ground Contact Time</label>
                    <output htmlFor="ja-gct-slider">
                      {metrics.gctSec !== null ? `${metrics.gctSec.toFixed(2)} s (${Math.round(metrics.gctSec * 1000)} ms)` : "--"} · RSI {displayRsi}
                    </output>
                  </div>
                  <input
                    id="ja-gct-slider"
                    type="range"
                    min={0.12}
                    max={0.38}
                    step={0.01}
                    value={metrics.gctSec ?? 0.18}
                    onChange={(e) => {
                      const gct = Number(e.target.value);
                      const baseTakeoff = takeoffSec > 0 ? takeoffSec : 1.15;
                      setTakeoffSec(baseTakeoff);
                      setContactStartSec(Number((baseTakeoff - gct).toFixed(3)));
                    }}
                  />
                </div>
              )}
            </div>
          </section>

          <section className="dcard" aria-label="Next training steps">
            <p className="card-kicker">Step 3 · Verify &amp; Train at FA Zone</p>
            <h2 className="dcard-title" style={{ marginBottom: "0.5rem" }}>
              Turn this baseline into a custom plan
            </h2>
            <p className="muted" style={{ fontSize: "0.86rem", marginBottom: "0.85rem" }}>
              Run our Deficit Diagnosis with your squat and height numbers, or book a Vertec court assessment in Thunderbird, North Caloocan.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem" }}>
              {book && (
                <button
                  type="button"
                  className="fa-btn fa-btn--primary"
                  onClick={() =>
                    book("assessment", "flight", {
                      height: "",
                      weight: "",
                      age: "",
                      standingReach: "",
                      currentVertical: hasJumpHeight ? metrics.heightInches.toFixed(1) : "",
                    })
                  }
                >
                  Book In-Person Vertec Test
                </button>
              )}
              <button type="button" className="fa-btn fa-btn--ghost" onClick={() => go("deficit")}>
                Take Deficit Diagnosis →
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
