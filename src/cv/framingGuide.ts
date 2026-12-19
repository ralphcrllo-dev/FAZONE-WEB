// HomeCourt-inspired offline-first Camera Framing & Angle Detection engine.
// Zero external npm dependencies, zero audio assets, zero API keys.

import type { CvBBox, ReadableCanvasContext } from "./visionEngine";

export type FramingMode = "jump" | "lift" | "sprint";

export type FramingStatus =
  | "ready"
  | "too_close"
  | "too_far"
  | "adjust_angle"
  | "feet_clipped"
  | "no_headroom"
  | "unstable"
  | "low_light"
  | "no_subject";

export type FramingPreviewPreset = "good" | "too_close" | "bad_angle" | "too_far";

export type DeviceTiltReading = {
  betaDeg: number | null;
  gammaDeg: number | null;
};

export type FramingCheckItem = {
  id: "distance" | "angle" | "margins" | "lighting" | "stability";
  label: string;
  ok: boolean;
  detail: string;
};

export type FramingAssessment = {
  status: FramingStatus;
  ready: boolean;
  score: number;
  headline: string;
  directive: string;
  subjectHeightRatio: number;
  subjectWidthRatio: number;
  topMarginRatio: number;
  bottomMarginRatio: number;
  estimatedTiltDeg: number;
  meanLuma: number;
  borderShake: number;
  checks: FramingCheckItem[];
  subjectBBox: CvBBox | null;
};

export interface EvaluateLiveFrameFramingOptions {
  mode: FramingMode;
  prevGray?: Uint8ClampedArray | null;
  bboxHint?: CvBBox | null;
  deviceTilt?: DeviceTiltReading;
}

const COMPACT_MAX_DIM = 160;
const LOW_LIGHT_LUMA_MIN = 42;
const UNSTABLE_SHAKE_MAX = 14;
const UPRIGHT_BETA_MIN = 70;
const UPRIGHT_BETA_MAX = 110;

const CHECK_LABELS: Record<FramingCheckItem["id"], string> = {
  distance: "Distance",
  angle: "Angle",
  margins: "Margins",
  lighting: "Lighting",
  stability: "Stability",
};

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

function computeMeanLuma(gray: Uint8ClampedArray): number {
  if (gray.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < gray.length; i++) {
    sum += gray[i] ?? 0;
  }
  return sum / gray.length;
}

function computeBorderShake(
  gray: Uint8ClampedArray,
  prevGray: Uint8ClampedArray | null | undefined,
  gw: number,
  gh: number
): number {
  if (!prevGray || prevGray.length !== gray.length || gw < 4 || gh < 4) return 0;

  const borderX = Math.max(1, Math.floor(gw * 0.1));
  const borderY = Math.max(1, Math.floor(gh * 0.1));
  let sum = 0;
  let count = 0;

  for (let y = 0; y < gh; y++) {
    const isRowBorder = y < borderY || y >= gh - borderY;
    const off = y * gw;
    for (let x = 0; x < gw; x++) {
      if (!isRowBorder && x >= borderX && x < gw - borderX) continue;
      sum += Math.abs((gray[off + x] ?? 0) - (prevGray[off + x] ?? 0));
      count++;
    }
  }

  return count > 0 ? sum / count : 0;
}

function computeBorderMedianLuma(gray: Uint8ClampedArray, gw: number, gh: number): number {
  const hist = new Uint32Array(256);
  const borderX = Math.max(1, Math.floor(gw * 0.1));
  const borderY = Math.max(1, Math.floor(gh * 0.1));
  let count = 0;

  for (let y = 0; y < gh; y++) {
    const isRowBorder = y < borderY || y >= gh - borderY;
    const off = y * gw;
    for (let x = 0; x < gw; x++) {
      if (!isRowBorder && x >= borderX && x < gw - borderX) continue;
      const val = gray[off + x] ?? 0;
      hist[val] = (hist[val] ?? 0) + 1;
      count++;
    }
  }

  if (count === 0) return computeMeanLuma(gray);
  const mid = count / 2;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v] ?? 0;
    if (acc >= mid) return v;
  }
  return 128;
}

function normalizeBBoxHint(hint: CvBBox | null | undefined, safeW: number, safeH: number): CvBBox | null {
  if (!hint) return null;
  if (
    !Number.isFinite(hint.x) ||
    !Number.isFinite(hint.y) ||
    !Number.isFinite(hint.width) ||
    !Number.isFinite(hint.height)
  ) {
    return null;
  }
  if (hint.width <= 0 || hint.height <= 0) return null;

  const x0 = clamp(hint.x, 0, safeW);
  const y0 = clamp(hint.y, 0, safeH);
  const x1 = clamp(hint.x + hint.width, 0, safeW);
  const y1 = clamp(hint.y + hint.height, 0, safeH);
  const width = x1 - x0;
  const height = y1 - y0;

  if (width < safeW * 0.025 || height < safeH * 0.025) return null;

  return {
    x: roundTo(x0, 1),
    y: roundTo(y0, 1),
    width: roundTo(width, 1),
    height: roundTo(height, 1),
  };
}

