// Zero-key offline-first client-side Computer Vision engine built purely on Canvas2D.
// Zero external npm dependencies; works under strict CSP and cold-start offline PWA conditions.
// Optional 1-shot Roboflow Serverless seeding (max 1 call/clip, 4 s timeout) degrades seamlessly to local CV.

import {
  analyzeBarbellTrajectory,
  analyzeSprintCrossings,
  classifyRsiBand,
  computeSayersPeakPowerCmj,
  computeSayersPeakPowerSj,
  FAST_SSC_MAX_GCT_MS,
  GRAVITY_MS2,
  interpolateGateCrossing,
  SPRINT_DRILL_SPECS,
  STANDARD_BUMPER_PLATE_MM,
  type LiftExerciseKey,
  type LiftVbtAnalysis,
  type RsiBandClassification,
  type RsiFormula,
  type SprintAnalysis,
  type SprintDrillKey,
} from "../data/metricPhysics";
import {
  detectFrameWithRoboflow,
  getRoboflowConfig,
  type RoboflowPrediction,
} from "./roboflowAdapter";
import {
  evaluateClipFramingSummary,
  evaluateLiveFrameFraming,
  type FramingAssessment,
} from "./framingGuide";

export type { FramingAssessment };

export interface CvBBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CvPoint {
  x: number;
  y: number;
}

/** Minimal context interface satisfied by CanvasRenderingContext2D and headless test mocks. */
export interface ReadableCanvasContext {
  getImageData(sx: number, sy: number, sw: number, sh: number): {
    data: Uint8ClampedArray;
    width: number;
    height: number;
  };
}

export interface PlateDetectionHint {
  center: CvPoint;
  diameterPx: number;
  /** EMA smoothing factor [0.1, 1.0] (higher = reacts faster, lower = smoother). */
  smoothingAlpha?: number;
}

export interface PlateFrameDetection {
  bbox: CvBBox;
  center: CvPoint;
  diameterPx: number;
  confidence: number;
  modelUsed: string;
}

export type JumpFramePhase = "ground" | "takeoff" | "airborne" | "landing";

export interface JumpFrameDetection {
  bbox: CvBBox;
  hipY: number;
  ankleY: number;
  toeY: number;
  motionEnergy: number;
  phase: JumpFramePhase;
  confidence: number;
  modelUsed: string;
  /** Compact grayscale frame buffer usable directly as `prevPixels` on the next call. */
  grayFrame: Uint8ClampedArray;
}

export interface SprintFrameDetection {
  bbox: CvBBox;
  centroidX: number;
  motionEnergy: number;
  crossedStart: boolean;
  crossedFinish: boolean;
  confidence: number;
  modelUsed: string;
  /** Compact grayscale frame buffer usable directly as `prevPixels` on the next call. */
  grayFrame: Uint8ClampedArray;
}

const PLATE_MODEL_ID = "canvas2d-plate-tracker-v1";
const JUMP_MODEL_ID = "canvas2d-jump-silhouette-v1";
const SPRINT_MODEL_ID = "canvas2d-sprint-gate-v1";

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function roundTo(v: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(v * f) / f;
}

