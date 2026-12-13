import { useEffect, useRef, useState } from "react";
import { VALID_JUMP_PROTOCOLS, type JumpProtocol } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import { computeJumpMetrics, detectMotionSpikesFromSeries } from "../data/jumpPhysics";
import { PROTOCOL_LABELS } from "../data/programSystem";
import { saveMediaBlobLocal, type JumpMeasurementRecord, type LengthUnit } from "../db/fazoneDb";
import type { Route } from "../router";

interface PresetClip {
  id: string;
  label: string;
  mode: JumpProtocol;
  fps: number;
  flightSec: number;
  gctSec?: number;
  note: string;
}

const PRESET_CLIPS: PresetClip[] = [
  {
    id: "preset-cmj",
    label: "Demo CMJ · 60fps Sample",
    mode: "cmj",
    fps: 60,
    flightSec: 0.68,
    note: "Calibrated 60fps standing countermovement flight sample (~56.7 cm / 22.3 in).",
  },
  {
    id: "preset-approach",
    label: "Demo 2-Ft Approach · 120fps",
    mode: "approach_2ft",
    fps: 120,
    flightSec: 0.78,
    note: "Full penultimate approach sample (~74.6 cm / 29.4 in).",
  },
  {
    id: "preset-rsi",
    label: "Demo Drop Jump RSI · 120fps",
    mode: "drop_rsi",
    fps: 120,
    flightSec: 0.71,
    gctSec: 0.185,
    note: "Reactive 35 cm box drop jump with 185 ms ground contact time (RSI ~3.34).",
  },
];