function detectFallbackSubjectBBox(
  gray: Uint8ClampedArray,
  gw: number,
  gh: number,
  scaleX: number,
  scaleY: number,
  safeW: number,
  safeH: number,
  prevGray: Uint8ClampedArray | null | undefined,
  borderShake: number
): CvBBox | null {
  if (gw < 6 || gh < 6) return null;

  const bgMedian = computeBorderMedianLuma(gray, gw, gh);
  const useMotion = Boolean(prevGray && prevGray.length === gray.length && borderShake < 10);
  const rowHits = new Uint16Array(gh);
  const colHits = new Uint16Array(gw);
  let activeCount = 0;

  for (let y = 1; y < gh - 1; y++) {
    const r0 = (y - 1) * gw;
    const r1 = y * gw;
    const r2 = (y + 1) * gw;
    for (let x = 1; x < gw - 1; x++) {
      const idx = r1 + x;
      const lum = gray[idx] ?? 0;
      const contrastDiff = Math.abs(lum - bgMedian);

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
      const edgeMag = Math.abs(gx) + Math.abs(gy);

      const motionDiff = useMotion ? Math.abs(lum - (prevGray?.[idx] ?? lum)) : 0;

      if (contrastDiff >= 28 || edgeMag >= 90 || motionDiff >= 22) {
        rowHits[y] = (rowHits[y] ?? 0) + 1;
        colHits[x] = (colHits[x] ?? 0) + 1;
        activeCount++;
      }
    }
  }

  const minActive = Math.max(8, Math.floor(gw * gh * 0.0025));
  if (activeCount < minActive) return null;

  const minRowHits = Math.max(2, Math.floor(gw * 0.012));
  const minColHits = Math.max(2, Math.floor(gh * 0.012));

  let minY = gh;
  let maxY = -1;
  let minX = gw;
  let maxX = -1;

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

  if (maxX <= minX || maxY <= minY) return null;

  const x = clamp(minX * scaleX, 0, safeW);
  const y = clamp(minY * scaleY, 0, safeH);
  const width = clamp((maxX - minX + 1) * scaleX, 0, safeW - x);
  const height = clamp((maxY - minY + 1) * scaleY, 0, safeH - y);

  if (width < safeW * 0.025 || height < safeH * 0.025) return null;

  return {
    x: roundTo(x, 1),
    y: roundTo(y, 1),
    width: roundTo(width, 1),
    height: roundTo(height, 1),
  };
}

function separableBoxBlur(
  src: ArrayLike<number>,
  w: number,
  h: number,
  radius: number
): Float32Array {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const off = y * w;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      for (let xx = x0; xx <= x1; xx++) {
        sum += src[off + xx] ?? 0;
        count++;
      }
      tmp[off + x] = count > 0 ? sum / count : 0;
    }
  }

  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let yy = y0; yy <= y1; yy++) {
        sum += tmp[yy * w + x] ?? 0;
        count++;
      }
      dst[y * w + x] = count > 0 ? sum / count : 0;
    }
  }

  return dst;
}

/**
 * Estimates camera roll tilt in degrees [-20, +20] from Sobel gradient orientations of near-horizontal
 * (-20..+20 deg) and near-vertical (70..110 deg) structural edges. Returns 0 for flat or noisy frames.
 */