function toCompactGrayscale(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  maxDim: number
): { gray: Uint8ClampedArray; w: number; h: number; scaleX: number; scaleY: number } {
  const stride = Math.max(1, Math.ceil(Math.max(srcW, srcH) / maxDim));
  const w = Math.max(1, Math.floor(srcW / stride));
  const h = Math.max(1, Math.floor(srcH / stride));
  const gray = new Uint8ClampedArray(w * h);

  for (let gy = 0; gy < h; gy++) {
    const sy = Math.min(srcH - 1, gy * stride);
    const rowOff = sy * srcW;
    const outOff = gy * w;
    for (let gx = 0; gx < w; gx++) {
      const sx = Math.min(srcW - 1, gx * stride);
      const idx = (rowOff + sx) * 4;
      const r = rgba[idx] ?? 0;
      const g = rgba[idx + 1] ?? 0;
      const b = rgba[idx + 2] ?? 0;
      gray[outOff + gx] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
  }

  return { gray, w, h, scaleX: srcW / w, scaleY: srcH / h };
}

function normalizePrevGray(
  prevPixels: Uint8ClampedArray | null,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number
): Uint8ClampedArray | null {
  if (!prevPixels) return null;
  if (prevPixels.length === targetW * targetH) return prevPixels;

  if (prevPixels.length === srcW * srcH * 4) {
    const stride = Math.max(1, Math.round(srcW / targetW));
    const gray = new Uint8ClampedArray(targetW * targetH);
    for (let gy = 0; gy < targetH; gy++) {
      const sy = Math.min(srcH - 1, gy * stride);
      const rowOff = sy * srcW;
      const outOff = gy * targetW;
      for (let gx = 0; gx < targetW; gx++) {
        const sx = Math.min(srcW - 1, gx * stride);
        const idx = (rowOff + sx) * 4;
        gray[outOff + gx] = Math.round(
          0.299 * (prevPixels[idx] ?? 0) +
            0.587 * (prevPixels[idx + 1] ?? 0) +
            0.114 * (prevPixels[idx + 2] ?? 0)
        );
      }
    }
    return gray;
  }

  return null;
}

// ============================================================================
// 1. FRAME-LEVEL CANVAS2D DETECTORS
// ============================================================================

const COS_16: number[] = [];
const SIN_16: number[] = [];
for (let k = 0; k < 16; k++) {
  const angle = (k / 16) * Math.PI * 2;
  COS_16.push(Math.cos(angle));
  SIN_16.push(Math.sin(angle));
}

/**
 * Detects a circular high-contrast bumper plate via radial edge alignment + ring luminance contrast,
 * applying EMA smoothing when `prevHint` is supplied. Pure Canvas2D, zero dependencies.
 */
export function detectBarbellPlateFrame(
  ctx: ReadableCanvasContext,
  w: number,
  h: number,
  prevHint?: PlateDetectionHint | null
): PlateFrameDetection {
  const safeW = Math.max(1, Math.floor(w));
  const safeH = Math.max(1, Math.floor(h));

  if (safeW < 8 || safeH < 8) {
    const fallbackDia = Math.max(4, Math.min(safeW, safeH) * 0.35);
    const cx = prevHint?.center.x ?? safeW / 2;
    const cy = prevHint?.center.y ?? safeH / 2;
    return {
      bbox: { x: cx - fallbackDia / 2, y: cy - fallbackDia / 2, width: fallbackDia, height: fallbackDia },
      center: { x: cx, y: cy },
      diameterPx: fallbackDia,
      confidence: 0,
      modelUsed: PLATE_MODEL_ID,
    };
  }

  const imageData = ctx.getImageData(0, 0, safeW, safeH);
  const { gray, w: gw, h: gh, scaleX, scaleY } = toCompactGrayscale(imageData.data, safeW, safeH, 128);
  const scale = (scaleX + scaleY) * 0.5;

  // Sobel gradients
  const gxArr = new Float32Array(gw * gh);
  const gyArr = new Float32Array(gw * gh);
  const magArr = new Float32Array(gw * gh);

  for (let y = 1; y < gh - 1; y++) {
    const r0 = (y - 1) * gw;
    const r1 = y * gw;
    const r2 = (y + 1) * gw;
    for (let x = 1; x < gw - 1; x++) {
      const p00 = gray[r0 + x - 1] ?? 0;
      const p01 = gray[r0 + x] ?? 0;
      const p02 = gray[r0 + x + 1] ?? 0;
      const p10 = gray[r1 + x - 1] ?? 0;
      const p12 = gray[r1 + x + 1] ?? 0;
      const p20 = gray[r2 + x - 1] ?? 0;
      const p21 = gray[r2 + x] ?? 0;
      const p22 = gray[r2 + x + 1] ?? 0;

      const gx = -p00 + p02 - 2 * p10 + 2 * p12 - p20 + p22;
      const gy = -p00 - 2 * p01 - p02 + p20 + 2 * p21 + p22;
      const idx = r1 + x;
      gxArr[idx] = gx;
      gyArr[idx] = gy;
      magArr[idx] = Math.hypot(gx, gy);
    }
  }

  const scoreCircle = (cx: number, cy: number, r: number): number => {
    let radialSum = 0;
    let ringLum = 0;
    let outerLum = 0;
    let validCount = 0;
    const rOuter = r * 1.24;
    const rInner = r * 0.78;

    for (let k = 0; k < 16; k++) {
      const cos = COS_16[k] ?? 0;
      const sin = SIN_16[k] ?? 0;
      const px = Math.round(cx + r * cos);
      const py = Math.round(cy + r * sin);
      if (px < 1 || px >= gw - 1 || py < 1 || py >= gh - 1) continue;

      const idx = py * gw + px;
      const mag = magArr[idx] ?? 0;
      const gx = gxArr[idx] ?? 0;
      const gy = gyArr[idx] ?? 0;
      const radialAlign = mag > 12 ? Math.abs(gx * cos + gy * sin) / mag : 0;
      radialSum += mag * (0.25 + 0.75 * radialAlign);

      const ix = clamp(Math.round(cx + rInner * cos), 0, gw - 1);
      const iy = clamp(Math.round(cy + rInner * sin), 0, gh - 1);
      const ox = clamp(Math.round(cx + rOuter * cos), 0, gw - 1);
      const oy = clamp(Math.round(cy + rOuter * sin), 0, gh - 1);
      ringLum += gray[iy * gw + ix] ?? 0;
      outerLum += gray[oy * gw + ox] ?? 0;
      validCount++;
    }

    if (validCount < 10) return -1;
    const edgeScore = radialSum / validCount / 255; // ~0..4
    const contrastScore = Math.abs(ringLum - outerLum) / validCount / 128; // ~0..2
    return edgeScore * 0.78 + contrastScore * 0.22;
  };

  const hasValidHint =
    prevHint !== null &&
    prevHint !== undefined &&
    Number.isFinite(prevHint.center.x) &&
    Number.isFinite(prevHint.center.y) &&
    Number.isFinite(prevHint.diameterPx) &&
    prevHint.diameterPx >= 8;

  const minDim = Math.min(gw, gh);
  let bestX = gw * 0.5;
  let bestY = gh * 0.5;
  let bestR = minDim * 0.14;
  let bestScore = -1;

  if (hasValidHint) {
    const hcx = clamp(prevHint!.center.x / scaleX, 2, gw - 3);
    const hcy = clamp(prevHint!.center.y / scaleY, 2, gh - 3);
    const hr = clamp((prevHint!.diameterPx * 0.5) / scale, 3, minDim * 0.45);
    const searchRad = Math.max(4, hr * 1.4);
    const step = Math.max(1, Math.round(hr / 6));
    const rCandidates = [0.85, 0.93, 1.0, 1.07, 1.15].map((f) => clamp(hr * f, 3, minDim * 0.46));

    for (const r of rCandidates) {
      const yMin = Math.max(Math.ceil(r * 0.6), Math.floor(hcy - searchRad));
      const yMax = Math.min(gh - 1 - Math.ceil(r * 0.6), Math.ceil(hcy + searchRad));
      const xMin = Math.max(Math.ceil(r * 0.6), Math.floor(hcx - searchRad));
      const xMax = Math.min(gw - 1 - Math.ceil(r * 0.6), Math.ceil(hcx + searchRad));

      for (let cy = yMin; cy <= yMax; cy += step) {
        for (let cx = xMin; cx <= xMax; cx += step) {
          const raw = scoreCircle(cx, cy, r);
          if (raw <= 0) continue;
          const dist = Math.hypot(cx - hcx, cy - hcy);
          const proxBonus = 1 - clamp(dist / (searchRad * 1.8), 0, 0.35);
          const score = raw * proxBonus;
          if (score > bestScore) {
            bestScore = score;
            bestX = cx;
            bestY = cy;
            bestR = r;
          }
        }
      }
    }
  } else {
    const rMin = Math.max(4, Math.floor(minDim * 0.08));
    const rMax = Math.max(rMin + 2, Math.floor(minDim * 0.28));
    const rSteps = 6;
    const step = Math.max(2, Math.floor(minDim / 28));

    for (let ri = 0; ri < rSteps; ri++) {
      const r = rMin + ((rMax - rMin) * ri) / Math.max(1, rSteps - 1);
      const yMin = Math.max(2, Math.floor(gh * 0.12));
      const yMax = Math.min(gh - 3, Math.ceil(gh * 0.88));
      const xMin = Math.max(2, Math.floor(gw * 0.12));
      const xMax = Math.min(gw - 3, Math.ceil(gw * 0.88));

      for (let cy = yMin; cy <= yMax; cy += step) {
        for (let cx = xMin; cx <= xMax; cx += step) {
          const score = scoreCircle(cx, cy, r);
          if (score > bestScore) {
            bestScore = score;
            bestX = cx;
            bestY = cy;
            bestR = r;
          }
        }
      }
    }
  }

  // Fine local refinement pass (±2 px at 1 px step)
  const coarseX = bestX;
  const coarseY = bestY;
  const coarseR = bestR;
  for (let dr = -1; dr <= 1; dr++) {
    const r = clamp(coarseR + dr, 3, minDim * 0.46);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const cx = clamp(coarseX + dx, 1, gw - 2);
        const cy = clamp(coarseY + dy, 1, gh - 2);
        const s = scoreCircle(cx, cy, r);
        if (s > bestScore) {
          bestScore = s;
          bestX = cx;
          bestY = cy;
          bestR = r;
        }
      }
    }
  }

  let detX = bestX * scaleX;
  let detY = bestY * scaleY;
  let detDia = bestR * 2 * scale;
  const confidence = roundTo(clamp(bestScore > 0 ? bestScore / 2.2 : 0, 0, 0.99), 2);

  // EMA temporal smoothing against previous hint
  if (hasValidHint && confidence >= 0.15) {
    const alpha = clamp(prevHint!.smoothingAlpha ?? 0.55, 0.1, 1.0);
    detX = prevHint!.center.x * (1 - alpha) + detX * alpha;
    detY = prevHint!.center.y * (1 - alpha) + detY * alpha;
    // Diameter changes very slowly in perpendicular camera view
    detDia = prevHint!.diameterPx * (1 - alpha * 0.35) + detDia * (alpha * 0.35);
  } else if (hasValidHint && confidence < 0.15) {
    // Low-confidence frame: hold previous track softly
    detX = prevHint!.center.x;
    detY = prevHint!.center.y;
    detDia = prevHint!.diameterPx;
  }

  const x = clamp(detX - detDia * 0.5, 0, safeW);
  const y = clamp(detY - detDia * 0.5, 0, safeH);

  return {
    bbox: {
      x: roundTo(x, 1),
      y: roundTo(y, 1),
      width: roundTo(Math.min(detDia, safeW - x), 1),
      height: roundTo(Math.min(detDia, safeH - y), 1),
    },
    center: { x: roundTo(detX, 1), y: roundTo(detY, 1) },
    diameterPx: roundTo(detDia, 1),
    confidence,
    modelUsed: PLATE_MODEL_ID,
  };
}

