// Deterministic vertical jump kinematics, Sayers peak power & motion-spike detector

import type { JumpProtocol } from "../../shared/catalog";
import type { LengthUnit, WeightUnit } from "../db/fazoneDb";

export interface JumpCalculationInput {
  mode: JumpProtocol;
  contactStartSec: number | null;
  takeoffSec: number;
  landingSec: number;
  bodyWeightKg?: number;
}

export interface JumpCalculationResult {
  flightTimeSec: number;
  heightMeters: number;
  heightCm: number;
  heightInches: number;
  gctSec: number | null;
  gctMs: number | null;
  rsi: number | null;
  peakPowerW: number | null;
}

/**
 * Flight-time formula: h (m) = 0.5 * g * (t / 2)^2 = 1.22625 * t^2
 * Drop-Jump RSI: RSI = jumpHeightMeters / groundContactTimeSec
 * Sayers Peak Power (W) = 60.7 * heightCm + 45.3 * bodyWeightKg - 2055
 */
export function computeJumpMetrics(input: JumpCalculationInput): JumpCalculationResult {
  const flightTimeSec = Math.max(0.04, input.landingSec - input.takeoffSec);
  const heightMeters = 1.22625 * flightTimeSec * flightTimeSec;
  const heightCm = Math.round(heightMeters * 1000) / 10;
  const heightInches = Math.round((heightCm / 2.54) * 10) / 10;

  let gctSec: number | null = null;
  let gctMs: number | null = null;
  let rsi: number | null = null;

  if (
    input.mode === "drop_rsi" &&
    input.contactStartSec !== null &&
    input.takeoffSec > input.contactStartSec
  ) {
    const rawGct = input.takeoffSec - input.contactStartSec;
    gctSec = Math.round(rawGct * 1000) / 1000;
    gctMs = Math.round(rawGct * 1000);
    rsi = gctSec > 0.04 ? Math.round((heightMeters / gctSec) * 100) / 100 : null;
  }

  let peakPowerW: number | null = null;
  if (typeof input.bodyWeightKg === "number" && input.bodyWeightKg >= 15) {
    peakPowerW = Math.max(
      400,
      Math.round(60.7 * heightCm + 45.3 * input.bodyWeightKg - 2055)
    );
  }

  return {
    flightTimeSec: Math.round(flightTimeSec * 1000) / 1000,
    heightMeters,
    heightCm,
    heightInches,
    gctSec,
    gctMs,
    rsi,
    peakPowerW,
  };
}

export interface MotionSample {
  timeSec: number;
  motionEnergy: number;
}

export interface MotionSpikeMarkers {
  contactCandidateSec: number | null;
  takeoffCandidateSec: number | null;
  landingCandidateSec: number | null;
}

/**
 * Scans luminance-difference energy series to suggest takeoff, quiet apex, and landing impact.
 */
export function detectMotionSpikesFromSeries(
  samples: MotionSample[],
  mode: JumpProtocol
): MotionSpikeMarkers {
  if (samples.length < 5) {
    return {
      contactCandidateSec: null,
      takeoffCandidateSec: null,
      landingCandidateSec: null,
    };
  }

  const maxEnergy = Math.max(...samples.map((s) => s.motionEnergy));
  if (maxEnergy <= 0.001) {
    return {
      contactCandidateSec: null,
      takeoffCandidateSec: null,
      landingCandidateSec: null,
    };
  }

  // Locate apex window (lowest energy valley between the first and last quarter)
  const startIdx = Math.max(1, Math.floor(samples.length * 0.15));
  const endIdx = Math.min(samples.length - 2, Math.ceil(samples.length * 0.85));
  let valleyIdx = startIdx;
  let minValley = Number.POSITIVE_INFINITY;

  for (let i = startIdx; i <= endIdx; i++) {
    const prev = samples[i - 1]?.motionEnergy ?? 0;
    const curr = samples[i]?.motionEnergy ?? 0;
    const next = samples[i + 1]?.motionEnergy ?? 0;
    const smoothed = (prev + curr + next) / 3;
    if (smoothed < minValley) {
      minValley = smoothed;
      valleyIdx = i;
    }
  }

  // Highest motion burst before apex -> takeoff; highest after apex -> landing impact
  let takeoffIdx = 0;
  let maxTakeoff = -1;
  for (let i = 0; i < valleyIdx; i++) {
    const e = samples[i]?.motionEnergy ?? 0;
    if (e > maxTakeoff) {
      maxTakeoff = e;
      takeoffIdx = i;
    }
  }

  let landingIdx = samples.length - 1;
  let maxLanding = -1;
  for (let i = valleyIdx + 1; i < samples.length; i++) {
    const e = samples[i]?.motionEnergy ?? 0;
    if (e > maxLanding) {
      maxLanding = e;
      landingIdx = i;
    }
  }

  let contactCandidateSec: number | null = null;
  if (mode === "drop_rsi" && takeoffIdx >= 2) {
    // Look 0.12s - 0.55s prior to takeoff peak for initial box landing impact
    const takeoffTime = samples[takeoffIdx]?.timeSec ?? 0;
    let bestDropIdx = Math.max(0, takeoffIdx - 2);
    let bestDropEnergy = -1;
    for (let i = 0; i < takeoffIdx; i++) {
      const sample = samples[i];
      if (!sample) continue;
      const dt = takeoffTime - sample.timeSec;
      if (dt >= 0.12 && dt <= 0.6 && sample.motionEnergy > bestDropEnergy) {
        bestDropEnergy = sample.motionEnergy;
        bestDropIdx = i;
      }
    }
    contactCandidateSec = samples[bestDropIdx]?.timeSec ?? null;
  }

  return {
    contactCandidateSec,
    takeoffCandidateSec: samples[takeoffIdx]?.timeSec ?? null,
    landingCandidateSec: samples[landingIdx]?.timeSec ?? null,
  };
}

export function cmToInches(cm: number): number {
  return Math.round((cm / 2.54) * 10) / 10;
}

export function inchesToCm(inches: number): number {
  return Math.round(inches * 2.54 * 10) / 10;
}

export function kgToLb(kg: number): number {
  return Math.round(kg * 2.20462 * 10) / 10;
}

export function lbToKg(lb: number): number {
  return Math.round((lb / 2.20462) * 10) / 10;
}

export function formatHeightUnit(cm: number, unit: LengthUnit): string {
  if (unit === "in") return `${cmToInches(cm).toFixed(1)} in`;
  return `${(Math.round(cm * 10) / 10).toFixed(1)} cm`;
}

export function formatWeightUnit(kg: number, unit: WeightUnit): string {
  if (unit === "lb") return `${kgToLb(kg).toFixed(1)} lb`;
  return `${(Math.round(kg * 10) / 10).toFixed(1)} kg`;
}