export function estimateHorizonTiltDeg(gray: Uint8ClampedArray, w: number, h: number): number {
  const safeW = Math.floor(w);
  const safeH = Math.floor(h);
  if (safeW < 8 || safeH < 8 || gray.length < safeW * safeH) return 0;

  // Light 2-pass separable box blur removes discrete stair-step quantization on crisp edges and tames sensor noise
  const smoothedGray = separableBoxBlur(separableBoxBlur(gray, safeW, safeH, 2), safeW, safeH, 2);

  // 41 integer bins representing deviation [-20..+20] from horizontal (0 deg) or vertical (90 deg)
  const binEnergy = new Float64Array(41);
  const binCounts = new Uint32Array(41);
  let totalEdges = 0;
  let totalEnergy = 0;
  let structuralEdges = 0;

  for (let y = 2; y < safeH - 2; y++) {
    const r0 = (y - 1) * safeW;
    const r1 = y * safeW;
    const r2 = (y + 1) * safeW;
    for (let x = 2; x < safeW - 2; x++) {
      const p00 = smoothedGray[r0 + x - 1] ?? 0;
      const p01 = smoothedGray[r0 + x] ?? 0;
      const p02 = smoothedGray[r0 + x + 1] ?? 0;
      const p10 = smoothedGray[r1 + x - 1] ?? 0;
      const p12 = smoothedGray[r1 + x + 1] ?? 0;
      const p20 = smoothedGray[r2 + x - 1] ?? 0;
      const p21 = smoothedGray[r2 + x] ?? 0;
      const p22 = smoothedGray[r2 + x + 1] ?? 0;

      const gx = -p00 + p02 - 2 * p10 + 2 * p12 - p20 + p22;
      const gy = -p00 - 2 * p01 - p02 + p20 + 2 * p21 + p22;
      const mag = Math.hypot(gx, gy);
      if (mag < 25) continue;

      totalEdges++;
      totalEnergy += mag;

      // Edge tangent orientation in [0, 180) degrees (0 = horizontal, 90 = vertical)
      let deg = (Math.atan2(-gx, gy) * 180) / Math.PI;
      if (deg < 0) deg += 180;

      let dev: number | null = null;
      if (deg <= 20) {
        dev = deg;
      } else if (deg >= 160) {
        dev = deg - 180;
      } else if (deg >= 70 && deg <= 110) {
        dev = deg - 90;
      }

      if (dev !== null) {
        const bin = clamp(Math.round(dev) + 20, 0, 40);
        binEnergy[bin] = (binEnergy[bin] ?? 0) + mag;
        binCounts[bin] = (binCounts[bin] ?? 0) + 1;
        structuralEdges++;
      }
    }
  }

  const minEdges = Math.max(24, Math.floor(safeW * safeH * 0.008));
  if (totalEdges < minEdges || structuralEdges < Math.floor(minEdges * 0.6) || totalEnergy <= 0) {
    return 0;
  }

  // Light 3-tap smoothing so angles split across adjacent integer degrees combine cleanly
  const smoothed = new Float64Array(41);
  let peakIdx = 20;
  let peakVal = -1;
  for (let i = 0; i < 41; i++) {
    const left = i > 0 ? (binEnergy[i - 1] ?? 0) : 0;
    const mid = binEnergy[i] ?? 0;
    const right = i < 40 ? (binEnergy[i + 1] ?? 0) : 0;
    const s = 0.25 * left + 0.5 * mid + 0.25 * right;
    smoothed[i] = s;
    if (s > peakVal) {
      peakVal = s;
      peakIdx = i;
    }
  }

  let localEnergy = 0;
  let localCount = 0;
  let weightedDevSum = 0;
  for (let i = Math.max(0, peakIdx - 2); i <= Math.min(40, peakIdx + 2); i++) {
    const e = binEnergy[i] ?? 0;
    localEnergy += e;
    localCount += binCounts[i] ?? 0;
    weightedDevSum += (i - 20) * e;
  }

  const minLocalCount = Math.max(12, Math.floor(minEdges * 0.4));
  if (localEnergy <= 0 || localCount < minLocalCount || localEnergy / totalEnergy < 0.28) {
    return 0;
  }

  const tilt = clamp(weightedDevSum / localEnergy, -20, 20);
  if (Math.abs(tilt) < 0.4) return 0;
  return roundTo(tilt, 1);
}

interface RawFramingMetrics {
  subjectBBox: CvBBox | null;
  subjectHeightRatio: number;
  subjectWidthRatio: number;
  topMarginRatio: number;
  bottomMarginRatio: number;
  estimatedTiltDeg: number;
  betaDeg: number | null;
  meanLuma: number;
  borderShake: number;
}

function getModeTiltLimit(mode: FramingMode): number {
  return mode === "jump" ? 7 : 6;
}