/**
 * Computes athlete silhouette bounding box, motion energy, and vertical hip/ankle/toe Y estimates
 * using frame-difference motion masking with static-luminance contrast fallback.
 */
export function detectAthleteJumpFrame(
  ctx: ReadableCanvasContext,
  w: number,
  h: number,
  prevPixels: Uint8ClampedArray | null,
  baselineY?: number | null
): JumpFrameDetection {
  const safeW = Math.max(1, Math.floor(w));
  const safeH = Math.max(1, Math.floor(h));
  const imageData = ctx.getImageData(0, 0, safeW, safeH);
  const { gray, w: gw, h: gh, scaleX, scaleY } = toCompactGrayscale(imageData.data, safeW, safeH, 128);
  const prevGray = normalizePrevGray(prevPixels, safeW, safeH, gw, gh);

  const effectiveBaseline =
    typeof baselineY === "number" && Number.isFinite(baselineY) && baselineY > 0
      ? baselineY
      : safeH * 0.9;

  let motionSum = 0;
  const diffThresh = 22;
  const rowHits = new Uint16Array(gh);
  const colHits = new Uint16Array(gw);
  let activeCount = 0;

  if (prevGray) {
    let lowerEnergy = 0;
    let upperEnergy = 0;
    const midRow = Math.floor(gh * 0.5);

    for (let y = 0; y < gh; y++) {
      const off = y * gw;
      for (let x = 0; x < gw; x++) {
        const d = Math.abs((gray[off + x] ?? 0) - (prevGray[off + x] ?? 0));
        motionSum += d;
        if (d >= diffThresh) {
          rowHits[y] = (rowHits[y] ?? 0) + 1;
          colHits[x] = (colHits[x] ?? 0) + 1;
          activeCount++;
          if (y >= midRow) lowerEnergy += d;
          else upperEnergy += d;
        }
      }
    }

    const motionEnergy = clamp(motionSum / (gw * gh * 255), 0, 1);
    const minRowHits = Math.max(2, Math.floor(gw * 0.02));
    const minColHits = Math.max(2, Math.floor(gh * 0.025));

    let minY = gh;
    let maxY = -1;
    let minX = gw;
    let maxX = -1;

    if (activeCount >= 12) {
      for (let y = 0; y < gh; y++) {
        if ((rowHits[y] ?? 0) >= minRowHits) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      for (let x = 0; x < gw; x++) {
        if ((colHits[x] ?? 0) >= minColHits) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }

    const hasMotionBox = maxX > minX && maxY > minY;
    const bbox: CvBBox = hasMotionBox
      ? {
          x: roundTo(minX * scaleX, 1),
          y: roundTo(minY * scaleY, 1),
          width: roundTo((maxX - minX + 1) * scaleX, 1),
          height: roundTo((maxY - minY + 1) * scaleY, 1),
        }
      : {
          x: roundTo(safeW * 0.34, 1),
          y: roundTo(safeH * 0.18, 1),
          width: roundTo(safeW * 0.32, 1),
          height: roundTo(Math.max(20, effectiveBaseline - safeH * 0.18), 1),
        };

    const hipY = roundTo(bbox.y + bbox.height * 0.5, 1);
    const ankleY = roundTo(bbox.y + bbox.height * 0.91, 1);
    const toeY = roundTo(bbox.y + bbox.height * 0.985, 1);

    const floorTol = Math.max(4, safeH * 0.025);
    let phase: JumpFramePhase = "ground";
    if (hasMotionBox && toeY < effectiveBaseline - floorTol) {
      phase = "airborne";
    } else if (motionEnergy >= 0.045) {
      phase = upperEnergy > lowerEnergy * 1.15 ? "takeoff" : "landing";
    }

    const confidence = hasMotionBox ? roundTo(clamp(0.45 + motionEnergy * 3.2, 0.45, 0.88), 2) : 0.25;

    return {
      bbox,
      hipY,
      ankleY,
      toeY,
      motionEnergy: roundTo(motionEnergy, 4),
      phase,
      confidence,
      modelUsed: JUMP_MODEL_ID,
      grayFrame: gray,
    };
  }

  // First frame without previous reference: center-weighted contrast fallback
  const bbox: CvBBox = {
    x: roundTo(safeW * 0.34, 1),
    y: roundTo(safeH * 0.18, 1),
    width: roundTo(safeW * 0.32, 1),
    height: roundTo(Math.max(20, effectiveBaseline - safeH * 0.18), 1),
  };

  return {
    bbox,
    hipY: roundTo(bbox.y + bbox.height * 0.5, 1),
    ankleY: roundTo(bbox.y + bbox.height * 0.91, 1),
    toeY: roundTo(bbox.y + bbox.height * 0.985, 1),
    motionEnergy: 0,
    phase: "ground",
    confidence: 0.2,
    modelUsed: JUMP_MODEL_ID,
    grayFrame: gray,
  };
}

/**
 * Tracks a horizontally moving sprint runner silhouette, reporting centroid X and virtual gate crossing booleans.
 */
export function detectSprintRunnerFrame(
  ctx: ReadableCanvasContext,
  w: number,
  h: number,
  prevPixels: Uint8ClampedArray | null,
  startGateX: number,
  finishGateX: number,
  prevCentroidX?: number | null
): SprintFrameDetection {
  const safeW = Math.max(1, Math.floor(w));
  const safeH = Math.max(1, Math.floor(h));
  const imageData = ctx.getImageData(0, 0, safeW, safeH);
  const { gray, w: gw, h: gh, scaleX, scaleY } = toCompactGrayscale(imageData.data, safeW, safeH, 128);
  const prevGray = normalizePrevGray(prevPixels, safeW, safeH, gw, gh);

  if (!prevGray) {
    const cx = safeW * 0.5;
    return {
      bbox: { x: roundTo(safeW * 0.42, 1), y: roundTo(safeH * 0.2, 1), width: roundTo(safeW * 0.16, 1), height: roundTo(safeH * 0.65, 1) },
      centroidX: roundTo(cx, 1),
      motionEnergy: 0,
      crossedStart: false,
      crossedFinish: false,
      confidence: 0.15,
      modelUsed: SPRINT_MODEL_ID,
      grayFrame: gray,
    };
  }

  let motionSum = 0;
  let weightedX = 0;
  let totalWeight = 0;
  let minX = gw;
  let maxX = -1;
  let minY = gh;
  let maxY = -1;
  const diffThresh = 20;
  const colHits = new Uint16Array(gw);
  const rowHits = new Uint16Array(gh);

  for (let y = 0; y < gh; y++) {
    const off = y * gw;
    for (let x = 0; x < gw; x++) {
      const d = Math.abs((gray[off + x] ?? 0) - (prevGray[off + x] ?? 0));
      motionSum += d;
      if (d >= diffThresh) {
        weightedX += x * d;
        totalWeight += d;
        colHits[x] = (colHits[x] ?? 0) + 1;
        rowHits[y] = (rowHits[y] ?? 0) + 1;
      }
    }
  }

  const motionEnergy = clamp(motionSum / (gw * gh * 255), 0, 1);
  const minColHits = Math.max(2, Math.floor(gh * 0.03));
  const minRowHits = Math.max(2, Math.floor(gw * 0.02));

  for (let x = 0; x < gw; x++) {
    if ((colHits[x] ?? 0) >= minColHits) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }
  for (let y = 0; y < gh; y++) {
    if ((rowHits[y] ?? 0) >= minRowHits) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const hasBox = maxX > minX && maxY > minY && totalWeight > 0;
  const centroidX = hasBox
    ? (weightedX / totalWeight) * scaleX
    : typeof prevCentroidX === "number" && Number.isFinite(prevCentroidX)
      ? prevCentroidX
      : safeW * 0.5;

  const bbox: CvBBox = hasBox
    ? {
        x: roundTo(minX * scaleX, 1),
        y: roundTo(minY * scaleY, 1),
        width: roundTo((maxX - minX + 1) * scaleX, 1),
        height: roundTo((maxY - minY + 1) * scaleY, 1),
      }
    : {
        x: roundTo(clamp(centroidX - safeW * 0.08, 0, safeW), 1),
        y: roundTo(safeH * 0.2, 1),
        width: roundTo(safeW * 0.16, 1),
        height: roundTo(safeH * 0.65, 1),
      };

  const hasPrev = typeof prevCentroidX === "number" && Number.isFinite(prevCentroidX);
  const crossedGate = (gateX: number): boolean => {
    if (!hasBox) return false;
    if (hasPrev) {
      return (
        (prevCentroidX! < gateX && centroidX >= gateX) ||
        (prevCentroidX! > gateX && centroidX <= gateX)
      );
    }
    return bbox.x <= gateX && bbox.x + bbox.width >= gateX && motionEnergy >= 0.015;
  };

  return {
    bbox,
    centroidX: roundTo(centroidX, 1),
    motionEnergy: roundTo(motionEnergy, 4),
    crossedStart: crossedGate(startGateX),
    crossedFinish: crossedGate(finishGateX),
    confidence: hasBox ? roundTo(clamp(0.4 + motionEnergy * 3.8, 0.4, 0.9), 2) : 0.2,
    modelUsed: SPRINT_MODEL_ID,
    grayFrame: gray,
  };
}

// ============================================================================
// 2. VIDEO SEEK / SAMPLING & OPTIONAL 1-SHOT ROBOFLOW SEED HELPERS
// ============================================================================

async function ensureVideoReady(video: HTMLVideoElement): Promise<{ width: number; height: number; durationSec: number }> {
  if (video.readyState < 1) {
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        video.removeEventListener("loadedmetadata", done);
        video.removeEventListener("error", done);
        resolve();
      };
      const timer = setTimeout(done, 4000);
      video.addEventListener("loadedmetadata", done, { once: true });
      video.addEventListener("error", done, { once: true });
    });
  }
  const width = Math.max(1, video.videoWidth || 640);
  const height = Math.max(1, video.videoHeight || 360);
  const rawDur = video.duration;
  const durationSec = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
  return { width, height, durationSec };
}

