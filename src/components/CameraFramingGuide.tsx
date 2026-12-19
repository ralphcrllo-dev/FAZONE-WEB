import { useEffect, useRef, useState, type RefObject } from "react";
import {
  evaluateLiveFrameFraming,
  playFramingReadyCue,
  type DeviceTiltReading,
  type FramingAssessment,
  type FramingMode,
  type FramingPreviewPreset,
  type FramingStatus,
} from "../cv/framingGuide";

const LIVE_SAMPLE_INTERVAL_MS = 180;
const OFFSCREEN_MAX_DIM = 160;

type ToneClass = "is-ready" | "is-warn" | "is-bad";

type DeviceOrientationPermissionCtor = {
  requestPermission?: () => Promise<"granted" | "denied">;
};

type NormalizedBBox = {
  nx: number;
  ny: number;
  nw: number;
  nh: number;
};

type CompactCheck = {
  id: "distance" | "angle" | "lighting" | "stability";
  label: string;
  ok: boolean;
  detail: string;
};

const PREVIEW_OPTIONS: ReadonlyArray<{
  key: FramingPreviewPreset | null;
  label: string;
}> = [
  { key: null, label: "Off" },
  { key: "good", label: "Good Angle" },
  { key: "too_close", label: "Too Close" },
  { key: "bad_angle", label: "Tilted" },
  { key: "too_far", label: "Too Far" },
];

function toneFromStatus(status: FramingStatus): ToneClass {
  if (status === "ready") return "is-ready";
  if (status === "too_close" || status === "feet_clipped" || status === "no_headroom") {
    return "is-bad";
  }
  return "is-warn";
}

function colorFromTone(tone: ToneClass): string {
  if (tone === "is-ready") return "#22c55e";
  if (tone === "is-bad") return "#ef4444";
  return "#f59e0b";
}

function buildCompactChecks(assessment: FramingAssessment): CompactCheck[] {
  const byId = new Map(assessment.checks.map((c) => [c.id, c]));
  const distance = byId.get("distance");
  const margins = byId.get("margins");
  const angle = byId.get("angle");
  const lighting = byId.get("lighting");
  const stability = byId.get("stability");

  const distanceDetail = [distance?.detail, margins?.detail].filter(Boolean).join(" ");

  return [
    {
      id: "distance",
      label: "Distance",
      ok: Boolean(distance?.ok) && Boolean(margins?.ok),
      detail: distanceDetail || "Check subject distance and margins.",
    },
    {
      id: "angle",
      label: "Angle",
      ok: Boolean(angle?.ok),
      detail: angle?.detail ?? "Keep phone level and square.",
    },
    {
      id: "lighting",
      label: "Light",
      ok: Boolean(lighting?.ok),
      detail: lighting?.detail ?? "Ensure clear lighting.",
    },
    {
      id: "stability",
      label: "Steady",
      ok: Boolean(stability?.ok),
      detail: stability?.detail ?? "Hold phone steady or mount on a tripod.",
    },
  ];
}