function evaluateMetrics(mode: FramingMode, m: RawFramingMetrics): FramingAssessment {
  const heightRatio = roundTo(clamp(m.subjectHeightRatio, 0, 1), 3);
  const widthRatio = roundTo(clamp(m.subjectWidthRatio, 0, 1), 3);
  const topMargin = roundTo(clamp(m.topMarginRatio, 0, 1), 3);
  const bottomMargin = roundTo(clamp(m.bottomMarginRatio, 0, 1), 3);
  const meanLuma = roundTo(clamp(m.meanLuma, 0, 255), 1);
  const borderShake = roundTo(Math.max(0, m.borderShake), 1);
  const estimatedTiltDeg = roundTo(m.estimatedTiltDeg, 1);
  const betaDeg = m.betaDeg !== null && Number.isFinite(m.betaDeg) ? roundTo(m.betaDeg, 1) : null;
  const tiltLimit = getModeTiltLimit(mode);
  const pitchOutOfRange =
    betaDeg !== null && (betaDeg < UPRIGHT_BETA_MIN || betaDeg > UPRIGHT_BETA_MAX);

  const hasSubject = m.subjectBBox !== null;
  const lightingOk = meanLuma >= LOW_LIGHT_LUMA_MIN;
  const stabilityOk = borderShake <= UNSTABLE_SHAKE_MAX;
  const angleOk = Math.abs(estimatedTiltDeg) <= tiltLimit && !pitchOutOfRange;

  let distanceOk = false;
  let marginsOk = false;
  let distanceDetail = "No subject detected yet.";
  let marginsDetail = "No subject detected yet.";

  if (mode === "jump") {
    const tooClose = heightRatio > 0.72 || (topMargin < 0.08 && bottomMargin < 0.05);
    const tooFar = heightRatio < 0.28;
    const feetClipped = bottomMargin < 0.05;
    const noHeadroom = topMargin < 0.14;

    distanceOk = hasSubject && !tooClose && !tooFar;
    marginsOk = hasSubject && !feetClipped && !noHeadroom;

    if (hasSubject) {
      distanceDetail = tooClose
        ? `Subject fills ${Math.round(heightRatio * 100)}% height (step back).`
        : tooFar
          ? `Subject fills ${Math.round(heightRatio * 100)}% height (move closer).`
          : `Subject fills ${Math.round(heightRatio * 100)}% height (ideal range).`;
      marginsDetail = feetClipped
        ? `Bottom margin ${Math.round(bottomMargin * 100)}% (feet near edge).`
        : noHeadroom
          ? `Top margin ${Math.round(topMargin * 100)}% (need >=14% headroom).`
          : `Top ${Math.round(topMargin * 100)}% / bottom ${Math.round(bottomMargin * 100)}% clear.`;
    }
  } else if (mode === "lift") {
    const tooClose = widthRatio > 0.34 || topMargin < 0.08 || bottomMargin < 0.06;
    const tooFar = widthRatio < 0.07;

    distanceOk = hasSubject && widthRatio >= 0.07 && widthRatio <= 0.34;
    marginsOk = hasSubject && topMargin >= 0.08 && bottomMargin >= 0.06;

    if (hasSubject) {
      distanceDetail = widthRatio > 0.34
        ? `Plate fills ${Math.round(widthRatio * 100)}% width (step back).`
        : tooFar
          ? `Plate fills ${Math.round(widthRatio * 100)}% width (move closer).`
          : tooClose
            ? "Plate near top or bottom frame edge."
            : `Plate fills ${Math.round(widthRatio * 100)}% width (ideal range).`;
      marginsDetail = marginsOk
        ? `Top ${Math.round(topMargin * 100)}% / bottom ${Math.round(bottomMargin * 100)}% bar path clear.`
        : `Margin low (top ${Math.round(topMargin * 100)}%, bottom ${Math.round(bottomMargin * 100)}%).`;
    }
  } else {
    const tooClose = heightRatio > 0.68;
    const tooFar = heightRatio < 0.16;

    distanceOk = hasSubject && !tooClose && !tooFar;
    marginsOk = hasSubject && topMargin >= 0.04 && bottomMargin >= 0.04;

    if (hasSubject) {
      distanceDetail = tooClose
        ? `Runner fills ${Math.round(heightRatio * 100)}% height (step back).`
        : tooFar
          ? `Runner fills ${Math.round(heightRatio * 100)}% height (move closer).`
          : `Runner fills ${Math.round(heightRatio * 100)}% height (ideal range).`;
      marginsDetail = marginsOk
        ? `Lane top ${Math.round(topMargin * 100)}% / bottom ${Math.round(bottomMargin * 100)}% clear.`
        : `Runner close to vertical frame edge.`;
    }
  }

  const angleDetail = pitchOutOfRange
    ? `Phone pitch ${Math.round(betaDeg ?? 0)} deg (hold upright 70-110 deg).`
    : Math.abs(estimatedTiltDeg) > tiltLimit
      ? `Tilt ${estimatedTiltDeg > 0 ? "+" : ""}${estimatedTiltDeg} deg (limit +/-${tiltLimit} deg).`
      : `Level (${estimatedTiltDeg > 0 ? "+" : ""}${estimatedTiltDeg} deg).`;

  const lightingDetail = lightingOk
    ? `Brightness OK (luma ${Math.round(meanLuma)}).`
    : `Dark scene (luma ${Math.round(meanLuma)}, need >=${LOW_LIGHT_LUMA_MIN}).`;

  const stabilityDetail = stabilityOk
    ? `Steady frame (shake ${borderShake}).`
    : `Camera motion detected (shake ${borderShake}, max ${UNSTABLE_SHAKE_MAX}).`;

  const checks: FramingCheckItem[] = [
    { id: "distance", label: CHECK_LABELS.distance, ok: distanceOk, detail: distanceDetail },
    { id: "angle", label: CHECK_LABELS.angle, ok: angleOk, detail: angleDetail },
    { id: "margins", label: CHECK_LABELS.margins, ok: marginsOk, detail: marginsDetail },
    { id: "lighting", label: CHECK_LABELS.lighting, ok: lightingOk, detail: lightingDetail },
    { id: "stability", label: CHECK_LABELS.stability, ok: stabilityOk, detail: stabilityDetail },
  ];

  // Priority-ordered status evaluation so critical capture errors surface first
  let status: FramingStatus = "ready";
  let headline = "Good frame & angle";
  let directive = "Ready to record.";

  if (!lightingOk) {
    status = "low_light";
    headline = "Too dark";
    directive =
      mode === "jump"
        ? "Move to brighter light or face a window for accurate foot tracking."
        : mode === "lift"
          ? "Move to brighter light so the 450mm plate rim stays sharp."
          : "Move to brighter light so sprint gate crossings stay crisp.";
  } else if (!stabilityOk) {
    status = "unstable";
    headline = "Camera shaking";
    directive = "Brace phone on a tripod or steady surface.";
  } else if (!hasSubject) {
    status = "no_subject";
    if (mode === "jump") {
      headline = "No athlete in frame";
      directive = "Step into the frame facing straight on with your full body visible.";
    } else if (mode === "lift") {
      headline = "No barbell plate in frame";
      directive = "Position camera side-on so the 450mm bumper plate is clearly visible.";
    } else {
      headline = "No runner in frame";
      directive = "Frame the sprint lane side-on so the runner crosses both virtual gates.";
    }
  } else if (mode === "jump") {
    if (heightRatio > 0.72 || (topMargin < 0.08 && bottomMargin < 0.05)) {
      status = "too_close";
      headline = "Too close - step back";
      directive = "Too close: step back 3-6 ft so your full body and jump headroom fit.";
    } else if (heightRatio < 0.28) {
      status = "too_far";
      headline = "Too far";
      directive = "Move closer so your feet and takeoff frame fill ~50% of the screen.";
    } else if (bottomMargin < 0.05) {
      status = "feet_clipped";
      headline = "Feet cut off";
      directive = "Tilt camera down slightly or step back so your feet stay visible.";
    } else if (topMargin < 0.14) {
      status = "no_headroom";
      headline = "Not enough jump headroom";
      directive = "Step back or tilt up slightly so your head clears the top at jump apex.";
    } else if (!angleOk) {
      status = "adjust_angle";
      headline = "Camera angled";
      directive = "Level phone upright at chest or waist height facing straight on.";
    }
  } else if (mode === "lift") {
    if (widthRatio > 0.34 || topMargin < 0.08 || bottomMargin < 0.06) {
      status = "too_close";
      headline = "Too close - step back";
      directive = "Too close: step back so the full bar path and 450mm plate stay inside the frame.";
    } else if (widthRatio < 0.07) {
      status = "too_far";
      headline = "Too far";
      directive = "Move closer so the 450mm bumper plate fills 12-28% of frame width.";
    } else if (!angleOk) {
      status = "adjust_angle";
      headline = "Camera angled";
      directive = "Keep camera side-on and level for accurate bar speed.";
    }
  } else {
    if (heightRatio > 0.68) {
      status = "too_close";
      headline = "Too close - step back";
      directive = "Too close: step back 10-15m perpendicular to the sprint lane.";
    } else if (heightRatio < 0.16) {
      status = "too_far";
      headline = "Too far";
      directive = "Move slightly closer so runner stays clearly visible across both gates.";
    } else if (!angleOk) {
      status = "adjust_angle";
      headline = "Camera angled";
      directive = "Level phone straight perpendicular to the sprint lane.";
    }
  }

  const ready = status === "ready";
  let score: number;
  if (ready) {
    const tiltPenalty = (Math.abs(estimatedTiltDeg) / Math.max(1, tiltLimit)) * 5;
    const shakePenalty = (borderShake / UNSTABLE_SHAKE_MAX) * 4;
    const lumaPenalty = meanLuma < 65 ? ((65 - meanLuma) / 23) * 2.5 : 0;
    const idealRatio = mode === "jump" ? 0.5 : mode === "lift" ? 0.2 : 0.42;
    const actualRatio = mode === "lift" ? widthRatio : heightRatio;
    const sizePenalty = clamp(Math.abs(actualRatio - idealRatio) * 12, 0, 3.5);
    score = Math.round(clamp(100 - tiltPenalty - shakePenalty - lumaPenalty - sizePenalty, 85, 100));
  } else {
    const passingCount = checks.filter((c) => c.ok).length;
    const baseByStatus: Record<Exclude<FramingStatus, "ready">, number> = {
      low_light: 24,
      unstable: 32,
      no_subject: 20,
      too_close: 42,
      too_far: 46,
      feet_clipped: 48,
      no_headroom: 54,
      adjust_angle: 56,
    };
    const base = baseByStatus[status as Exclude<FramingStatus, "ready">];
    score = Math.round(clamp(base + passingCount * 4, 0, 79));
  }

  return {
    status,
    ready,
    score,
    headline,
    directive,
    subjectHeightRatio: heightRatio,
    subjectWidthRatio: widthRatio,
    topMarginRatio: topMargin,
    bottomMarginRatio: bottomMargin,
    estimatedTiltDeg,
    meanLuma,
    borderShake,
    checks,
    subjectBBox: m.subjectBBox,
  };
}

