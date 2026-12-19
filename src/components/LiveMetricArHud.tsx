import { useEffect, useRef, useState } from "react";
import type {
  LiveArFlash,
  LiveArSuite,
  LiveJumpSnapshot,
  LiveLiftSnapshot,
  LiveSprintSnapshot,
} from "../cv/liveMetricEngine";
import { Icon } from "./Icons";

export interface LiveMetricArHudProps {
  suite: LiveArSuite;
  active: boolean;
  sessionElapsedSec: number;
  statusLabel: string;
  statusTone?: "ready" | "active" | "warn" | "idle";
  counterLabel: string;
  counterValue: string;
  streakCount?: number;
  streakLabel?: string;
  flash: LiveArFlash | null;
  audioEnabled: boolean;
  voiceEnabled: boolean;
  onToggleAudio: () => void;
  onToggleVoice: () => void;
  // Mode-specific telemetry snapshots for spatial AR Canvas2D rendering
  jumpSnapshot?: LiveJumpSnapshot | null;
  targetHeightCm?: number;
  liftSnapshot?: LiveLiftSnapshot | null;
  stopLossPct?: number;
  sprintSnapshot?: LiveSprintSnapshot | null;
  startGatePct?: number;
  finishGatePct?: number;
  splitFractions?: number[];
  liveClockText?: string | null;
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function velStrokeColor(vMs: number, stopLossPct: number, bestVel: number | null): string {
  if (bestVel && bestVel > 0 && vMs > 0.05) {
    const loss = ((bestVel - vMs) / bestVel) * 100;
    if (loss >= stopLossPct) return "#ef4444";
    if (loss >= stopLossPct * 0.6) return "#f59e0b";
  }
  if (vMs < 0.45) return "#ef4444";
  if (vMs < 0.72) return "#f59e0b";
  return "#22c55e";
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

export default function LiveMetricArHud({
  suite,
  active,
  sessionElapsedSec,
  statusLabel,
  statusTone = "ready",
  counterLabel,
  counterValue,
  streakCount = 0,
  streakLabel = "STREAK",
  flash,
  audioEnabled,
  voiceEnabled,
  onToggleAudio,
  onToggleVoice,
  jumpSnapshot,
  targetHeightCm,
  liftSnapshot,
  stopLossPct = 20,
  sprintSnapshot,
  startGatePct = 16,
  finishGatePct = 84,
  splitFractions = [],
  liveClockText = null,
}: LiveMetricArHudProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visibleFlash, setVisibleFlash] = useState<LiveArFlash | null>(null);

  // Auto-dismiss transient Metric flash cards after their duration
  useEffect(() => {
    if (!flash) {
      setVisibleFlash(null);
      return;
    }
    setVisibleFlash(flash);
    const timer = window.setTimeout(() => {
      setVisibleFlash((curr) => (curr && curr.id === flash.id ? null : curr));
    }, flash.durationMs);
    return () => window.clearTimeout(timer);
  }, [flash]);

  // Spatial AR Canvas2D layer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;

    const paint = () => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(180, Math.round(rect.width || 360));
      const cssH = Math.max(160, Math.round(rect.height || 560));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      if (suite === "jump") {
        // Target floor & altitude zone lines
        const jSx = cssW / Math.max(1, jumpSnapshot?.frameWidth ?? 360);
        const jSy = cssH / Math.max(1, jumpSnapshot?.frameHeight ?? 640);
        const floorY =
          jumpSnapshot?.baselineToeY !== null && jumpSnapshot?.baselineToeY !== undefined
            ? Math.min(cssH * 0.94, Math.max(cssH * 0.45, jumpSnapshot.baselineToeY * jSy))
            : cssH * 0.84;
        const targetY = cssH * 0.24;

        // Tracked athlete bounding box corner brackets scaled to live frame dimensions
        if (jumpSnapshot?.currentBox) {
          const bx = jumpSnapshot.currentBox.x * jSx;
          const by = jumpSnapshot.currentBox.y * jSy;
          const bw = jumpSnapshot.currentBox.width * jSx;
          const bh = jumpSnapshot.currentBox.height * jSy;
          const corner = Math.max(10, Math.min(20, Math.min(bw, bh) * 0.14));
          ctx.strokeStyle =
            jumpSnapshot.phase === "airborne"
              ? "rgba(34, 197, 94, 0.95)"
              : "rgba(56, 189, 248, 0.72)";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(bx, by + corner); ctx.lineTo(bx, by); ctx.lineTo(bx + corner, by);
          ctx.moveTo(bx + bw - corner, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + corner);
          ctx.moveTo(bx, by + bh - corner); ctx.lineTo(bx, by + bh); ctx.lineTo(bx + corner, by + bh);
          ctx.moveTo(bx + bw - corner, by + bh); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by + bh - corner);
          ctx.stroke();
        }

        ctx.strokeStyle = "rgba(34, 197, 94, 0.7)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cssW * 0.08, floorY);
        ctx.lineTo(cssW * 0.92, floorY);
        ctx.stroke();

        // Target height altitude marker line
        ctx.strokeStyle = "rgba(249, 115, 22, 0.65)";
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cssW * 0.14, targetY);
        ctx.lineTo(cssW * 0.86, targetY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = "700 9.5px monospace";
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(249, 115, 22, 0.92)";
        const targetLabel =
          typeof targetHeightCm === "number" && targetHeightCm > 0
            ? `TARGET ${targetHeightCm.toFixed(0)} cm`
            : jumpSnapshot?.bestHeightCm
              ? `PB ${jumpSnapshot.bestHeightCm.toFixed(1)} cm`
              : "APEX TARGET";
        ctx.fillText(targetLabel, cssW * 0.86, targetY - 6);

        // Landing/PR expanding ring burst on flash
        if (visibleFlash && !prefersReduced && (visibleFlash.tone === "pr" || visibleFlash.tone === "good")) {
          const age = Math.max(0, now - visibleFlash.createdAtMs);
          if (age < 750) {
            const p = age / 750;
            const radiusX = cssW * (0.14 + p * 0.26);
            const radiusY = 10 + p * 18;
            ctx.strokeStyle =
              visibleFlash.tone === "pr"
                ? `rgba(250, 204, 21, ${(1 - p) * 0.9})`
                : `rgba(34, 197, 94, ${(1 - p) * 0.85})`;
            ctx.lineWidth = 3 * (1 - p * 0.5);
            ctx.beginPath();
            ctx.ellipse(cssW * 0.5, floorY, radiusX, radiusY, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Subtle phase indicator glow corners when airborne
        if (jumpSnapshot?.phase === "airborne") {
          ctx.strokeStyle = "rgba(34, 197, 94, 0.92)";
          ctx.lineWidth = 3.5;
          drawRoundedRect(ctx, 8, 8, cssW - 16, cssH - 16, 12);
          ctx.stroke();
        }
      } else if (suite === "lift") {
        // Right-edge live velocity zone gauge
        const gaugeW = 12;
        const gaugeX = cssW - 24;
        const gaugeTop = cssH * 0.2;
        const gaugeH = cssH * 0.52;

        ctx.fillStyle = "rgba(11, 13, 10, 0.72)";
        drawRoundedRect(ctx, gaugeX - 2, gaugeTop - 2, gaugeW + 4, gaugeH + 4, 8);
        ctx.fill();

        const grad = ctx.createLinearGradient(0, gaugeTop, 0, gaugeTop + gaugeH);
        grad.addColorStop(0, "#22c55e");
        grad.addColorStop(0.55, "#f59e0b");
        grad.addColorStop(1, "#ef4444");
        ctx.fillStyle = grad;
        drawRoundedRect(ctx, gaugeX, gaugeTop, gaugeW, gaugeH, 6);
        ctx.fill();

        // Stop threshold notch
        const bestV = liftSnapshot?.bestMeanVelMs ?? 0.85;
        const maxGaugeV = Math.max(1.2, bestV * 1.25);
        const cutoffV = bestV * (1 - stopLossPct / 100);
        const cutoffY = gaugeTop + (1 - Math.min(1, Math.max(0, cutoffV / maxGaugeV))) * gaugeH;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gaugeX - 5, cutoffY);
        ctx.lineTo(gaugeX + gaugeW + 4, cutoffY);
        ctx.stroke();

        // Moving live speed needle
        const curV = Math.max(0, liftSnapshot?.currentVelMs ?? 0);
        const needleY = gaugeTop + (1 - Math.min(1, Math.max(0, curV / maxGaugeV))) * gaugeH;
        ctx.fillStyle = liftSnapshot?.stopTriggered ? "#ef4444" : "#f8fafc";
        ctx.beginPath();
        ctx.moveTo(gaugeX - 10, needleY);
        ctx.lineTo(gaugeX - 2, needleY - 5);
        ctx.lineTo(gaugeX - 2, needleY + 5);
        ctx.closePath();
        ctx.fill();

        ctx.font = "700 8.5px monospace";
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(248, 250, 252, 0.85)";
        ctx.fillText("m/s", gaugeX + gaugeW, gaugeTop - 7);

        // Live glowing bar-path ribbon (scaled against live frame dimensions)
        const lSx = cssW / Math.max(1, liftSnapshot?.frameWidth ?? 360);
        const lSy = cssH / Math.max(1, liftSnapshot?.frameHeight ?? 640);
        const trail = liftSnapshot?.barTrail ?? [];
        if (trail.length > 1) {
          ctx.lineWidth = 3.6;
          ctx.lineCap = "round";
          for (let i = 1; i < trail.length; i++) {
            const a = trail[i - 1]!;
            const b = trail[i]!;
            ctx.strokeStyle = b.concentric
              ? velStrokeColor(b.vMs, stopLossPct, liftSnapshot?.bestMeanVelMs ?? null)
              : "rgba(148, 163, 184, 0.35)";
            ctx.beginPath();
            ctx.moveTo(a.x * lSx, a.y * lSy);
            ctx.lineTo(b.x * lSx, b.y * lSy);
            ctx.stroke();
          }
        }

        // Plate lock ring
        if (liftSnapshot?.plateCenter) {
          const cx = liftSnapshot.plateCenter.x * lSx;
          const cy = liftSnapshot.plateCenter.y * lSy;
          const rad = Math.max(18, (liftSnapshot.plateDiameterPx * 0.5) * ((lSx + lSy) * 0.5));
          const ringColor = liftSnapshot.stopTriggered ? "#ef4444" : "#22c55e";
          ctx.strokeStyle = ringColor;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (suite === "sprint") {
        // Glowing laser Start, Split, and Finish gates
        const startX = (startGatePct / 100) * cssW;
        const finishX = (finishGatePct / 100) * cssW;
        const startFlashed =
          sprintSnapshot?.startGateFlashedAt !== null &&
          sprintSnapshot?.startGateFlashedAt !== undefined &&
          now - sprintSnapshot.startGateFlashedAt < 700;
        const finishFlashed =
          sprintSnapshot?.finishGateFlashedAt !== null &&
          sprintSnapshot?.finishGateFlashedAt !== undefined &&
          now - sprintSnapshot.finishGateFlashedAt < 700;

        for (const frac of splitFractions) {
          if (frac <= 0 || frac >= 1) continue;
          const mx = startX + frac * (finishX - startX);
          ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
          ctx.setLineDash([4, 5]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(mx, cssH * 0.16);
          ctx.lineTo(mx, cssH * 0.88);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Start beam
        ctx.strokeStyle = startFlashed ? "#86efac" : "#22c55e";
        ctx.lineWidth = startFlashed ? 5 : 2.6;
        ctx.beginPath();
        ctx.moveTo(startX, cssH * 0.12);
        ctx.lineTo(startX, cssH * 0.9);
        ctx.stroke();

        // Finish beam
        ctx.strokeStyle = finishFlashed ? "#fdba74" : "#f97316";
        ctx.lineWidth = finishFlashed ? 5 : 2.6;
        ctx.beginPath();
        ctx.moveTo(finishX, cssH * 0.12);
        ctx.lineTo(finishX, cssH * 0.9);
        ctx.stroke();

        // Live runner bounding box + centroid crosshair scaled to live frame dimensions
        if (sprintSnapshot?.runnerBox) {
          const sSx = cssW / Math.max(1, sprintSnapshot.frameWidth);
          const sSy = cssH / Math.max(1, sprintSnapshot.frameHeight);
          const rx = sprintSnapshot.runnerBox.x * sSx;
          const ry = sprintSnapshot.runnerBox.y * sSy;
          const rw = sprintSnapshot.runnerBox.width * sSx;
          const rh = sprintSnapshot.runnerBox.height * sSy;
          ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
          ctx.lineWidth = 2;
          ctx.strokeRect(rx, ry, rw, rh);
          if (sprintSnapshot.runnerCentroidX !== null) {
            const cx = sprintSnapshot.runnerCentroidX * sSx;
            const cy = ry + rh * 0.48;
            ctx.fillStyle = "#38bdf8";
            ctx.beginPath();
            ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      ctx.restore();
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(paint);
      }
    };

    paint();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => paint()) : null;
    ro?.observe(canvas);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [
    active,
    finishGatePct,
    jumpSnapshot,
    liftSnapshot,
    splitFractions,
    sprintSnapshot,
    startGatePct,
    stopLossPct,
    suite,
    targetHeightCm,
    visibleFlash,
  ]);

  if (!active) return null;

  return (
    <div className="lar-overlay" aria-live="polite">
      <canvas ref={canvasRef} className="lar-canvas" aria-hidden="true" />

      {/* HomeCourt Top-Corner Translucent Counter, Streak, Timer & Audio Bar */}
      <div className="lar-top-bar">
        <div className="lar-top-left">
          <div className="lar-pill lar-pill--counter">
            <span>{counterLabel}</span>
            <strong>{counterValue}</strong>
          </div>

          {streakCount >= 2 && (
            <div className="lar-pill lar-pill--streak">
              <Icon name="flame" size={13} />
              <strong>
                {streakCount}x {streakLabel}
              </strong>
            </div>
          )}
        </div>

        <div className="lar-top-right">
          <span className={`lar-status-pill is-${statusTone}`}>{statusLabel}</span>
          <span className="lar-pill lar-pill--clock tabular-nums">{formatClock(sessionElapsedSec)}</span>
          <button
            type="button"
            className={`lar-icon-btn ${audioEnabled ? "is-on" : ""}`}
            onClick={onToggleAudio}
            aria-label={audioEnabled ? "Mute live cues" : "Enable live cues"}
            aria-pressed={audioEnabled}
            title={audioEnabled ? "Audio cues ON" : "Audio cues OFF"}
          >
            <Icon name={audioEnabled ? "volume" : "volumeOff"} size={14} />
          </button>
          <button
            type="button"
            className={`lar-icon-btn ${voiceEnabled ? "is-on" : ""}`}
            onClick={onToggleVoice}
            aria-label={voiceEnabled ? "Disable voice readouts" : "Enable voice readouts"}
            aria-pressed={voiceEnabled}
            title={voiceEnabled ? "Voice readout ON" : "Voice readout OFF"}
          >
            <Icon name="target" size={14} />
          </button>
        </div>
      </div>

      {/* Live Sprint Running Clock or Metric Giant Centered Rep Flash */}
      {liveClockText ? (
        <div className="lar-flash-wrap">
          <div className="lar-flash-card is-info">
            <strong className="lar-flash-main tabular-nums">{liveClockText}</strong>
            <span className="lar-flash-sub">LIVE TIMING</span>
          </div>
        </div>
      ) : (
        visibleFlash && (
          <div className="lar-flash-wrap" key={visibleFlash.id}>
            <div className={`lar-flash-card is-${visibleFlash.tone}`}>
              <strong className="lar-flash-main tabular-nums">{visibleFlash.headline}</strong>
              <span className="lar-flash-sub">{visibleFlash.subline}</span>
            </div>
          </div>
        )
      )}
    </div>
  );
}