export default function Measure({
  go,
  embedded = false,
  profileId,
  bodyWeightKg = 68,
  lengthUnit = "cm",
  onSaveJumpMeasurement,
}: {
  go?: (r: Route, q?: string) => void;
  embedded?: boolean;
  profileId?: string;
  bodyWeightKg?: number;
  lengthUnit?: LengthUnit;
  onSaveJumpMeasurement?: (
    entry: Omit<JumpMeasurementRecord, "id" | "syncStatus" | "manilaDate">
  ) => Promise<void> | void;
}) {
  const [protocol, setProtocol] = useState<JumpProtocol>("cmj");
  const [fps, setFps] = useState<number>(60);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>("Select camera record, upload clip, or load calibration sample");
  const [durationSec, setDurationSec] = useState<number>(1.8);
  const [currentSec, setCurrentSec] = useState<number>(0);

  // Event timestamps for Flight Time & GCT
  const [contactStartSec, setContactStartSec] = useState<number | null>(null);
  const [takeoffSec, setTakeoffSec] = useState<number>(0.42);
  const [landingSec, setLandingSec] = useState<number>(1.1);
  const [recordedBlobId, setRecordedBlobId] = useState<string | null>(null);

  // Camera live stream + MediaRecorder
  const [cameraActive, setCameraActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Luminance spike auto-detect state
  const [detecting, setDetecting] = useState(false);
  const [detectMsg, setDetectMsg] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [cardUrl, setCardUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
      }
    };
  }, [videoUrl]);

  const loadPreset = (preset: PresetClip) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(null);
    setRecordedBlobId(null);
    setProtocol(preset.mode);
    setFps(preset.fps);
    setSourceLabel(preset.label);
    setDurationSec(1.8);
    if (preset.mode === "drop_rsi" && preset.gctSec) {
      setContactStartSec(0.3);
      setTakeoffSec(0.3 + preset.gctSec);
      setLandingSec(0.3 + preset.gctSec + preset.flightSec);
    } else {
      setContactStartSec(null);
      setTakeoffSec(0.42);
      setLandingSec(0.42 + preset.flightSec);
    }
    setCurrentSec(0.42);
    setDetectMsg(preset.note);
    setSaveFeedback(null);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setSourceLabel(file.name);
    setDetectMsg("Scrub slider to exact takeoff & landing frame, or run Auto-Detect Motion.");
    setSaveFeedback(null);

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
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access requires HTTPS or a modern mobile browser.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, frameRate: { ideal: 60 } },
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
      setCameraError(err instanceof Error ? err.message : "Could not open device camera.");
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
      setSourceLabel(`Camera Capture · ${new Date().toLocaleTimeString()}`);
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
      setDetectMsg("Clip recorded offline! Mark Takeoff & Landing frames or tap Auto-Detect.");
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
    const step = deltaFrames / Math.max(15, fps);
    seekTo(currentSec + step);
  };

  const runMotionAutoDetect = async () => {
    if (!videoRef.current || !videoUrl || detecting) return;
    setDetecting(true);
    setDetectMsg("Scanning luminance spikes across frames...");
    try {
      const vid = videoRef.current;
      const totalDur = Number.isFinite(vid.duration) && vid.duration > 0.2 ? vid.duration : durationSec;
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas context unavailable");

      const sampleCount = Math.min(48, Math.max(18, Math.floor(totalDur * 18)));
      const samples: { timeSec: number; motionEnergy: number }[] = [];
      let prevPixels: Uint8ClampedArray | null = null;

      for (let i = 0; i < sampleCount; i++) {
        const t = (i / Math.max(1, sampleCount - 1)) * totalDur;
        vid.currentTime = t;
        await new Promise<void>((res) => {
          const done = () => res();
          vid.addEventListener("seeked", done, { once: true });
          window.setTimeout(done, 180);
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
        setDetectMsg("Auto-Detect highlighted takeoff & landing frames. Fine-tune +-1 frame below.");
      } else {
        setDetectMsg("Could not isolate clear quiet apex. Scrub frames manually below.");
      }
    } catch {
      setDetectMsg("Auto-Detect skipped. Scrub manually with -1 / +1 Frame buttons.");
    } finally {
      setDetecting(false);
    }
  };

  const metrics = computeJumpMetrics({
    mode: protocol,
    contactStartSec,
    takeoffSec,
    landingSec,
    bodyWeightKg,
  });

  const handleSaveResult = async () => {
    if (!onSaveJumpMeasurement || !profileId) return;
    await onSaveJumpMeasurement({
      profileId,
      protocol,
      heightCm: metrics.heightCm,
      heightIn: metrics.heightInches,
      flightTimeSec: metrics.flightTimeSec,
      gctSec: metrics.gctSec,
      rsi: metrics.rsi,
      peakPowerW: metrics.peakPowerW,
      fps,
      clipId: recordedBlobId,
      note: detectMsg || `${PROTOCOL_LABELS[protocol].shortLabel} logged at ${fps}fps.`,
      createdAt: new Date().toISOString(),
    });
    setSaveFeedback(`Saved ${metrics.heightCm} cm (${metrics.heightInches} in) to Progress -> ${PROTOCOL_LABELS[protocol].shortLabel}`);
  };

  const exportHudCard = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 420;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#0b0d0a";
    ctx.fillRect(0, 0, 720, 420);
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 684, 384);

    ctx.fillStyle = "#22c55e";
    ctx.font = "700 18px sans-serif";
    ctx.fillText(`FA ZONE FLIGHT LAB · ${PROTOCOL_LABELS[protocol].label.toUpperCase()}`, 44, 66);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 84px monospace";
    ctx.fillText(`${metrics.heightCm.toFixed(1)} cm`, 44, 175);

    ctx.fillStyle = "#9ba399";
    ctx.font = "600 28px monospace";
    ctx.fillText(`${metrics.heightInches.toFixed(1)} in · Flight ${metrics.flightTimeSec.toFixed(3)}s`, 44, 224);

    if (metrics.rsi !== null && metrics.gctMs !== null) {
      ctx.fillStyle = "#f59e0b";
      ctx.fillText(`GCT: ${metrics.gctMs} ms · RSI: ${metrics.rsi.toFixed(2)}`, 44, 276);
    } else if (metrics.peakPowerW !== null) {
      ctx.fillStyle = "#22c55e";
      ctx.fillText(`Estimated Peak Power: ${metrics.peakPowerW} W`, 44, 276);
    }

    ctx.fillStyle = "#7b8479";
    ctx.font = "500 16px sans-serif";
    ctx.fillText("Offline Jump Kinematics · Thunderbird, North Caloocan", 44, 368);

    setCardUrl(canvas.toDataURL("image/png"));
  };

  return (
    <div className={embedded ? "app-section" : "page"} style={embedded ? undefined : { maxWidth: "68rem" }}>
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

      <div className="analyzer-shell">
        <div className="analyzer-left">
          {/* Protocol & FPS Bar */}
          <div className="dcard" style={{ display: "grid", gap: "0.85rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <div>
                <span className="eyebrow" style={{ margin: 0 }}>Compare Matching Tests Only</span>
                <h2 style={{ margin: "0.15rem 0 0", fontSize: "1.2rem", fontWeight: 800 }}>Jump &amp; RSI Analyzer</h2>
              </div>
              <label className="compact-select">
                <span>FPS</span>
                <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                  <option value={120}>120 fps</option>
                  <option value={240}>240 fps</option>
                </select>
              </label>
            </div>

            <div className="week-tabs">
              {VALID_JUMP_PROTOCOLS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`mini-pill ${protocol === p ? "is-active" : ""}`}
                  onClick={() => {
                    setProtocol(p);
                    if (p !== "drop_rsi") setContactStartSec(null);
                  }}
                >
                  {PROTOCOL_LABELS[p].shortLabel}
                </button>
              ))}
            </div>

            {/* Source Picker */}
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              {!cameraActive ? (
                <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={startCamera}>
                  <Icon name="video" size={15} /> Film Live Jump
                </button>
              ) : (
                <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={stopCamera}>
                  Stop Camera
                </button>
              )}

              <label className="fa-btn fa-btn--ghost fa-btn--small" style={{ cursor: "pointer" }}>
                Upload Video
                <input type="file" accept="video/*" onChange={handleUploadFile} style={{ display: "none" }} />
              </label>

              {PRESET_CLIPS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="mini-pill"
                  onClick={() => loadPreset(c)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {cameraError && <p className="field-error" style={{ margin: 0 }}>{cameraError}</p>}

            {/* Video Stage */}
            <div className="analyzer-stage">
              {cameraActive ? (
                <div style={{ display: "grid", gap: "0.6rem" }}>
                  <video ref={liveVideoRef} playsInline muted className="analyzer-video" />
                  <button
                    type="button"
                    className={`fa-btn ${isRecording ? "fa-btn--danger-ghost" : "fa-btn--primary"}`}
                    onClick={toggleRecording}
                  >
                    {isRecording ? "Stop Recording Jump Clip" : "Start Recording Now"}
                  </button>
                </div>
              ) : videoUrl ? (
                <video
                  ref={videoRef}
                  src={videoUrl}
                  playsInline
                  muted
                  controls
                  onLoadedMetadata={(e) => {
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setDurationSec(d);
                  }}
                  onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
                  className="analyzer-video"
                />
              ) : (
                <div className="analyzer-placeholder">
                  <img
                    src="/assets/photos/jump-analyzer-court.jpg"
                    alt="FA Zone Vertical Jump Testing Frame"
                    className="analyzer-placeholder__img"
                  />
                  <div className="analyzer-placeholder__overlay">
                    <strong>{sourceLabel}</strong>
                    <span>Load live camera, choose a local clip, or test a calibrated sample above. Works 100% offline.</span>
                  </div>
                </div>
              )}
            </div>

            {/* Frame-by-frame Scrub & Mark Controls */}
            <div className="scrubber-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                <span style={{ fontFamily: "var(--fa-mono)", fontSize: "0.84rem" }}>
                  Frame Time: <strong>{currentSec.toFixed(3)}s</strong>
                </span>
                <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                  <button type="button" className="mini-pill" onClick={() => stepFrame(-1)}>-1 Frame</button>
                  <button type="button" className="mini-pill" onClick={() => stepFrame(1)}>+1 Frame</button>
                  {videoUrl && (
                    <button type="button" className="mini-pill is-active" disabled={detecting} onClick={runMotionAutoDetect}>
                      {detecting ? "Scanning..." : "Auto-Detect Frames"}
                    </button>
                  )}
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={durationSec}
                step={1 / Math.max(30, fps)}
                value={currentSec}
                onChange={(e) => seekTo(Number(e.target.value))}
                style={{ width: "100%", accentColor: "#22c55e" }}
              />

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))", gap: "0.5rem" }}>
                {protocol === "drop_rsi" && (
                  <button
                    type="button"
                    className="fa-btn fa-btn--ghost fa-btn--small"
                    onClick={() => setContactStartSec(Math.round(currentSec * 1000) / 1000)}
                  >
                    T1 Touch ({contactStartSec !== null ? `${contactStartSec.toFixed(3)}s` : "Unset"})
                  </button>
                )}
                <button
                  type="button"
                  className="fa-btn fa-btn--ghost fa-btn--small"
                  onClick={() => setTakeoffSec(Math.round(currentSec * 1000) / 1000)}
                >
                  T2 Takeoff ({takeoffSec.toFixed(3)}s)
                </button>
                <button
                  type="button"
                  className="fa-btn fa-btn--ghost fa-btn--small"
                  onClick={() => setLandingSec(Math.round(currentSec * 1000) / 1000)}
                >
                  T3 Landing ({landingSec.toFixed(3)}s)
                </button>
              </div>

              {detectMsg && <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>{detectMsg}</p>}
            </div>
          </div>
        </div>

        {/* Right Telemetry Panel */}
        <aside className="analyzer-right dcard" style={{ display: "grid", gap: "1rem", alignContent: "start" }}>
          <span className="eyebrow" style={{ margin: 0 }}>Kinematic Readout ({PROTOCOL_LABELS[protocol].shortLabel})</span>

          <div className="readout-big">
            <strong>
              {lengthUnit === "in"
                ? `${metrics.heightInches.toFixed(1)} in`
                : `${metrics.heightCm.toFixed(1)} cm`}
            </strong>
            <span className="muted" style={{ fontFamily: "var(--fa-mono)" }}>
              {lengthUnit === "in"
                ? `${metrics.heightCm.toFixed(1)} cm · ${metrics.flightTimeSec.toFixed(3)}s flight`
                : `${metrics.heightInches.toFixed(1)} in · ${metrics.flightTimeSec.toFixed(3)}s flight`}
            </span>
          </div>

          <div className="recap-stats">
            <div>
              <span>Peak Power</span>
              <strong style={{ color: "var(--fa-green)" }}>
                {metrics.peakPowerW ? `${metrics.peakPowerW} W` : "-"}
              </strong>
            </div>
            <div>
              <span>Ground Contact</span>
              <strong style={{ color: metrics.gctMs && metrics.gctMs <= 200 ? "var(--fa-green)" : "#fbbf24" }}>
                {metrics.gctMs !== null ? `${metrics.gctMs} ms` : "N/A"}
              </strong>
            </div>
            <div>
              <span>RSI Score</span>
              <strong>{metrics.rsi !== null ? metrics.rsi.toFixed(2) : "N/A"}</strong>
            </div>
          </div>

          {onSaveJumpMeasurement && profileId ? (
            <button
              type="button"
              className="fa-btn fa-btn--primary fa-btn--block"
              onClick={handleSaveResult}
            >
              <Icon name="check" size={17} />
              Save to {PROTOCOL_LABELS[protocol].shortLabel} Progress
            </button>
          ) : (
            go && (
              <button
                type="button"
                className="fa-btn fa-btn--primary fa-btn--block"
                onClick={() => go("app")}
              >
                Sign In to Save Progress
              </button>
            )
          )}

          <button type="button" className="fa-btn fa-btn--ghost fa-btn--block" onClick={exportHudCard}>
            <Icon name="download" size={16} /> Export HUD Share Card (PNG)
          </button>

          {saveFeedback && (
            <p role="status" style={{ margin: 0, color: "var(--fa-green)", fontSize: "0.82rem" }}>
              {saveFeedback}
            </p>
          )}

          {cardUrl && (
            <div style={{ display: "grid", gap: "0.5rem" }}>
              <img src={cardUrl} alt="FA Zone Flight HUD Card" style={{ width: "100%", borderRadius: "0.5rem", border: "1px solid var(--fa-border)" }} />
              <a href={cardUrl} download={`fazone-jump-${metrics.heightCm}cm.png`} className="mini-pill is-active" style={{ textAlign: "center", justifyContent: "center" }}>
                Download PNG Card
              </a>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