/**
 * Evaluates a single live Canvas2D frame for distance, angle, headroom/foot margins, lighting, and stability.
 * Returns both the structured assessment and the compact grayscale buffer for reuse as `prevGray`.
 */
export function evaluateLiveFrameFraming(
  ctx: ReadableCanvasContext,
  w: number,
  h: number,
  opts: EvaluateLiveFrameFramingOptions
): { assessment: FramingAssessment; grayFrame: Uint8ClampedArray } {
  const safeW = Math.max(1, Math.floor(w));
  const safeH = Math.max(1, Math.floor(h));
  const imageData = ctx.getImageData(0, 0, safeW, safeH);
  const { gray, w: gw, h: gh, scaleX, scaleY } = toCompactGrayscale(
    imageData.data,
    safeW,
    safeH,
    COMPACT_MAX_DIM
  );

  const meanLuma = computeMeanLuma(gray);
  const borderShake = computeBorderShake(gray, opts.prevGray, gw, gh);

  const hintedBBox = normalizeBBoxHint(opts.bboxHint, safeW, safeH);
  const subjectBBox =
    hintedBBox ??
    detectFallbackSubjectBBox(gray, gw, gh, scaleX, scaleY, safeW, safeH, opts.prevGray, borderShake);

  const subjectHeightRatio = subjectBBox ? subjectBBox.height / safeH : 0;
  const subjectWidthRatio = subjectBBox ? subjectBBox.width / safeW : 0;
  const topMarginRatio = subjectBBox ? subjectBBox.y / safeH : 0;
  const bottomMarginRatio = subjectBBox
    ? (safeH - (subjectBBox.y + subjectBBox.height)) / safeH
    : 0;

  const deviceBeta =
    opts.deviceTilt && opts.deviceTilt.betaDeg !== null && Number.isFinite(opts.deviceTilt.betaDeg)
      ? opts.deviceTilt.betaDeg
      : null;
  const deviceGamma =
    opts.deviceTilt && opts.deviceTilt.gammaDeg !== null && Number.isFinite(opts.deviceTilt.gammaDeg)
      ? opts.deviceTilt.gammaDeg
      : null;

  const estimatedTiltDeg =
    deviceGamma !== null ? deviceGamma : estimateHorizonTiltDeg(gray, gw, gh);

  const assessment = evaluateMetrics(opts.mode, {
    subjectBBox,
    subjectHeightRatio,
    subjectWidthRatio,
    topMarginRatio,
    bottomMarginRatio,
    estimatedTiltDeg,
    betaDeg: deviceBeta,
    meanLuma,
    borderShake,
  });

  return { assessment, grayFrame: gray };
}