function formatTiltDeg(deg: number): string {
  const rounded = Math.round(deg * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(1)} deg`;
}

function getRequestPermissionFn(): (() => Promise<"granted" | "denied">) | null {
  if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return null;
  const ctor = (window as unknown as { DeviceOrientationEvent?: DeviceOrientationPermissionCtor })
    .DeviceOrientationEvent;
  return typeof ctor?.requestPermission === "function" ? ctor.requestPermission.bind(ctor) : null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawFramingArCanvas(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  mode: FramingMode,
  assessment: FramingAssessment,
  normalizedBox: NormalizedBBox | null,
  isPreview: boolean
) {
  const tone = toneFromStatus(assessment.status);
  const accent = colorFromTone(tone);
  const accentDim =
    tone === "is-ready"
      ? "rgba(34, 197, 94, 0.24)"
      : tone === "is-bad"
        ? "rgba(239, 68, 68, 0.24)"
        : "rgba(245, 158, 11, 0.24)";
  const accentFill =
    tone === "is-ready"
      ? "rgba(34, 197, 94, 0.09)"
      : tone === "is-bad"
        ? "rgba(239, 68, 68, 0.11)"
        : "rgba(245, 158, 11, 0.09)";

  ctx.clearRect(0, 0, cssW, cssH);

  // Subtle dark viewfinder wash so AR brackets pop over bright court floors
  if (isPreview) {
    ctx.fillStyle = "rgba(6, 9, 6, 0.34)";
    ctx.fillRect(0, 0, cssW, cssH);
  }

  // Outer HomeCourt-style AR corner brackets
  const padX = Math.max(10, Math.round(cssW * 0.045));
  const padTop = isPreview ? (mode === "sprint" ? 12 : 16) : Math.max(12, Math.round(cssH * 0.03));
  const padBot = isPreview ? (mode === "sprint" ? 12 : 16) : Math.max(14, Math.round(cssH * 0.03));
  const left = padX;
  const top = padTop;
  const right = cssW - padX;
  const bottom = cssH - padBot;
  const cornerLen = Math.max(18, Math.min(36, Math.min(cssW, cssH) * 0.095));

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  // Top-left
  ctx.moveTo(left, top + cornerLen);
  ctx.lineTo(left, top);
  ctx.lineTo(left + cornerLen, top);
  // Top-right
  ctx.moveTo(right - cornerLen, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, top + cornerLen);
  // Bottom-left
  ctx.moveTo(left, bottom - cornerLen);
  ctx.lineTo(left, bottom);
  ctx.lineTo(left + cornerLen, bottom);
  // Bottom-right
  ctx.moveTo(right - cornerLen, bottom);
  ctx.lineTo(right, bottom);
  ctx.lineTo(right, bottom - cornerLen);
  ctx.stroke();
  ctx.restore();

  // Mode-specific safe-zone guide geometry
  if (mode === "jump") {
    const headroomY = cssH * 0.14;
    const floorY = cssH * 0.9;

    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.52)";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(cssW * 0.08, headroomY);
    ctx.lineTo(cssW * 0.92, headroomY);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cssW * 0.08, floorY);
    ctx.lineTo(cssW * 0.92, floorY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = "700 9.5px monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(248, 250, 252, 0.78)";
    ctx.fillText("HEADROOM", cssW * 0.92, Math.max(11, headroomY - 5));
    ctx.fillStyle = accent;
    ctx.fillText("FLOOR LINE", cssW * 0.92, Math.min(cssH - 6, floorY + 12));

    // Ideal full-body safe zone column
    const zoneW = cssW * 0.42;
    const zoneH = cssH * 0.58;
    const zoneX = (cssW - zoneW) / 2;
    const zoneY = cssH * 0.25;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    drawRoundedRect(ctx, zoneX, zoneY, zoneW, zoneH, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else if (mode === "lift") {
    // Vertical bar-path corridor + 450mm target ring
    const corridorW = cssW * 0.34;
    const corridorX = (cssW - corridorW) / 2;
    const corridorTop = cssH * 0.16;
    const corridorBot = cssH * 0.84;

    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    ctx.fillRect(corridorX, corridorTop, corridorW, corridorBot - corridorTop);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(corridorX, corridorTop);
    ctx.lineTo(corridorX, corridorBot);
    ctx.moveTo(corridorX + corridorW, corridorTop);
    ctx.lineTo(corridorX + corridorW, corridorBot);
    ctx.stroke();

    // Center plumb line
    ctx.strokeStyle = accentDim;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cssW * 0.5, corridorTop);
    ctx.lineTo(cssW * 0.5, corridorBot);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ideal 450mm target ring
    const targetR = Math.max(24, Math.min(58, cssW * 0.115));
    const targetY = cssH * 0.5;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cssW * 0.5, targetY, targetR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = "700 9.5px monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(248, 250, 252, 0.82)";
    ctx.fillText("BAR PATH CORRIDOR", cssW * 0.5, corridorTop - 6);
    ctx.fillStyle = accent;
    ctx.fillText("450MM TARGET", cssW * 0.5, targetY + targetR + 13);
    ctx.restore();
  } else {
    // Sprint horizontal lane + virtual start/finish gate guides
    const laneTop = cssH * 0.38;
    const laneBot = cssH * 0.84;
    const gateStartX = cssW * 0.16;
    const gateFinishX = cssW * 0.84;

    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    ctx.fillRect(0, laneTop, cssW, laneBot - laneTop);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(0, laneTop);
    ctx.lineTo(cssW, laneTop);
    ctx.moveTo(0, laneBot);
    ctx.lineTo(cssW, laneBot);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(gateStartX, laneTop - 8);
    ctx.lineTo(gateStartX, laneBot + 8);
    ctx.moveTo(gateFinishX, laneTop - 8);
    ctx.lineTo(gateFinishX, laneBot + 8);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = "700 9.5px monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.fillText("START", gateStartX, Math.min(cssH - 5, laneBot + 16));
    ctx.fillText("FINISH", gateFinishX, Math.min(cssH - 5, laneBot + 16));
    ctx.restore();
  }

  // Subject silhouette bounding box highlight
  const hasBox =
    normalizedBox !== null && normalizedBox.nw > 0.02 && normalizedBox.nh > 0.02;
  if (hasBox && normalizedBox) {
    const bx = normalizedBox.nx * cssW;
    const by = normalizedBox.ny * cssH;
    const bw = normalizedBox.nw * cssW;
    const bh = normalizedBox.nh * cssH;

    ctx.save();
    ctx.fillStyle = accentFill;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    drawRoundedRect(ctx, bx, by, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    if (mode === "jump") {
      // Minimal stylized athlete silhouette inside jump bbox
      const cx = bx + bw / 2;
      const headR = Math.max(5, Math.min(18, Math.min(bw, bh) * 0.095));
      ctx.strokeStyle = accentDim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, by + headR + bh * 0.05, headR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, by + headR * 2 + bh * 0.06);
      ctx.lineTo(cx, by + bh * 0.56);
      ctx.moveTo(cx - bw * 0.24, by + bh * 0.34);
      ctx.lineTo(cx + bw * 0.24, by + bh * 0.34);
      ctx.moveTo(cx, by + bh * 0.56);
      ctx.lineTo(cx - bw * 0.16, by + bh * 0.94);
      ctx.moveTo(cx, by + bh * 0.56);
      ctx.lineTo(cx + bw * 0.16, by + bh * 0.94);
      ctx.stroke();
    } else if (mode === "lift") {
      // Circular plate silhouette highlight inside bbox
      const r = Math.max(10, Math.min(bw, bh) * 0.44);
      const cx = bx + bw / 2;
      const cy = by + bh / 2;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Runner center crosshair dot inside sprint lane bbox
      const cx = bx + bw / 2;
      const cy = by + bh * 0.45;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(3, Math.min(6, bw * 0.1)), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Center horizon tilt level indicator bar (rotates with estimatedTiltDeg)
  const tiltLimit = mode === "jump" ? 7 : 6;
  const tiltOk = Math.abs(assessment.estimatedTiltDeg) <= tiltLimit;
  const levelColor = tiltOk ? "#22c55e" : "#f59e0b";
  const midX = cssW * 0.5;
  const midY = mode === "sprint" ? cssH * 0.61 : cssH * 0.5;
  const barHalf = Math.max(44, Math.min(92, cssW * 0.24));
  const clampedAngleRad =
    (Math.max(-22, Math.min(22, assessment.estimatedTiltDeg)) * Math.PI) / 180;

  ctx.save();
  // Reference horizontal tick marks (fixed at 0 deg)
  ctx.strokeStyle = "rgba(255, 255, 255, 0.48)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(midX - barHalf - 12, midY);
  ctx.lineTo(midX - barHalf - 3, midY);
  ctx.moveTo(midX + barHalf + 3, midY);
  ctx.lineTo(midX + barHalf + 12, midY);
  ctx.stroke();

  // Tilted live level bar
  ctx.translate(midX, midY);
  ctx.rotate(clampedAngleRad);
  ctx.strokeStyle = levelColor;
  ctx.lineWidth = tiltOk ? 2.4 : 2.8;
  ctx.beginPath();
  ctx.moveTo(-barHalf, 0);
  ctx.lineTo(-10, 0);
  ctx.moveTo(10, 0);
  ctx.lineTo(barHalf, 0);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.stroke();

  if (tiltOk) {
    ctx.fillStyle = levelColor;
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function CameraFramingGuide({
  mode,
  videoRef,
  active,
  previewAssessment = null,
  onAssessmentChange,
}: {
  mode: FramingMode;
  videoRef?: RefObject<HTMLVideoElement | null>;
  active: boolean;
  previewAssessment?: FramingAssessment | null;
  onAssessmentChange?: (a: FramingAssessment | null) => void;
}) {
  const [liveAssessment, setLiveAssessment] = useState<FramingAssessment | null>(null);
  const [liveNormBox, setLiveNormBox] = useState<NormalizedBBox | null>(null);
  const [chimeOn, setChimeOn] = useState<boolean>(true);
  const [tiltPermState, setTiltPermState] = useState<"idle" | "granted" | "denied">("idle");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const prevGrayRef = useRef<Uint8ClampedArray | null>(null);
  const deviceTiltRef = useRef<DeviceTiltReading>({ betaDeg: null, gammaDeg: null });
  const lastSampleMsRef = useRef<number>(0);
  const prevReadyRef = useRef<boolean>(false);
  const chimeOnRef = useRef<boolean>(chimeOn);
  const onAssessmentChangeRef = useRef(onAssessmentChange);

  useEffect(() => {
    chimeOnRef.current = chimeOn;
  }, [chimeOn]);

  useEffect(() => {
    onAssessmentChangeRef.current = onAssessmentChange;
  }, [onAssessmentChange]);

  const isPreview = previewAssessment !== null;
  const isLive = active && !isPreview && Boolean(videoRef);
  const displayedAssessment = isPreview ? previewAssessment : isLive ? liveAssessment : null;

  const canRequestTiltPermission = isLive && getRequestPermissionFn() !== null && tiltPermState === "idle";

  // Listen to DeviceOrientationEvent during live capture
  useEffect(() => {
    if (!isLive || typeof window === "undefined") {
      deviceTiltRef.current = { betaDeg: null, gammaDeg: null };
      return;
    }

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      deviceTiltRef.current = {
        betaDeg: typeof ev.beta === "number" && Number.isFinite(ev.beta) ? ev.beta : null,
        gammaDeg: typeof ev.gamma === "number" && Number.isFinite(ev.gamma) ? ev.gamma : null,
      };
    };

    window.addEventListener("deviceorientation", handleOrientation);
    return () => {
      window.removeEventListener("deviceorientation", handleOrientation);
    };
  }, [isLive, tiltPermState]);

  const requestTiltSensor = async () => {
    const requestFn = getRequestPermissionFn();
    if (!requestFn) return;
    try {
      const res = await requestFn();
      setTiltPermState(res === "granted" ? "granted" : "denied");
    } catch {
      setTiltPermState("denied");
    }
  };

  // Throttled 180ms live camera framing evaluation loop
  useEffect(() => {
    if (!isLive || !videoRef) {
      prevGrayRef.current = null;
      prevReadyRef.current = false;
      setLiveAssessment(null);
      setLiveNormBox(null);
      onAssessmentChangeRef.current?.(null);
      return;
    }

    let rafId = 0;
    let cancelled = false;
    lastSampleMsRef.current = 0;

    if (!offscreenRef.current) {
      offscreenRef.current = document.createElement("canvas");
    }

    const tick = (now: number) => {
      if (cancelled) return;

      if (now - lastSampleMsRef.current >= LIVE_SAMPLE_INTERVAL_MS) {
        lastSampleMsRef.current = now;
        const vid = videoRef.current;

        if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
          const vw = vid.videoWidth;
          const vh = vid.videoHeight;
          const scale = Math.min(1, OFFSCREEN_MAX_DIM / Math.max(vw, vh));
          const sw = Math.max(16, Math.round(vw * scale));
          const sh = Math.max(16, Math.round(vh * scale));

          const off = offscreenRef.current!;
          if (off.width !== sw || off.height !== sh) {
            off.width = sw;
            off.height = sh;
            prevGrayRef.current = null;
          }

          const offCtx = off.getContext("2d", { willReadFrequently: true });
          if (offCtx) {
            offCtx.drawImage(vid, 0, 0, sw, sh);
            const { assessment, grayFrame } = evaluateLiveFrameFraming(offCtx, sw, sh, {
              mode,
              prevGray: prevGrayRef.current,
              deviceTilt: deviceTiltRef.current,
            });
            prevGrayRef.current = grayFrame;

            if (assessment.subjectBBox) {
              setLiveNormBox({
                nx: assessment.subjectBBox.x / sw,
                ny: assessment.subjectBBox.y / sh,
                nw: assessment.subjectBBox.width / sw,
                nh: assessment.subjectBBox.height / sh,
              });
            } else {
              setLiveNormBox(null);
            }

            if (chimeOnRef.current && !prevReadyRef.current && assessment.ready) {
              playFramingReadyCue();
            }
            prevReadyRef.current = assessment.ready;

            setLiveAssessment(assessment);
            onAssessmentChangeRef.current?.(assessment);
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      onAssessmentChangeRef.current?.(null);
    };
  }, [isLive, mode, videoRef]);

  // Render AR overlay canvas whenever assessment or container size changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !displayedAssessment) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const normBox: NormalizedBBox | null = isPreview
      ? displayedAssessment.subjectBBox
        ? {
            nx: Math.max(0, Math.min(1, (1 - displayedAssessment.subjectWidthRatio) / 2)),
            ny: Math.max(0, Math.min(1, displayedAssessment.topMarginRatio)),
            nw: Math.max(0, Math.min(1, displayedAssessment.subjectWidthRatio)),
            nh: Math.max(0, Math.min(1, displayedAssessment.subjectHeightRatio)),
          }
        : null
      : liveNormBox;

    const paint = () => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(120, Math.round(rect.width || 320));
      const cssH = Math.max(120, Math.round(rect.height || 320));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      drawFramingArCanvas(ctx, cssW, cssH, mode, displayedAssessment, normBox, isPreview);
      ctx.restore();
    };

    paint();

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => paint());
      ro.observe(canvas);
      return () => ro.disconnect();
    }
    return undefined;
  }, [displayedAssessment, isPreview, liveNormBox, mode]);

  if (!isPreview && !isLive) {
    return null;
  }

  const tone: ToneClass = displayedAssessment ? toneFromStatus(displayedAssessment.status) : "is-warn";
  const tiltLimit = mode === "jump" ? 7 : 6;
  const tiltOk = displayedAssessment
    ? Math.abs(displayedAssessment.estimatedTiltDeg) <= tiltLimit
    : true;
  const compactChecks = displayedAssessment ? buildCompactChecks(displayedAssessment) : [];

  const headline = displayedAssessment?.headline ?? "Checking frame...";
  const directive =
    displayedAssessment?.directive ??
    (mode === "jump"
      ? "Stand in view with full body and headroom clear."
      : mode === "lift"
        ? "Position camera side-on facing the 450mm plate."
        : "Frame the sprint lane perpendicular to both gates.");

  const checklistEl =
    compactChecks.length > 0 ? (
      <div className="fg-checks-bar" role="status" aria-label="Camera framing checks">
        {compactChecks.map((item) => (
          <span
            key={item.id}
            title={item.detail}
            className={`fg-check-chip ${item.ok ? "is-ok" : "is-fail"}`}
          >
            <i className="fg-check-dot" aria-hidden="true" />
            <span>{item.label}</span>
          </span>
        ))}
      </div>
    ) : null;

  return (
    <div
      className={`fg-overlay ${isPreview ? "is-preview" : "is-live"} ${
        mode === "sprint" ? "is-sprint" : ""
      } ${tone}`}
      aria-live="polite"
    >
      <canvas
        ref={canvasRef}
        className="fg-canvas"
        aria-label="Camera framing AR brackets, safe zone, and horizon level guide"
      />

      <div className="fg-hud-top">
        <div className="fg-directive-row">
          <div className={`fg-directive-pill ${tone}`}>
            <div className="fg-directive-head">
              <i className="fg-status-dot" aria-hidden="true" />
              <span className="fg-directive-title">{headline}</span>
              {displayedAssessment && (
                <span className="fg-score-badge">{displayedAssessment.score}</span>
              )}
            </div>
            <p className="fg-directive-sub">{directive}</p>
          </div>
        </div>

        <div className="fg-tools-row">
          {displayedAssessment && (
            <span className={`fg-tilt-pill ${tiltOk ? "is-ok" : "is-fail"}`}>
              Tilt {formatTiltDeg(displayedAssessment.estimatedTiltDeg)}
            </span>
          )}

          {isPreview && <span className="fg-preview-tag">AR Preview</span>}

          {isLive && (
            <button
              type="button"
              className={`fg-tool-btn ${chimeOn ? "is-on" : ""}`}
              onClick={() => setChimeOn((on) => !on)}
              aria-pressed={chimeOn}
            >
              {chimeOn ? "Chime: ON" : "Chime: OFF"}
            </button>
          )}

          {canRequestTiltPermission && (
            <button
              type="button"
              className="fg-tool-btn"
              onClick={() => void requestTiltSensor()}
            >
              Enable Tilt Sensor
            </button>
          )}
        </div>

        {isPreview && checklistEl}
      </div>

      {isLive && <div className="fg-checks-wrap">{checklistEl}</div>}
    </div>
  );
}

export function FramingStatusBadge({
  assessment,
  previewPreset,
  onSelectPreview,
  compact = false,
}: {
  assessment: FramingAssessment | null;
  previewPreset: FramingPreviewPreset | null;
  onSelectPreview: (preset: FramingPreviewPreset | null) => void;
  compact?: boolean;
}) {
  const tone: ToneClass | null = assessment ? toneFromStatus(assessment.status) : null;

  return (
    <div className={`fg-status-bar ${compact ? "is-compact" : ""}`}>
      {assessment && tone && (
        <div className={`fg-report-pill ${tone}`} role="status" aria-live="polite">
          <div className="fg-report-main">
            <i className="fg-status-dot" aria-hidden="true" />
            <strong>{assessment.headline}</strong>
            <span className="fg-score-badge">{assessment.score}/100</span>
          </div>
          <span className="fg-report-sub">{assessment.directive}</span>
        </div>
      )}

      <div className="fg-preview-strip" role="group" aria-label="Framing check preview states">
        <span className="fg-preview-label">Framing Check:</span>
        <div className="fg-preview-pills">
          {PREVIEW_OPTIONS.map((opt) => (
            <button
              key={opt.key ?? "off"}
              type="button"
              className={`fg-preview-btn ${previewPreset === opt.key ? "is-active" : ""}`}
              aria-pressed={previewPreset === opt.key}
              onClick={() => onSelectPreview(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default CameraFramingGuide;