async function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  if (Math.abs(video.currentTime - timeSec) < 0.002 && video.readyState >= 2) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener("seeked", done);
      video.removeEventListener("error", done);
      resolve();
    };
    const timer = setTimeout(done, 1500);
    video.addEventListener("seeked", done, { once: true });
    video.addEventListener("error", done, { once: true });
    try {
      video.currentTime = timeSec;
    } catch {
      done();
    }
  });
}

function createWorkingCanvas(srcW: number, srcH: number, maxSide = 480): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  width: number;
  height: number;
} {
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const width = Math.max(64, Math.round(srcW * scale));
  const height = Math.max(64, Math.round(srcH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return { canvas, ctx, width, height };
}

function pickSeedPrediction(
  predictions: readonly RoboflowPrediction[],
  preferredTerms: readonly string[]
): RoboflowPrediction | null {
  if (predictions.length === 0) return null;
  const matching = predictions.filter((p) => {
    const c = p.class.toLowerCase();
    return preferredTerms.some((term) => c.includes(term));
  });
  const pool = matching.length > 0 ? matching : predictions;
  return [...pool].sort((a, b) => b.confidence - a.confidence)[0] ?? null;
}

async function tryOneShotRoboflowSeed(
  canvas: HTMLCanvasElement,
  enabledByCaller: boolean,
  preferredTerms: readonly string[]
): Promise<{
  seed: RoboflowPrediction | null;
  modelUsed: string | null;
  fallbackReason?: string;
}> {
  if (!enabledByCaller) return { seed: null, modelUsed: null };
  const cfg = getRoboflowConfig();
  if (!cfg.enabled) return { seed: null, modelUsed: null };

  const res = await detectFrameWithRoboflow(canvas, cfg);
  if (!res.ok) {
    return { seed: null, modelUsed: null, fallbackReason: res.fallbackReason };
  }

  const seed = pickSeedPrediction(res.predictions, preferredTerms);
  if (!seed) {
    return {
      seed: null,
      modelUsed: null,
      fallbackReason: `${res.modelUsed} returned no matching detections — falling back to local Canvas2D tracker.`,
    };
  }
  return { seed, modelUsed: `${res.modelUsed}+canvas2d` };
}

// ============================================================================
// 3. ASYNC VIDEO PIPELINES
// ============================================================================

export interface LiftOverlayFrame {
  timeSec: number;
  bbox: CvBBox;
  center: CvPoint;
  diameterPx: number;
  confidence: number;
}

export interface AnalyzeVideoLiftOptions {
  loadKg: number;
  plateDiameterMm?: number;
  exerciseKey?: LiftExerciseKey;
  fps?: number;
  sampleFps?: number;
  maxSamples?: number;
  initialPlateHint?: PlateDetectionHint | null;
  enableRoboflowSeed?: boolean;
  onProgress?: (pct: number) => void;
}

export interface VideoLiftVbtResult {
  analysis: LiftVbtAnalysis;
  frames: LiftOverlayFrame[];
  detectorModel: string;
  fallbackReason?: string;
  clipDurationSec: number;
  sampledFrames: number;
  width: number;
  height: number;
  framingReport: FramingAssessment;
}

/**
 * Offline-first video pipeline for barbell Lift VBT.
 * Optionally performs at most 1 Roboflow Serverless seed call on frame 0 to lock onto the 450 mm plate,
 * then tracks locally via Canvas2D and feeds `analyzeBarbellTrajectory`.
 */
export async function analyzeVideoForLiftVbt(
  video: HTMLVideoElement,
  opts: AnalyzeVideoLiftOptions
): Promise<VideoLiftVbtResult> {
  const exerciseKey = opts.exerciseKey ?? "back_squat";
  const plateDiameterMm = opts.plateDiameterMm ?? STANDARD_BUMPER_PLATE_MM;
  const { width: srcW, height: srcH, durationSec } = await ensureVideoReady(video);
  const { canvas, ctx, width, height } = createWorkingCanvas(srcW, srcH, 480);

  if (!ctx || durationSec <= 0) {
    const empty = analyzeBarbellTrajectory([], opts.loadKg, plateDiameterMm, exerciseKey, { fps: opts.fps });
    return {
      analysis: empty,
      frames: [],
      detectorModel: PLATE_MODEL_ID,
      fallbackReason: !ctx ? "Canvas2D context unavailable." : "Video duration could not be read.",
      clipDurationSec: durationSec,
      sampledFrames: 0,
      width,
      height,
      framingReport: evaluateClipFramingSummary([]),
    };
  }

  const targetSampleFps = Math.min(60, Math.max(10, opts.sampleFps ?? 30));
  const maxSamples = Math.min(480, Math.max(12, opts.maxSamples ?? 240));
  const stepSec = Math.max(1 / targetSampleFps, durationSec / maxSamples);

  let hint: PlateDetectionHint | null = opts.initialPlateHint ?? null;
  let prevFramingGray: Uint8ClampedArray | null = null;
  let detectorModel = PLATE_MODEL_ID;
  let fallbackReason: string | undefined;
  const frames: LiftOverlayFrame[] = [];
  const framingSamples: FramingAssessment[] = [];
  const samples: { t: number; x: number; y: number; plateDiameterPx: number; confidence: number }[] = [];

  const totalSteps = Math.max(1, Math.floor(durationSec / stepSec));
  for (let i = 0; i < totalSteps; i++) {
    const t = Math.min(durationSec, i * stepSec);
    await seekVideo(video, t);
    ctx.drawImage(video, 0, 0, width, height);

    // Max 1 optional Roboflow seed call on the opening frame
    if (i === 0 && !hint) {
      const seedRes = await tryOneShotRoboflowSeed(canvas, opts.enableRoboflowSeed !== false, [
        "plate",
        "bumper",
        "barbell",
        "weight",
      ]);
      if (seedRes.seed) {
        hint = {
          center: { x: seedRes.seed.x, y: seedRes.seed.y },
          diameterPx: Math.max(seedRes.seed.width, seedRes.seed.height),
        };
        detectorModel = seedRes.modelUsed ?? detectorModel;
      } else if (seedRes.fallbackReason) {
        fallbackReason = seedRes.fallbackReason;
      }
    }

    const det = detectBarbellPlateFrame(ctx, width, height, hint);
    const framingRes = evaluateLiveFrameFraming(ctx, width, height, {
      mode: "lift",
      prevGray: prevFramingGray,
      bboxHint: det.bbox,
    });
    prevFramingGray = framingRes.grayFrame;
    framingSamples.push(framingRes.assessment);
    hint = { center: det.center, diameterPx: det.diameterPx, smoothingAlpha: 0.55 };

    frames.push({
      timeSec: roundTo(t, 4),
      bbox: det.bbox,
      center: det.center,
      diameterPx: det.diameterPx,
      confidence: det.confidence,
    });
    samples.push({
      t,
      x: det.center.x,
      y: det.center.y,
      plateDiameterPx: det.diameterPx,
      confidence: det.confidence,
    });

    opts.onProgress?.(Math.min(100, Math.round(((i + 1) / totalSteps) * 100)));
  }

  const analysis = analyzeBarbellTrajectory(samples, opts.loadKg, plateDiameterMm, exerciseKey, {
    fps: opts.fps ?? Math.round(1 / stepSec),
  });
  if (fallbackReason) {
    analysis.warnings.unshift(fallbackReason);
  }

  return {
    analysis,
    frames,
    detectorModel,
    fallbackReason,
    clipDurationSec: roundTo(durationSec, 3),
    sampledFrames: frames.length,
    width,
    height,
    framingReport: evaluateClipFramingSummary(framingSamples),
  };
}

export interface SprintOverlayFrame {
  timeSec: number;
  bbox: CvBBox;
  centroidX: number;
  motionEnergy: number;
  crossedStart: boolean;
  crossedFinish: boolean;
  confidence: number;
}

export interface AnalyzeVideoSprintOptions {
  drill?: SprintDrillKey;
  /** Normalized horizontal gate positions in [0..1] of frame width. */
  startGateNorm?: number;
  finishGateNorm?: number;
  fps?: number;
  sampleFps?: number;
  maxSamples?: number;
  enableRoboflowSeed?: boolean;
  onProgress?: (pct: number) => void;
}

export interface VideoSprintResult {
  analysis: SprintAnalysis;
  frames: SprintOverlayFrame[];
  startGateX: number;
  finishGateX: number;
  crossingTimesSec: { distanceM: number; timeSec: number; gateX: number }[];
  detectorModel: string;
  fallbackReason?: string;
  clipDurationSec: number;
  sampledFrames: number;
  width: number;
  height: number;
  framingReport: FramingAssessment;
}

/**
 * Offline-first video pipeline for Sprint & Agility virtual dual-gate timing.
 * Uses optional 1-shot Roboflow `"person"` seed when enabled+online, then local Canvas2D + sub-frame interpolation.
 */
export async function analyzeVideoForSprint(
  video: HTMLVideoElement,
  opts: AnalyzeVideoSprintOptions = {}
): Promise<VideoSprintResult> {
  const drill = opts.drill ?? "30m";
  const spec = SPRINT_DRILL_SPECS[drill];
  const { width: srcW, height: srcH, durationSec } = await ensureVideoReady(video);
  const { canvas, ctx, width, height } = createWorkingCanvas(srcW, srcH, 480);

  const startGateX = roundTo(clamp(opts.startGateNorm ?? 0.15, 0.05, 0.45) * width, 1);
  const finishGateX = roundTo(clamp(opts.finishGateNorm ?? 0.85, 0.55, 0.95) * width, 1);

  if (!ctx || durationSec <= 0) {
    const empty = analyzeSprintCrossings({ drill, crossings: [], fps: opts.fps });
    return {
      analysis: empty,
      frames: [],
      startGateX,
      finishGateX,
      crossingTimesSec: [],
      detectorModel: SPRINT_MODEL_ID,
      fallbackReason: !ctx ? "Canvas2D context unavailable." : "Video duration could not be read.",
      clipDurationSec: durationSec,
      sampledFrames: 0,
      width,
      height,
      framingReport: evaluateClipFramingSummary([]),
    };
  }

  const targetSampleFps = Math.min(60, Math.max(15, opts.sampleFps ?? 30));
  const maxSamples = Math.min(540, Math.max(15, opts.maxSamples ?? 300));
  const stepSec = Math.max(1 / targetSampleFps, durationSec / maxSamples);

  let prevGray: Uint8ClampedArray | null = null;
  let prevFramingGray: Uint8ClampedArray | null = null;
  let prevCentroidX: number | null = null;
  let prevTimeSec = 0;
  let detectorModel = SPRINT_MODEL_ID;
  let fallbackReason: string | undefined;

  const frames: SprintOverlayFrame[] = [];
  const framingSamples: FramingAssessment[] = [];
  const totalSteps = Math.max(1, Math.floor(durationSec / stepSec));

  // Build virtual gate X positions mapped proportionally across [startGateX, finishGateX] for linear drills
  const gateDefs =
    spec.type === "linear"
      ? [
          { distanceM: 0, gateX: startGateX },
          ...spec.splitMarksM.map((d) => ({
            distanceM: d,
            gateX: startGateX + (d / spec.distanceM) * (finishGateX - startGateX),
          })),
        ]
      : [
          { distanceM: 0, gateX: startGateX },
          { distanceM: spec.distanceM, gateX: finishGateX },
        ];

  const crossedDistances = new Set<number>();
  const crossingTimesSec: { distanceM: number; timeSec: number; gateX: number }[] = [];

  for (let i = 0; i < totalSteps; i++) {
    const t = Math.min(durationSec, i * stepSec);
    await seekVideo(video, t);
    ctx.drawImage(video, 0, 0, width, height);

    if (i === 0) {
      const seedRes = await tryOneShotRoboflowSeed(canvas, opts.enableRoboflowSeed !== false, [
        "person",
        "athlete",
        "runner",
      ]);
      if (seedRes.seed) {
        prevCentroidX = seedRes.seed.x;
        detectorModel = seedRes.modelUsed ?? detectorModel;
      } else if (seedRes.fallbackReason) {
        fallbackReason = seedRes.fallbackReason;
      }
    }

    const det = detectSprintRunnerFrame(ctx, width, height, prevGray, startGateX, finishGateX, prevCentroidX);
    const framingRes = evaluateLiveFrameFraming(ctx, width, height, {
      mode: "sprint",
      prevGray: prevFramingGray,
      bboxHint: det.bbox,
    });
    prevFramingGray = framingRes.grayFrame;
    framingSamples.push(framingRes.assessment);

    if (prevCentroidX !== null && i > 0) {
      for (const gate of gateDefs) {
        if (crossedDistances.has(gate.distanceM)) continue;
        const crossT = interpolateGateCrossing(prevCentroidX, prevTimeSec, det.centroidX, t, gate.gateX);
        if (crossT !== null) {
          crossedDistances.add(gate.distanceM);
          crossingTimesSec.push({
            distanceM: gate.distanceM,
            timeSec: roundTo(crossT, 4),
            gateX: roundTo(gate.gateX, 1),
          });
        }
      }
    }

    frames.push({
      timeSec: roundTo(t, 4),
      bbox: det.bbox,
      centroidX: det.centroidX,
      motionEnergy: det.motionEnergy,
      crossedStart: det.crossedStart,
      crossedFinish: det.crossedFinish,
      confidence: det.confidence,
    });

    prevGray = det.grayFrame;
    prevCentroidX = det.centroidX;
    prevTimeSec = t;
    opts.onProgress?.(Math.min(100, Math.round(((i + 1) / totalSteps) * 100)));
  }

  const analysis = analyzeSprintCrossings({
    drill,
    crossings: crossingTimesSec.map((c) => ({ distanceM: c.distanceM, timeSec: c.timeSec })),
    fps: opts.fps ?? Math.round(1 / stepSec),
  });

  if (fallbackReason) {
    analysis.warnings.unshift(fallbackReason);
  }
  if (crossingTimesSec.length < 2) {
    analysis.warnings.push(
      "Fewer than two virtual gate crossings were detected automatically — adjust start/finish gate markers or confirm perpendicular lane framing."
    );
  }

  return {
    analysis,
    frames,
    startGateX,
    finishGateX,
    crossingTimesSec,
    detectorModel,
    fallbackReason,
    clipDurationSec: roundTo(durationSec, 3),
    sampledFrames: frames.length,
    width,
    height,
    framingReport: evaluateClipFramingSummary(framingSamples),
  };
}

export interface JumpOverlayFrame {
  timeSec: number;
  bbox: CvBBox;
  hipY: number;
  ankleY: number;
  toeY: number;
  motionEnergy: number;
  phase: JumpFramePhase;
  confidence: number;
}

export type JumpCvProtocol =
  | "cmj"
  | "squat_jump"
  | "single_leg_left"
  | "single_leg_right"
  | "drop_rsi"
  | "repeat_rsi_10_5";

export interface AnalyzeVideoJumpOptions {
  protocol?: JumpCvProtocol;
  bodyWeightKg?: number;
  rsiFormula?: RsiFormula;
  fps?: number;
  sampleFps?: number;
  maxSamples?: number;
  baselineYNorm?: number;
  enableRoboflowSeed?: boolean;
  onProgress?: (pct: number) => void;
}

export interface VideoJumpCvResult {
  protocol: JumpCvProtocol;
  rsiFormula: RsiFormula;
  contactStartSec: number | null;
  takeoffSec: number | null;
  landingSec: number | null;
  flightTimeSec: number | null;
  gctSec: number | null;
  gctMs: number | null;
  heightCm: number | null;
  heightMeters: number | null;
  rsi: number | null;
  fastSscValid: boolean | null;
  rsiBand: RsiBandClassification | null;
  peakPowerW: number | null;
  baselineY: number;
  frames: JumpOverlayFrame[];
  detectorModel: string;
  fallbackReason?: string;
  warnings: string[];
  clipDurationSec: number;
  sampledFrames: number;
  width: number;
  height: number;
  framingReport: FramingAssessment;
}

/**
 * Offline-first video pipeline for Vertical Jump / RSI / Single-Leg kinematics.
 * Optionally uses 1-shot Roboflow `"person"` seed, then local Canvas2D silhouette tracking + event detection.
 */
export async function analyzeVideoForJumpCv(
  video: HTMLVideoElement,
  opts: AnalyzeVideoJumpOptions = {}
): Promise<VideoJumpCvResult> {
  const protocol: JumpCvProtocol = opts.protocol ?? "cmj";
  const rsiFormula: RsiFormula = opts.rsiFormula ?? "jh_div_gct";
  const { width: srcW, height: srcH, durationSec } = await ensureVideoReady(video);
  const { canvas, ctx, width, height } = createWorkingCanvas(srcW, srcH, 480);
  const warnings: string[] = [];

  if (!ctx || durationSec <= 0) {
    return {
      protocol,
      rsiFormula,
      contactStartSec: null,
      takeoffSec: null,
      landingSec: null,
      flightTimeSec: null,
      gctSec: null,
      gctMs: null,
      heightCm: null,
      heightMeters: null,
      rsi: null,
      fastSscValid: null,
      rsiBand: null,
      peakPowerW: null,
      baselineY: Math.round(height * 0.9),
      frames: [],
      detectorModel: JUMP_MODEL_ID,
      fallbackReason: !ctx ? "Canvas2D context unavailable." : "Video duration could not be read.",
      warnings: [!ctx ? "Canvas2D context unavailable." : "Video duration could not be read."],
      clipDurationSec: durationSec,
      sampledFrames: 0,
      width,
      height,
      framingReport: evaluateClipFramingSummary([]),
    };
  }

  const targetSampleFps = Math.min(60, Math.max(15, opts.sampleFps ?? 30));
  const maxSamples = Math.min(480, Math.max(15, opts.maxSamples ?? 240));
  const stepSec = Math.max(1 / targetSampleFps, durationSec / maxSamples);
  const reportedFps = opts.fps ?? Math.round(1 / stepSec);

  if (reportedFps < 120) {
    const edgeMs = roundTo(1000 / Math.max(1, reportedFps), 1);
    warnings.push(
      `Analyzed at ${reportedFps} fps (±${edgeMs} ms/edge quantization). Use >=120 fps clips for Drop Jump RSI and sprint/ground-contact precision.`
    );
  }

  let prevGray: Uint8ClampedArray | null = null;
  let prevFramingGray: Uint8ClampedArray | null = null;
  let detectorModel = JUMP_MODEL_ID;
  let fallbackReason: string | undefined;
  let seededBaselineY: number | null =
    typeof opts.baselineYNorm === "number" && Number.isFinite(opts.baselineYNorm)
      ? clamp(opts.baselineYNorm, 0.4, 0.99) * height
      : null;

  const frames: JumpOverlayFrame[] = [];
  const framingSamples: FramingAssessment[] = [];
  const totalSteps = Math.max(1, Math.floor(durationSec / stepSec));

  for (let i = 0; i < totalSteps; i++) {
    const t = Math.min(durationSec, i * stepSec);
    await seekVideo(video, t);
    ctx.drawImage(video, 0, 0, width, height);

    if (i === 0) {
      const seedRes = await tryOneShotRoboflowSeed(canvas, opts.enableRoboflowSeed !== false, [
        "person",
        "athlete",
        "jumper",
      ]);
      if (seedRes.seed) {
        if (seededBaselineY === null) {
          seededBaselineY = clamp(seedRes.seed.y + seedRes.seed.height * 0.5, height * 0.4, height * 0.98);
        }
        detectorModel = seedRes.modelUsed ?? detectorModel;
      } else if (seedRes.fallbackReason) {
        fallbackReason = seedRes.fallbackReason;
        warnings.unshift(fallbackReason);
      }
    }

    const det = detectAthleteJumpFrame(ctx, width, height, prevGray, seededBaselineY);
    const framingRes = evaluateLiveFrameFraming(ctx, width, height, {
      mode: "jump",
      prevGray: prevFramingGray,
      bboxHint: det.bbox,
    });
    prevFramingGray = framingRes.grayFrame;
    framingSamples.push(framingRes.assessment);
    frames.push({
      timeSec: roundTo(t, 4),
      bbox: det.bbox,
      hipY: det.hipY,
      ankleY: det.ankleY,
      toeY: det.toeY,
      motionEnergy: det.motionEnergy,
      phase: det.phase,
      confidence: det.confidence,
    });
    prevGray = det.grayFrame;
    opts.onProgress?.(Math.min(100, Math.round(((i + 1) / totalSteps) * 100)));
  }

  // Refine floor baseline Y using 85th percentile of active toeY estimates when not explicitly supplied
  const toeYs = frames.map((f) => f.toeY).sort((a, b) => a - b);
  const p85ToeY = toeYs[Math.min(toeYs.length - 1, Math.floor(toeYs.length * 0.85))] ?? height * 0.9;
  const baselineY = roundTo(seededBaselineY ?? p85ToeY, 1);
  const airThreshPx = Math.max(5, height * 0.03);

  // Locate longest airborne window where toeY lifts above baseline
  let bestStart = -1;
  let bestEnd = -1;
  let curStart = -1;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (!f) continue;
    const isAir = f.toeY < baselineY - airThreshPx && f.confidence >= 0.35;
    f.phase = isAir ? "airborne" : "ground";
    if (isAir) {
      if (curStart === -1) curStart = i;
    } else if (curStart !== -1) {
      if (i - 1 - curStart > bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = i - 1;
      }
      curStart = -1;
    }
  }
  if (curStart !== -1 && frames.length - 1 - curStart > bestEnd - bestStart) {
    bestStart = curStart;
    bestEnd = frames.length - 1;
  }

  let takeoffSec: number | null = null;
  let landingSec: number | null = null;
  let contactStartSec: number | null = null;

  if (bestStart > 0 && bestEnd > bestStart && bestEnd < frames.length) {
    takeoffSec = frames[bestStart]?.timeSec ?? null;
    landingSec = frames[bestEnd]?.timeSec ?? null;
    const takeFrame = frames[Math.max(0, bestStart - 1)];
    if (takeFrame) takeFrame.phase = "takeoff";
    const landFrame = frames[Math.min(frames.length - 1, bestEnd + 1)];
    if (landFrame) landFrame.phase = "landing";
  } else if (frames.length >= 6) {
    // Fallback to motion-energy valley / peak burst heuristic
    const startIdx = Math.max(1, Math.floor(frames.length * 0.15));
    const endIdx = Math.min(frames.length - 2, Math.ceil(frames.length * 0.85));
    let valleyIdx = startIdx;
    let minEnergy = Number.POSITIVE_INFINITY;
    for (let i = startIdx; i <= endIdx; i++) {
      const e =
        ((frames[i - 1]?.motionEnergy ?? 0) +
          (frames[i]?.motionEnergy ?? 0) +
          (frames[i + 1]?.motionEnergy ?? 0)) /
        3;
      if (e < minEnergy) {
        minEnergy = e;
        valleyIdx = i;
      }
    }
    let tkIdx = 0;
    let tkMax = -1;
    for (let i = 0; i < valleyIdx; i++) {
      const e = frames[i]?.motionEnergy ?? 0;
      if (e > tkMax) {
        tkMax = e;
        tkIdx = i;
      }
    }
    let ldIdx = frames.length - 1;
    let ldMax = -1;
    for (let i = valleyIdx + 1; i < frames.length; i++) {
      const e = frames[i]?.motionEnergy ?? 0;
      if (e > ldMax) {
        ldMax = e;
        ldIdx = i;
      }
    }
    if (ldIdx > tkIdx) {
      takeoffSec = frames[tkIdx]?.timeSec ?? null;
      landingSec = frames[ldIdx]?.timeSec ?? null;
      warnings.push(
        "Flight window was estimated from motion-energy bursts — verify Takeoff and Landing markers manually."
      );
    }
  }

  // Initial drop contact for Drop Jump RSI / Repeat 10/5
  if ((protocol === "drop_rsi" || protocol === "repeat_rsi_10_5") && takeoffSec !== null) {
    let bestDropIdx = -1;
    let bestDropEnergy = -1;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (!f) continue;
      const dt = takeoffSec - f.timeSec;
      if (dt >= 0.12 && dt <= 0.6 && f.motionEnergy > bestDropEnergy) {
        bestDropEnergy = f.motionEnergy;
        bestDropIdx = i;
      }
    }
    contactStartSec = bestDropIdx >= 0 ? (frames[bestDropIdx]?.timeSec ?? null) : null;
  }

  const flightTimeSec =
    takeoffSec !== null && landingSec !== null && landingSec > takeoffSec
      ? roundTo(landingSec - takeoffSec, 4)
      : null;

  const heightMeters =
    flightTimeSec !== null && flightTimeSec >= 0.04
      ? roundTo(0.125 * GRAVITY_MS2 * flightTimeSec * flightTimeSec, 4)
      : null;
  const heightCm = heightMeters !== null ? roundTo(heightMeters * 100, 1) : null;

  const gctSec =
    contactStartSec !== null && takeoffSec !== null && takeoffSec > contactStartSec
      ? roundTo(takeoffSec - contactStartSec, 4)
      : null;
  const gctMs = gctSec !== null ? roundTo(gctSec * 1000, 1) : null;
  const fastSscValid = gctMs !== null ? gctMs <= FAST_SSC_MAX_GCT_MS : null;

  let rsi: number | null = null;
  if (gctSec !== null && gctSec > 0.04 && flightTimeSec !== null && heightMeters !== null) {
    rsi =
      rsiFormula === "ft_div_gct"
        ? roundTo(flightTimeSec / gctSec, 2)
        : roundTo(heightMeters / gctSec, 2);
  }
  const rsiBand = rsi !== null ? classifyRsiBand(rsi, gctMs, rsiFormula) : null;

  let peakPowerW: number | null = null;
  if (heightCm !== null && typeof opts.bodyWeightKg === "number" && opts.bodyWeightKg >= 15) {
    peakPowerW =
      protocol === "squat_jump"
        ? computeSayersPeakPowerSj(heightCm, opts.bodyWeightKg)
        : computeSayersPeakPowerCmj(heightCm, opts.bodyWeightKg);
  }

  return {
    protocol,
    rsiFormula,
    contactStartSec,
    takeoffSec,
    landingSec,
    flightTimeSec,
    gctSec,
    gctMs,
    heightCm,
    heightMeters,
    rsi,
    fastSscValid,
    rsiBand,
    peakPowerW,
    baselineY,
    frames,
    detectorModel,
    fallbackReason,
    warnings,
    clipDurationSec: roundTo(durationSec, 3),
    sampledFrames: frames.length,
    width,
    height,
    framingReport: evaluateClipFramingSummary(framingSamples),
  };
}