/**
 * Aggregates sampled clip framing assessments into a single summary report.
 * Surfaces the dominant non-ready issue when >=35% of frames fail a rule; guards empty input safely.
 */
export function evaluateClipFramingSummary(assessments: FramingAssessment[]): FramingAssessment {
  if (assessments.length === 0) {
    const emptyChecks: FramingCheckItem[] = [
      { id: "distance", label: CHECK_LABELS.distance, ok: false, detail: "No frames sampled." },
      { id: "angle", label: CHECK_LABELS.angle, ok: false, detail: "No frames sampled." },
      { id: "margins", label: CHECK_LABELS.margins, ok: false, detail: "No frames sampled." },
      { id: "lighting", label: CHECK_LABELS.lighting, ok: false, detail: "No frames sampled." },
      { id: "stability", label: CHECK_LABELS.stability, ok: false, detail: "No frames sampled." },
    ];
    return {
      status: "no_subject",
      ready: false,
      score: 0,
      headline: "No frames sampled",
      directive: "Record or upload a clip with a clear view to verify camera framing.",
      subjectHeightRatio: 0,
      subjectWidthRatio: 0,
      topMarginRatio: 0,
      bottomMarginRatio: 0,
      estimatedTiltDeg: 0,
      meanLuma: 0,
      borderShake: 0,
      checks: emptyChecks,
      subjectBBox: null,
    };
  }

  const total = assessments.length;
  let scoreSum = 0;
  let lumaSum = 0;
  let shakeSum = 0;
  let tiltSum = 0;
  let heightSum = 0;
  let widthSum = 0;
  let topSum = 0;
  let bottomSum = 0;
  let validCount = 0;

  const statusCounts = new Map<Exclude<FramingStatus, "ready">, number>();
  const checkPassCounts: Record<FramingCheckItem["id"], number> = {
    distance: 0,
    angle: 0,
    margins: 0,
    lighting: 0,
    stability: 0,
  };
  let worstTiltSigned = 0;
  let firstValidBBox: CvBBox | null = null;

  for (const a of assessments) {
    scoreSum += a.score;
    lumaSum += a.meanLuma;
    shakeSum += a.borderShake;
    tiltSum += a.estimatedTiltDeg;
    if (Math.abs(a.estimatedTiltDeg) > Math.abs(worstTiltSigned)) {
      worstTiltSigned = a.estimatedTiltDeg;
    }

    if (a.subjectBBox !== null) {
      heightSum += a.subjectHeightRatio;
      widthSum += a.subjectWidthRatio;
      topSum += a.topMarginRatio;
      bottomSum += a.bottomMarginRatio;
      validCount++;
      if (!firstValidBBox) firstValidBBox = a.subjectBBox;
    }

    if (a.status !== "ready") {
      statusCounts.set(a.status, (statusCounts.get(a.status) ?? 0) + 1);
    }

    for (const c of a.checks) {
      if (c.ok) {
        checkPassCounts[c.id]++;
      }
    }
  }

  const avgHeight = validCount > 0 ? roundTo(heightSum / validCount, 3) : 0;
  const avgWidth = validCount > 0 ? roundTo(widthSum / validCount, 3) : 0;
  const avgTop = validCount > 0 ? roundTo(topSum / validCount, 3) : 0;
  const avgBottom = validCount > 0 ? roundTo(bottomSum / validCount, 3) : 0;
  const avgLuma = roundTo(lumaSum / total, 1);
  const avgShake = roundTo(shakeSum / total, 1);
  const avgTilt = roundTo(tiltSum / total, 1);
  const avgScore = scoreSum / total;

  // Check clip-wide blockers first (lighting, stability, missing subject), then valid-frame framing rules
  const clipBlockerThreshold = Math.max(1, total * 0.35);
  let dominantStatus: FramingStatus | null = null;
  const clipBlockers: Array<Exclude<FramingStatus, "ready">> = [
    "low_light",
    "unstable",
    "no_subject",
  ];
  for (const st of clipBlockers) {
    if ((statusCounts.get(st) ?? 0) >= clipBlockerThreshold) {
      dominantStatus = st;
      break;
    }
  }

  if (!dominantStatus && validCount > 0) {
    let validFailTotal = 0;
    let bestIssue: Exclude<FramingStatus, "ready"> | null = null;
    let bestCount = 0;
    for (const [st, count] of statusCounts.entries()) {
      if (st === "low_light" || st === "unstable" || st === "no_subject") continue;
      validFailTotal += count;
      if (count > bestCount) {
        bestCount = count;
        bestIssue = st;
      }
    }
    if (bestIssue && validFailTotal / validCount >= 0.35) {
      dominantStatus = bestIssue;
    }
  }

  const status: FramingStatus = dominantStatus ?? "ready";
  const ready = status === "ready";
  const exemplar =
    assessments.find((a) => a.status === status) ?? assessments[0]!;

  const summaryChecks: FramingCheckItem[] = exemplar.checks.map((c) => {
    const passRatio = checkPassCounts[c.id] / total;
    const ok = passRatio >= 0.65;
    const pct = Math.round(passRatio * 100);
    return {
      id: c.id,
      label: c.label,
      ok,
      detail: `${pct}% of frames passed (${c.detail})`,
    };
  });

  return {
    status,
    ready,
    score: ready ? Math.round(clamp(avgScore, 85, 100)) : Math.round(clamp(avgScore, 0, 79)),
    headline: ready ? "Good frame & angle" : exemplar.headline,
    directive: ready ? "Clip framing looks consistent across sampled frames." : exemplar.directive,
    subjectHeightRatio: avgHeight,
    subjectWidthRatio: avgWidth,
    topMarginRatio: avgTop,
    bottomMarginRatio: avgBottom,
    estimatedTiltDeg: status === "adjust_angle" ? roundTo(worstTiltSigned, 1) : avgTilt,
    meanLuma: avgLuma,
    borderShake: avgShake,
    checks: summaryChecks,
    subjectBBox: exemplar.subjectBBox ?? firstValidBBox,
  };
}

/**
 * Generates deterministic realistic framing assessments so desktop users without a court camera
 * can preview every AR overlay and alert state across Jump, Lift, and Sprint modes.
 */
export function buildFramingPreviewScenario(
  mode: FramingMode,
  preset: FramingPreviewPreset
): FramingAssessment {
  const refW = mode === "jump" ? 360 : 640;
  const refH = mode === "jump" ? 640 : 360;

  const makeBox = (xRatio: number, topRatio: number, widthRatio: number, heightRatio: number): CvBBox => ({
    x: roundTo(refW * xRatio, 1),
    y: roundTo(refH * topRatio, 1),
    width: roundTo(refW * widthRatio, 1),
    height: roundTo(refH * heightRatio, 1),
  });

  type ScenarioSpec = {
    xRatio: number;
    topRatio: number;
    widthRatio: number;
    heightRatio: number;
    tiltDeg: number;
    meanLuma: number;
    borderShake: number;
  };

  const specs: Record<FramingMode, Record<FramingPreviewPreset, ScenarioSpec>> = {
    jump: {
      good: { xRatio: 0.35, topRatio: 0.28, widthRatio: 0.3, heightRatio: 0.52, tiltDeg: 1.2, meanLuma: 138, borderShake: 1.4 },
      too_close: { xRatio: 0.23, topRatio: 0.06, widthRatio: 0.54, heightRatio: 0.84, tiltDeg: 1.8, meanLuma: 132, borderShake: 2.1 },
      bad_angle: { xRatio: 0.35, topRatio: 0.28, widthRatio: 0.3, heightRatio: 0.52, tiltDeg: 11.4, meanLuma: 130, borderShake: 2.0 },
      too_far: { xRatio: 0.44, topRatio: 0.44, widthRatio: 0.12, heightRatio: 0.2, tiltDeg: 1.0, meanLuma: 140, borderShake: 1.2 },
    },
    lift: {
      good: { xRatio: 0.4, topRatio: 0.3, widthRatio: 0.2, heightRatio: 0.36, tiltDeg: 0.8, meanLuma: 142, borderShake: 1.1 },
      too_close: { xRatio: 0.29, topRatio: 0.06, widthRatio: 0.42, heightRatio: 0.68, tiltDeg: 1.4, meanLuma: 128, borderShake: 2.3 },
      bad_angle: { xRatio: 0.4, topRatio: 0.3, widthRatio: 0.2, heightRatio: 0.36, tiltDeg: -9.6, meanLuma: 135, borderShake: 1.9 },
      too_far: { xRatio: 0.475, topRatio: 0.46, widthRatio: 0.05, heightRatio: 0.1, tiltDeg: 1.1, meanLuma: 136, borderShake: 1.2 },
    },
    sprint: {
      good: { xRatio: 0.42, topRatio: 0.32, widthRatio: 0.16, heightRatio: 0.42, tiltDeg: -0.9, meanLuma: 152, borderShake: 1.3 },
      too_close: { xRatio: 0.34, topRatio: 0.09, widthRatio: 0.32, heightRatio: 0.78, tiltDeg: 1.2, meanLuma: 145, borderShake: 2.4 },
      bad_angle: { xRatio: 0.42, topRatio: 0.32, widthRatio: 0.16, heightRatio: 0.42, tiltDeg: 9.8, meanLuma: 148, borderShake: 1.7 },
      too_far: { xRatio: 0.475, topRatio: 0.48, widthRatio: 0.05, heightRatio: 0.11, tiltDeg: 0.7, meanLuma: 150, borderShake: 1.0 },
    },
  };

  const s = specs[mode][preset];
  const bottomMarginRatio = clamp(1 - s.topRatio - s.heightRatio, 0, 1);

  return evaluateMetrics(mode, {
    subjectBBox: makeBox(s.xRatio, s.topRatio, s.widthRatio, s.heightRatio),
    subjectHeightRatio: s.heightRatio,
    subjectWidthRatio: s.widthRatio,
    topMarginRatio: s.topRatio,
    bottomMarginRatio,
    estimatedTiltDeg: s.tiltDeg,
    betaDeg: 90,
    meanLuma: s.meanLuma,
    borderShake: s.borderShake,
  });
}

/**
 * Plays a short subtle double-tone ready chime via Web Audio API.
 * Silently no-ops when AudioContext is unavailable or blocked.
 */
export function playFramingReadyCue(): void {
  try {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = win.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);

      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.06, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.01);
    };

    playTone(587.33, 0, 0.11);
    playTone(880, 0.12, 0.14);

    if (typeof setTimeout === "function") {
      setTimeout(() => {
        try {
          void ctx.close();
        } catch {
          // Ignore close errors
        }
      }, 400);
    }
  } catch {
    // Silent no-op when audio is blocked or unsupported
  }
}
