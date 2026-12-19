// Pure deterministic sports-science physics library for Jump extensions, Lift VBT & Sprint/Agility.
// SI units internally (m, s, kg, m/s, W) with consistent g = 9.81 m/s^2. Zero external dependencies.
// Existing src/data/jumpPhysics.ts remains untouched for backward compatibility.

export const GRAVITY_MS2 = 9.81;
export const STANDARD_BUMPER_PLATE_MM = 450;
export const FAST_SSC_MAX_GCT_MS = 250;

export type RsiFormula = "jh_div_gct" | "ft_div_gct";

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function isPositiveFinite(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

// ============================================================================
// 1. JUMP & RSI EXTENSIONS (Slice 5a)
// ============================================================================

export type EurBand = "minimal_ssc" | "developing_ssc" | "well_trained_ssc" | "high_ssc" | "invalid";

export interface EurResult {
  ratio: number | null;
  pctDiff: number | null;
  band: EurBand;
  label: string;
  warning: string | null;
}

/**
 * Eccentric Utilization Ratio (McGuigan et al., 2006): EUR = CMJ / SJ.
 * Both inputs must use the same metric (height in cm OR peak power in W — never mixed).
 */
export function computeEur(cmjCm: number, sjCm: number): EurResult {
  if (!isPositiveFinite(cmjCm) || !isPositiveFinite(sjCm)) {
    return {
      ratio: null,
      pctDiff: null,
      band: "invalid",
      label: "Invalid input",
      warning: "CMJ and SJ values must both be finite positive numbers.",
    };
  }

  const ratio = roundTo(cmjCm / sjCm, 2);
  const pctDiff = roundTo(((cmjCm - sjCm) / sjCm) * 100, 1);

  if (ratio < 1.05) {
    return {
      ratio,
      pctDiff,
      band: "minimal_ssc",
      label: "Minimal SSC (<1.05)",
      warning:
        ratio < 1.0
          ? "CMJ is lower than SJ — verify countermovement technique or fatigue before interpreting EUR."
          : "Minimal stretch-shortening cycle augmentation; prioritize reactive/elastic plyometrics alongside strength.",
    };
  }
  if (ratio < 1.1) {
    return {
      ratio,
      pctDiff,
      band: "developing_ssc",
      label: "Developing SSC (1.05–1.09)",
      warning: null,
    };
  }
  if (ratio <= 1.25) {
    return {
      ratio,
      pctDiff,
      band: "well_trained_ssc",
      label: "Well-Trained SSC (1.10–1.25)",
      warning: null,
    };
  }
  return {
    ratio,
    pctDiff,
    band: "high_ssc",
    label: "High EUR (>1.25)",
    warning:
      "Very high EUR can reflect a weak Squat Jump rather than elite elastic capacity — inspect raw CMJ and SJ together (Kozinc et al.).",
  };
}

export type AsymmetrySeverity = "low" | "monitor" | "high" | "invalid";

export interface SingleLegAsymmetryResult {
  asymmetryPct: number | null;
  /** Signed percentage: negative = Left dominant, positive = Right dominant (sign = L >= R ? -1 : +1). */
  signedPct: number | null;
  dominantSide: "left" | "right" | "even" | null;
  diffCm: number | null;
  severity: AsymmetrySeverity;
  label: string;
}

/**
 * Unilateral L/R jump asymmetry (Bishop et al., 2018):
 * Asym% = ((max(L, R) - min(L, R)) / max(L, R)) * 100
 * Thresholds: >=10% monitoring flag, >=15% historical ACL return-to-sport flag.
 */
export function computeSingleLegAsymmetry(
  leftCm: number,
  rightCm: number
): SingleLegAsymmetryResult {
  if (!isPositiveFinite(leftCm) || !isPositiveFinite(rightCm)) {
    return {
      asymmetryPct: null,
      signedPct: null,
      dominantSide: null,
      diffCm: null,
      severity: "invalid",
      label: "Enter positive Left and Right jump heights",
    };
  }

  const maxVal = Math.max(leftCm, rightCm);
  const minVal = Math.min(leftCm, rightCm);
  const diffCm = roundTo(maxVal - minVal, 1);
  const asymmetryPct = roundTo(((maxVal - minVal) / maxVal) * 100, 1);
  const sign = leftCm > rightCm ? -1 : leftCm < rightCm ? 1 : 0;
  const signedPct = sign === 0 ? 0 : roundTo(sign * asymmetryPct, 1);
  const dominantSide: "left" | "right" | "even" =
    leftCm > rightCm ? "left" : rightCm > leftCm ? "right" : "even";

  if (asymmetryPct >= 15) {
    return {
      asymmetryPct,
      signedPct,
      dominantSide,
      diffCm,
      severity: "high",
      label: `High (${asymmetryPct.toFixed(1)}% · >=15% RTS flag)`,
    };
  }
  if (asymmetryPct >= 10) {
    return {
      asymmetryPct,
      signedPct,
      dominantSide,
      diffCm,
      severity: "monitor",
      label: `Monitor (${asymmetryPct.toFixed(1)}% · >=10% threshold)`,
    };
  }
  return {
    asymmetryPct,
    signedPct,
    dominantSide,
    diffCm,
    severity: "low",
    label: `Balanced (${asymmetryPct.toFixed(1)}%)`,
  };
}

export type RsiBandKey =
  | "untrained"
  | "well_trained"
  | "elite"
  | "world_class"
  | "unclassified_formula"
  | "invalid";

export interface RsiBandClassification {
  band: RsiBandKey;
  label: string;
  formula: RsiFormula;
  fastSscValid: boolean | null;
  sscLabel: string;
  thresholdsVerifiedForFormula: boolean;
  note: string | null;
}

/**
 * Classifies Drop Jump RSI against adult 30–40 cm DJ literature norms (RSI_JH = JH_m / GCT_s in m/s).
 * Does NOT apply RSI_JH cutoffs to dimensionless RSI_FT (FT_s / GCT_s) to avoid unit mixing.
 */
export function classifyRsiBand(
  rsi: number,
  gctMs: number | null = null,
  formula: RsiFormula = "jh_div_gct"
): RsiBandClassification {
  const validGct = typeof gctMs === "number" && Number.isFinite(gctMs) && gctMs > 0;
  const fastSscValid = validGct ? gctMs <= FAST_SSC_MAX_GCT_MS : null;
  const sscLabel =
    fastSscValid === true
      ? "Fast SSC (<=250 ms)"
      : fastSscValid === false
        ? "Slow SSC (>250 ms)"
        : "GCT n/a";

  if (!isPositiveFinite(rsi)) {
    return {
      band: "invalid",
      label: "Invalid RSI",
      formula,
      fastSscValid,
      sscLabel,
      thresholdsVerifiedForFormula: formula === "jh_div_gct",
      note: "RSI must be a finite positive number.",
    };
  }

  if (formula === "ft_div_gct") {
    return {
      band: "unclassified_formula",
      label: `RSI (FT/GCT) ${rsi.toFixed(2)}`,
      formula,
      fastSscValid,
      sscLabel,
      thresholdsVerifiedForFormula: false,
      note:
        "Adult Drop Jump normative bands (<1.50 / 1.50–2.00 / 2.00–2.50 / >2.50) are anchored to traditional RSI_JH (m/s). FT/GCT is a dimensionless ratio (~1.63x higher at FT=0.50 s) and is not directly comparable.",
    };
  }

  const gctNote =
    fastSscValid === false
      ? `Ground contact ${Math.round(gctMs!)} ms exceeds 250 ms fast-SSC cutoff (Flanagan & Comyns, 2008).`
      : null;

  if (rsi < 1.5) {
    return {
      band: "untrained",
      label: "Untrained (<1.50 m/s)",
      formula,
      fastSscValid,
      sscLabel,
      thresholdsVerifiedForFormula: true,
      note: gctNote,
    };
  }
  if (rsi < 2.0) {
    return {
      band: "well_trained",
      label: "Well-Trained (1.50–2.00 m/s)",
      formula,
      fastSscValid,
      sscLabel,
      thresholdsVerifiedForFormula: true,
      note: gctNote,
    };
  }
  if (rsi < 2.5) {
    return {
      band: "elite",
      label: "Elite Team Sport (2.00–2.50 m/s)",
      formula,
      fastSscValid,
      sscLabel,
      thresholdsVerifiedForFormula: true,
      note: gctNote,
    };
  }
  return {
    band: "world_class",
    label: "World-Class (>2.50 m/s)",
    formula,
    fastSscValid,
    sscLabel,
    thresholdsVerifiedForFormula: true,
    note: gctNote,
  };
}

export interface RepeatRsiHopInput {
  flightTimeSec: number;
  gctMs?: number;
  gctSec?: number;
}

export interface RepeatRsiHopResult {
  repNumber: number;
  flightTimeSec: number;
  gctSec: number;
  gctMs: number;
  heightMeters: number;
  heightCm: number;
  rsi: number;
  fastSscValid: boolean;
  selectedForTop5: boolean;
}

export interface RepeatRsi10_5Result {
  formula: RsiFormula;
  totalHops: number;
  validHops: number;
  fastSscValidCount: number;
  reps: RepeatRsiHopResult[];
  meanTop5Rsi: number | null;
  meanTop5GctMs: number | null;
  meanTop5HeightCm: number | null;
  allFastSscValid: boolean;
  band: RsiBandClassification | null;
  warnings: string[];
}

/**
 * Repeat 10/5 Rebound Jump Test (Harper et al., 2011; Comyns et al., 2019).
 * Computes RSI for each hop and averages the top 5 qualifying reps (preferring GCT <= 250 ms).
 */
export function computeRepeatRsi10_5(
  hops: readonly RepeatRsiHopInput[],
  formula: RsiFormula = "jh_div_gct"
): RepeatRsi10_5Result {
  const warnings: string[] = [];
  const validReps: RepeatRsiHopResult[] = [];

  for (let i = 0; i < hops.length; i++) {
    const hop = hops[i];
    if (!hop || !isPositiveFinite(hop.flightTimeSec)) continue;
    const rawGctSec =
      isPositiveFinite(hop.gctSec)
        ? hop.gctSec
        : isPositiveFinite(hop.gctMs)
          ? hop.gctMs / 1000
          : null;
    if (!isPositiveFinite(rawGctSec)) continue;

    const gctMs = rawGctSec * 1000;
    const heightMeters = 0.125 * GRAVITY_MS2 * hop.flightTimeSec * hop.flightTimeSec;
    const heightCm = heightMeters * 100;
    const rsi =
      formula === "ft_div_gct"
        ? hop.flightTimeSec / rawGctSec
        : heightMeters / rawGctSec;

    if (!Number.isFinite(rsi) || rsi <= 0) continue;

    validReps.push({
      repNumber: i + 1,
      flightTimeSec: roundTo(hop.flightTimeSec, 4),
      gctSec: roundTo(rawGctSec, 4),
      gctMs: roundTo(gctMs, 1),
      heightMeters: roundTo(heightMeters, 4),
      heightCm: roundTo(heightCm, 1),
      rsi: roundTo(rsi, 2),
      fastSscValid: gctMs <= FAST_SSC_MAX_GCT_MS,
      selectedForTop5: false,
    });
  }

  if (validReps.length === 0) {
    return {
      formula,
      totalHops: hops.length,
      validHops: 0,
      fastSscValidCount: 0,
      reps: [],
      meanTop5Rsi: null,
      meanTop5GctMs: null,
      meanTop5HeightCm: null,
      allFastSscValid: false,
      band: null,
      warnings: ["No valid hops found — provide positive flightTimeSec and ground contact time."],
    };
  }

  const fastPool = validReps.filter((r) => r.fastSscValid);
  const pool = fastPool.length >= 5 ? fastPool : validReps;
  const top5 = [...pool].sort((a, b) => b.rsi - a.rsi).slice(0, Math.min(5, pool.length));
  const selectedRepNums = new Set(top5.map((r) => r.repNumber));

  for (const rep of validReps) {
    if (selectedRepNums.has(rep.repNumber)) {
      rep.selectedForTop5 = true;
    }
  }

  if (validReps.length < 10) {
    warnings.push(`Only ${validReps.length} valid hop(s) recorded; standard 10/5 RJT uses 10 rebounds.`);
  }
  const slowCount = validReps.length - fastPool.length;
  if (slowCount > 0) {
    warnings.push(
      `${slowCount} hop(s) exceeded the 250 ms fast-SSC GCT threshold${fastPool.length >= 5 ? " and were excluded from the top-5 average" : ""}.`
    );
  }
  warnings.push(
    "Repeat 10/5 RJT RSI is task-dependent and not interchangeable with Drop Jump RSI. Unit mapping for published 10/5 percentile tables should be verified before ranking."
  );

  const count = top5.length;
  const meanTop5Rsi = roundTo(top5.reduce((s, r) => s + r.rsi, 0) / count, 2);
  const meanTop5GctMs = roundTo(top5.reduce((s, r) => s + r.gctMs, 0) / count, 1);
  const meanTop5HeightCm = roundTo(top5.reduce((s, r) => s + r.heightCm, 0) / count, 1);

  return {
    formula,
    totalHops: hops.length,
    validHops: validReps.length,
    fastSscValidCount: fastPool.length,
    reps: validReps,
    meanTop5Rsi,
    meanTop5GctMs,
    meanTop5HeightCm,
    allFastSscValid: slowCount === 0,
    band: classifyRsiBand(meanTop5Rsi, meanTop5GctMs, formula),
    warnings,
  };
}

/**
 * Sayers et al. (1999) Squat Jump Peak Power equation (PubMed-verified primary equation).
 * PP (W) = 60.7 * JH_cm + 45.3 * bodyWeightKg - 2055
 */
export function computeSayersPeakPowerSj(
  heightCm: number,
  bodyWeightKg: number
): number | null {
  if (!isPositiveFinite(heightCm) || !isPositiveFinite(bodyWeightKg)) return null;
  const raw = 60.7 * heightCm + 45.3 * bodyWeightKg - 2055;
  return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : null;
}

/**
 * Sayers et al. (1999) Countermovement Jump Peak Power equation (secondary-source cited per Slice 5a).
 * PP (W) = 51.9 * JH_cm + 48.9 * bodyWeightKg - 2007
 * Note: Using SJ equation on CMJ overestimates peak power by ~2.7%.
 */
export function computeSayersPeakPowerCmj(
  heightCm: number,
  bodyWeightKg: number
): number | null {
  if (!isPositiveFinite(heightCm) || !isPositiveFinite(bodyWeightKg)) return null;
  const raw = 51.9 * heightCm + 48.9 * bodyWeightKg - 2007;
  return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : null;
}

// ============================================================================
// 2. BARBELL LIFT VBT (Slice 5b)
// ============================================================================

export type LiftExerciseKey =
  | "back_squat"
  | "trap_bar_jump"
  | "power_clean"
  | "bench_press"
  | "rdl";

export interface QuadraticCurveCoefficients {
  a: number;
  b: number;
  c: number;
  r2: number;
  source: string;
}

export interface ExerciseVbtProfile {
  key: LiftExerciseKey;
  label: string;
  /** Minimum Velocity Threshold (m/s) at 100% 1RM, or null when unverified/ballistic. */
  mvtMs: number | null;
  mvtVerified: boolean;
  /** Verified literature %1RM quadratic curve (present only when exact coefficients were verified in Slice 5). */
  mvToPct1RmQuadratic: QuadraticCurveCoefficients | null;
  mpvToPct1RmQuadratic: QuadraticCurveCoefficients | null;
  pvToPct1RmQuadratic: QuadraticCurveCoefficients | null;
  /** Clearly flagged provisional linear anchor at ~30% 1RM when quadratic coefficients are unverified. */
  estimatedLinearSlope: {
    anchorLowPct: number;
    anchorVelMs: number;
    isEstimated: true;
    warning: string;
  } | null;
  minRomCm: number;
  typicalDemoRomCm: number;
  typicalDemoMeanVelMs: number;
  notes: string;
}

export const EXERCISE_VBT_PROFILES: Record<LiftExerciseKey, ExerciseVbtProfile> = {
  back_squat: {
    key: "back_squat",
    label: "Back Squat (Full)",
    mvtMs: 0.32,
    mvtVerified: true,
    mvToPct1RmQuadratic: {
      a: -12.87,
      b: -46.31,
      c: 116.3,
      r2: 0.948,
      source: "Sánchez-Medina et al., 2017 (n=80 trained men, MV)",
    },
    mpvToPct1RmQuadratic: {
      a: -5.961,
      b: -50.71,
      c: 117.0,
      r2: 0.954,
      source: "Sánchez-Medina et al., 2017 (n=80 trained men, MPV)",
    },
    pvToPct1RmQuadratic: {
      a: -10.85,
      b: -25.1,
      c: 130.3,
      r2: 0.792,
      source: "Sánchez-Medina et al., 2017 (n=80 trained men, PV)",
    },
    estimatedLinearSlope: null,
    minRomCm: 30,
    typicalDemoRomCm: 62,
    typicalDemoMeanVelMs: 0.68,
    notes:
      "MVT 0.32 ± 0.03 m/s (general range 0.30–0.32 m/s). Individualized 2-point load-velocity profiling improves e1RM accuracy.",
  },
  bench_press: {
    key: "bench_press",
    label: "Barbell Bench Press",
    mvtMs: 0.16,
    mvtVerified: true,
    mvToPct1RmQuadratic: null,
    mpvToPct1RmQuadratic: null,
    pvToPct1RmQuadratic: null,
    estimatedLinearSlope: {
      anchorLowPct: 30,
      anchorVelMs: 1.25,
      isEstimated: true,
      warning:
        "Bench Press quadratic %1RM coefficients were not retrieved in Slice 5; e1RM uses a provisional linear slope anchored at verified MVT (0.16 m/s). Use a 2-point profile for accuracy.",
    },
    minRomCm: 20,
    typicalDemoRomCm: 42,
    typicalDemoMeanVelMs: 0.56,
    notes:
      "MVT 0.16 ± 0.04 m/s (general range 0.15–0.18 m/s; González-Badillo & Sánchez-Medina, 2010, R²=0.98 for MPV vs %1RM; polynomial coefficients omitted because unverified).",
  },
  trap_bar_jump: {
    key: "trap_bar_jump",
    label: "Trap Bar Jump",
    mvtMs: null,
    mvtVerified: false,
    mvToPct1RmQuadratic: null,
    mpvToPct1RmQuadratic: null,
    pvToPct1RmQuadratic: null,
    estimatedLinearSlope: null,
    minRomCm: 20,
    typicalDemoRomCm: 54,
    typicalDemoMeanVelMs: 1.22,
    notes:
      "Ballistic power movement — prioritize Peak Velocity (PV) and Mean Velocity (MV) rather than 1RM estimation. Hex-bar deadlift MVT (0.21–0.24 m/s) does NOT apply to jumping.",
  },
  power_clean: {
    key: "power_clean",
    label: "Power Clean",
    mvtMs: null,
    mvtVerified: false,
    mvToPct1RmQuadratic: null,
    mpvToPct1RmQuadratic: null,
    pvToPct1RmQuadratic: null,
    estimatedLinearSlope: null,
    minRomCm: 35,
    typicalDemoRomCm: 78,
    typicalDemoMeanVelMs: 1.32,
    notes:
      "Olympic lift — MVT and %1RM regression are unverified in Slice 5. Track Peak Velocity (PV), Mean Velocity (MV), and set velocity drop.",
  },
  rdl: {
    key: "rdl",
    label: "Romanian Deadlift (RDL)",
    mvtMs: 0.17,
    mvtVerified: false,
    mvToPct1RmQuadratic: null,
    mpvToPct1RmQuadratic: null,
    pvToPct1RmQuadratic: null,
    estimatedLinearSlope: {
      anchorLowPct: 30,
      anchorVelMs: 1.15,
      isEstimated: true,
      warning:
        "RDL MVT and load-velocity slope are unverified in Slice 5; provisional linear estimate uses conventional deadlift upper-range MVT (0.17 m/s) as proxy.",
    },
    minRomCm: 25,
    typicalDemoRomCm: 52,
    typicalDemoMeanVelMs: 0.62,
    notes:
      "Unverified RDL-specific MVT (conventional deadlift verified range 0.12–0.17 m/s; hex-bar deadlift 0.21–0.24 m/s). Prefer individual profiling.",
  },
};

/**
 * Calibrates pixels-per-meter scale from the regulation 450 mm bumper plate outer diameter.
 * Returns null if diameter inputs are non-positive or non-finite.
 */
export function calibratePxPerMeter(
  platePixelDiameter: number,
  plateDiameterMm: number = STANDARD_BUMPER_PLATE_MM
): number | null {
  if (!isPositiveFinite(platePixelDiameter) || !isPositiveFinite(plateDiameterMm)) {
    return null;
  }
  const plateMeters = plateDiameterMm / 1000;
  return roundTo(platePixelDiameter / plateMeters, 3);
}

export type VelocityZoneKey =
  | "speed"
  | "speed_strength"
  | "strength_speed"
  | "accel_strength"
  | "max_strength"
  | "grind";

export interface VelocityZoneInfo {
  zone: VelocityZoneKey;
  label: string;
  rangeLabel: string;
}

export function classifyVelocityZone(meanVelMs: number): VelocityZoneInfo {
  if (!Number.isFinite(meanVelMs) || meanVelMs < 0.3) {
    return { zone: "grind", label: "Near-1RM / Grind", rangeLabel: "<0.30 m/s" };
  }
  if (meanVelMs < 0.5) {
    return { zone: "max_strength", label: "Maximal Strength", rangeLabel: "0.30–0.49 m/s" };
  }
  if (meanVelMs < 0.75) {
    return { zone: "accel_strength", label: "Accelerative Strength", rangeLabel: "0.50–0.74 m/s" };
  }
  if (meanVelMs < 1.0) {
    return { zone: "strength_speed", label: "Strength-Speed", rangeLabel: "0.75–0.99 m/s" };
  }
  if (meanVelMs < 1.3) {
    return { zone: "speed_strength", label: "Speed-Strength", rangeLabel: "1.00–1.29 m/s" };
  }
  return { zone: "speed", label: "Starting Strength / Speed", rangeLabel: ">=1.30 m/s" };
}

export type VelocityLossZoneKey = "low_fatigue" | "strength" | "high_fatigue";

export interface VelocityLossZoneInfo {
  zone: VelocityLossZoneKey;
  label: string;
  guidance: string;
}

/**
 * Velocity-loss autoregulation bands (Pareja-Blanco et al., Slice 5b):
 * 0–10%: low fatigue (speed/power/in-season)
 * 11–25%: maximal strength sweet spot (~20%)
 * 30–40%+: high metabolic stress / hypertrophy (degrades explosive adaptations)
 */
export function classifyVelocityLossZone(lossPct: number): VelocityLossZoneInfo {
  const safe = Number.isFinite(lossPct) ? Math.max(0, lossPct) : 0;
  if (safe <= 10) {
    return {
      zone: "low_fatigue",
      label: "Low Fatigue (0–10%)",
      guidance: "Speed/power, neural focus, and in-season maintenance.",
    };
  }
  if (safe <= 25) {
    return {
      zone: "strength",
      label: "Strength Zone (11–25%)",
      guidance: "Maximal strength sweet spot (~20% loss balances stimulus vs fatigue).",
    };
  }
  return {
    zone: "high_fatigue",
    label: safe >= 30 ? "High Fatigue (30%+)" : "Elevated Fatigue (26–29%)",
    guidance: "High metabolic stress / hypertrophy range; monitor explosive output.",
  };
}

/**
 * Jovanovic & Flanagan (2014) Two-Point Load-Velocity e1RM estimator.
 * Guards v2 !== v1 and requires negative slope (load rises as velocity falls).
 */
export function computeTwoPointE1Rm(
  load1Kg: number,
  vel1Ms: number,
  load2Kg: number,
  vel2Ms: number,
  mvtMs: number
): number | null {
  if (
    !isPositiveFinite(load1Kg) ||
    !isPositiveFinite(load2Kg) ||
    !isPositiveFinite(vel1Ms) ||
    !isPositiveFinite(vel2Ms) ||
    !isPositiveFinite(mvtMs)
  ) {
    return null;
  }
  const dv = vel2Ms - vel1Ms;
  if (Math.abs(dv) < 1e-4) return null;
  const slope = (load2Kg - load1Kg) / dv;
  if (!Number.isFinite(slope) || slope >= 0) return null;
  const intercept = load1Kg - slope * vel1Ms;
  const e1Rm = slope * mvtMs + intercept;
  if (!Number.isFinite(e1Rm) || e1Rm <= 0) return null;
  return roundTo(e1Rm, 1);
}

export interface BarbellSample {
  /** Timestamp in seconds. */
  t: number;
  /** Horizontal plate center in pixels. */
  x: number;
  /** Vertical plate center in pixels (screen coords: increases downward). */
  y: number;
  /** Detected plate outer diameter in pixels (optional per-frame calibration). */
  plateDiameterPx?: number;
  confidence?: number;
}

export interface AnalyzeLiftOptions {
  pxPerMeter?: number;
  plateDiameterPxFallback?: number;
  fps?: number;
  smoothWindow?: number;
  deadbandMs?: number;
  minRomCm?: number;
}

export interface LiftVbtRep {
  repNumber: number;
  startSec: number;
  bottomSec: number;
  lockoutSec: number;
  eccentricSec: number;
  pauseSec: number;
  concentricSec: number;
  meanVelMs: number;
  /** Mean Propulsive Velocity (a >= -9.81 m/s^2); null on low-FPS phone video unless >=60 fps. */
  mpvMs: number | null;
  peakVelMs: number;
  romCm: number;
  velocityLossPct: number;
  velocityZone: VelocityZoneKey;
}

export interface BarPathPoint {
  x: number;
  y: number;
  v: number;
  t: number;
}

export interface LiftVbtAnalysis {
  exerciseKey: LiftExerciseKey;
  loadKg: number;
  plateDiameterMm: number;
  pxPerMeter: number | null;
  fps: number | null;
  repCount: number;
  reps: LiftVbtRep[];
  bestMeanVelMs: number | null;
  avgMeanVelMs: number | null;
  peakVelMs: number | null;
  velocityLossPct: number;
  fatigueZone: VelocityLossZoneKey;
  fatigueLabel: string;
  avgRomCm: number | null;
  estimated1RmKg: number | null;
  e1RmMethod: "sanchez_medina_2017_mv_quadratic" | "estimated_linear" | "none";
  barPathNormalized: BarPathPoint[];
  warnings: string[];
}

function buildSavitzkyGolayWeights(windowSize: number): number[] {
  const m = Math.floor(windowSize / 2);
  const denom = (2 * m + 1) * (4 * m * m + 4 * m - 3);
  if (denom === 0) return [1];
  const weights: number[] = [];
  let sum = 0;
  for (let k = -m; k <= m; k++) {
    const w = (3 * (3 * m * m + 3 * m - 1) - 15 * k * k) / denom;
    weights.push(w);
    sum += w;
  }
  return sum !== 0 ? weights.map((w) => w / sum) : weights;
}

function smoothSeriesSavitzkyGolay(values: readonly number[], windowSize: number): number[] {
  const n = values.length;
  if (n < 5) return [...values];
  let oddWin = Math.max(5, windowSize % 2 === 0 ? windowSize + 1 : windowSize);
  if (oddWin > n) {
    oddWin = n % 2 === 0 ? n - 1 : n;
  }
  if (oddWin < 5) return [...values];

  const half = Math.floor(oddWin / 2);
  const weights = buildSavitzkyGolayWeights(oddWin);
  const out = new Array<number>(n);

  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -half; k <= half; k++) {
      // Mirror/clamp edge indexing to prevent edge attenuation
      const idx = Math.max(0, Math.min(n - 1, i + k));
      acc += (values[idx] ?? 0) * (weights[k + half] ?? 0);
    }
    out[i] = acc;
  }
  return out;
}

function computeMedian(nums: readonly number[]): number | null {
  const valid = nums.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) {
    return valid[mid] ?? null;
  }
  const a = valid[mid - 1];
  const b = valid[mid];
  return a !== undefined && b !== undefined ? (a + b) / 2 : null;
}

function estimate1RmFromProfile(
  profile: ExerciseVbtProfile,
  loadKg: number,
  bestMeanVelMs: number
): {
  e1RmKg: number | null;
  method: "sanchez_medina_2017_mv_quadratic" | "estimated_linear" | "none";
  warning: string | null;
} {
  if (!isPositiveFinite(loadKg) || !isPositiveFinite(bestMeanVelMs)) {
    return { e1RmKg: null, method: "none", warning: null };
  }

  if (profile.mvToPct1RmQuadratic) {
    const { a, b, c } = profile.mvToPct1RmQuadratic;
    const rawPct = a * bestMeanVelMs * bestMeanVelMs + b * bestMeanVelMs + c;
    const clampedPct = Math.max(20, Math.min(105, rawPct));
    if (clampedPct > 10 && Number.isFinite(clampedPct)) {
      return {
        e1RmKg: roundTo(loadKg / (clampedPct / 100), 1),
        method: "sanchez_medina_2017_mv_quadratic",
        warning: null,
      };
    }
  }

  if (profile.mvtMs !== null && profile.estimatedLinearSlope) {
    const { anchorLowPct, anchorVelMs, warning } = profile.estimatedLinearSlope;
    const dv = anchorVelMs - profile.mvtMs;
    if (Math.abs(dv) > 1e-4) {
      // Linear %1RM(v): 100% at MVT, anchorLowPct at anchorVelMs
      const slopePctPerMs = (anchorLowPct - 100) / dv;
      const pct = Math.max(20, Math.min(105, 100 + slopePctPerMs * (bestMeanVelMs - profile.mvtMs)));
      if (pct > 10 && Number.isFinite(pct)) {
        return {
          e1RmKg: roundTo(loadKg / (pct / 100), 1),
          method: "estimated_linear",
          warning,
        };
      }
    }
  }

  return { e1RmKg: null, method: "none", warning: null };
}

/**
 * Analyzes a tracked barbell trajectory to segment reps, smooth positions via Savitzky-Golay,
 * compute upward concentric velocity (screen Y negated), velocity loss %, ROM, bar path, and e1RM.
 */
export function analyzeBarbellTrajectory(
  samples: readonly BarbellSample[],
  loadKg: number,
  plateDiameterMm: number = STANDARD_BUMPER_PLATE_MM,
  exerciseKey: LiftExerciseKey = "back_squat",
  options: AnalyzeLiftOptions = {}
): LiftVbtAnalysis {
  const profile = EXERCISE_VBT_PROFILES[exerciseKey];
  const warnings: string[] = [];

  const cleaned = samples
    .filter((s) => Number.isFinite(s.t) && Number.isFinite(s.x) && Number.isFinite(s.y))
    .sort((a, b) => a.t - b.t);

  // Deduplicate identical timestamps
  const deduped: BarbellSample[] = [];
  for (const s of cleaned) {
    const prev = deduped[deduped.length - 1];
    if (prev && s.t - prev.t < 0.0005) continue;
    deduped.push(s);
  }

  // Estimate FPS
  const dts: number[] = [];
  for (let i = 1; i < deduped.length; i++) {
    const cur = deduped[i];
    const prv = deduped[i - 1];
    if (cur && prv && cur.t > prv.t) dts.push(cur.t - prv.t);
  }
  const medianDt = computeMedian(dts);
  const fps = isPositiveFinite(options.fps)
    ? options.fps
    : isPositiveFinite(medianDt)
      ? roundTo(1 / medianDt, 1)
      : null;

  // Scale calibration (px per meter)
  const plateSamples = deduped
    .map((s) => s.plateDiameterPx)
    .filter((d): d is number => isPositiveFinite(d));
  const medianPlatePx = computeMedian(plateSamples);
  const pxPerMeter = isPositiveFinite(options.pxPerMeter)
    ? options.pxPerMeter
    : isPositiveFinite(medianPlatePx)
      ? calibratePxPerMeter(medianPlatePx, plateDiameterMm)
      : isPositiveFinite(options.plateDiameterPxFallback)
        ? calibratePxPerMeter(options.plateDiameterPxFallback, plateDiameterMm)
        : null;

  if (deduped.length < 6 || !isPositiveFinite(pxPerMeter)) {
    warnings.push(
      deduped.length < 6
        ? "Not enough trajectory frames to segment repetitions."
        : "Missing valid 450 mm plate diameter calibration — set plate scale before analyzing velocity."
    );
    const defaultFatigue = classifyVelocityLossZone(0);
    return {
      exerciseKey,
      loadKg: Math.max(0, Number.isFinite(loadKg) ? loadKg : 0),
      plateDiameterMm,
      pxPerMeter,
      fps,
      repCount: 0,
      reps: [],
      bestMeanVelMs: null,
      avgMeanVelMs: null,
      peakVelMs: null,
      velocityLossPct: 0,
      fatigueZone: defaultFatigue.zone,
      fatigueLabel: defaultFatigue.label,
      avgRomCm: null,
      estimated1RmKg: null,
      e1RmMethod: "none",
      barPathNormalized: [],
      warnings,
    };
  }

  // Smooth position y(t) and x(t) BEFORE differentiating (Slice 5b)
  const rawX = deduped.map((s) => s.x);
  const rawY = deduped.map((s) => s.y);
  const times = deduped.map((s) => s.t);
  const autoWin = fps !== null ? Math.min(11, Math.max(5, Math.round(fps * 0.13) | 1)) : 5;
  const smoothWindow = options.smoothWindow ?? autoWin;

  const smoothX = smoothSeriesSavitzkyGolay(rawX, smoothWindow);
  const smoothY = smoothSeriesSavitzkyGolay(rawY, smoothWindow);

  // Differentiate upward concentric velocity (negate screen Y delta so upward = positive m/s)
  const n = deduped.length;
  const vel = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dt = (times[i1] ?? 0) - (times[i0] ?? 0);
    if (dt > 1e-6) {
      const dyPx = (smoothY[i1] ?? 0) - (smoothY[i0] ?? 0);
      vel[i] = -(dyPx / pxPerMeter) / dt;
    }
  }

  // Acceleration a(t) only for propulsive MPV check when FPS >= 60
  const accel = new Array<number>(n).fill(0);
  const computeMpv = fps !== null && fps >= 60;
  if (computeMpv) {
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      const dt = (times[i1] ?? 0) - (times[i0] ?? 0);
      if (dt > 1e-6) {
        accel[i] = ((vel[i1] ?? 0) - (vel[i0] ?? 0)) / dt;
      }
    }
  }

  const deadband = isPositiveFinite(options.deadbandMs) ? options.deadbandMs : 0.05;
  const minRomCm = isPositiveFinite(options.minRomCm) ? options.minRomCm : profile.minRomCm;

  // Rep segmentation: find concentric bursts where velocity > deadband
  const rawReps: Omit<LiftVbtRep, "repNumber" | "velocityLossPct">[] = [];
  let cursor = 0;
  while (cursor < n) {
    // Advance until upward velocity clears deadband
    while (cursor < n && (vel[cursor] ?? 0) < deadband) {
      cursor++;
    }
    if (cursor >= n) break;

    const concStartIdx = cursor;
    while (cursor < n && (vel[cursor] ?? 0) >= deadband) {
      cursor++;
    }
    const concEndIdx = Math.min(n - 1, cursor);

    if (concEndIdx <= concStartIdx + 1) continue;

    // Refine bottom (max screen Y near concStartIdx) and lockout (min screen Y near concEndIdx)
    let bottomIdx = concStartIdx;
    const lookbackBottom = Math.max(0, concStartIdx - 6);
    for (let i = lookbackBottom; i <= concStartIdx; i++) {
      if ((smoothY[i] ?? 0) > (smoothY[bottomIdx] ?? 0)) {
        bottomIdx = i;
      }
    }
    let lockoutIdx = concEndIdx;
    const lookaheadLockout = Math.min(n - 1, concEndIdx + 6);
    for (let i = concEndIdx; i <= lookaheadLockout; i++) {
      if ((smoothY[i] ?? 0) < (smoothY[lockoutIdx] ?? 0)) {
        lockoutIdx = i;
      }
    }

    const romCm = (((smoothY[bottomIdx] ?? 0) - (smoothY[lockoutIdx] ?? 0)) / pxPerMeter) * 100;
    if (romCm < minRomCm) continue;

    // Trace backward to find eccentric start (before pause)
    let pauseStartIdx = bottomIdx;
    while (pauseStartIdx > 0 && Math.abs(vel[pauseStartIdx - 1] ?? 0) < deadband) {
      pauseStartIdx--;
    }
    let eccStartIdx = pauseStartIdx;
    while (eccStartIdx > 0 && (vel[eccStartIdx - 1] ?? 0) <= -deadband) {
      eccStartIdx--;
    }

    const tStart = times[eccStartIdx] ?? 0;
    const tPauseStart = times[pauseStartIdx] ?? 0;
    const tBottom = times[bottomIdx] ?? 0;
    const tLockout = times[lockoutIdx] ?? 0;

    // Collect concentric velocity stats
    let sumV = 0;
    let countV = 0;
    let peakV = 0;
    let sumMpv = 0;
    let countMpv = 0;

    for (let i = concStartIdx; i <= concEndIdx; i++) {
      const v = vel[i] ?? 0;
      if (v > 0) {
        sumV += v;
        countV++;
        if (v > peakV) peakV = v;
        if (computeMpv && (accel[i] ?? 0) >= -GRAVITY_MS2) {
          sumMpv += v;
          countMpv++;
        }
      }
    }

    if (countV === 0) continue;
    const meanV = sumV / countV;
    const mpv = computeMpv && countMpv > 0 ? roundTo(sumMpv / countMpv, 2) : null;
    const zoneInfo = classifyVelocityZone(meanV);

    rawReps.push({
      startSec: roundTo(tStart, 3),
      bottomSec: roundTo(tBottom, 3),
      lockoutSec: roundTo(tLockout, 3),
      eccentricSec: roundTo(Math.max(0, tPauseStart - tStart), 2),
      pauseSec: roundTo(Math.max(0, tBottom - tPauseStart), 2),
      concentricSec: roundTo(Math.max(0.01, tLockout - tBottom), 2),
      meanVelMs: roundTo(meanV, 2),
      mpvMs: mpv,
      peakVelMs: roundTo(peakV, 2),
      romCm: roundTo(romCm, 1),
      velocityZone: zoneInfo.zone,
    });
  }

  const bestMeanVelMs =
    rawReps.length > 0 ? roundTo(Math.max(...rawReps.map((r) => r.meanVelMs)), 2) : null;
  const avgMeanVelMs =
    rawReps.length > 0
      ? roundTo(rawReps.reduce((s, r) => s + r.meanVelMs, 0) / rawReps.length, 2)
      : null;
  const peakVelMs =
    rawReps.length > 0 ? roundTo(Math.max(...rawReps.map((r) => r.peakVelMs)), 2) : null;
  const avgRomCm =
    rawReps.length > 0
      ? roundTo(rawReps.reduce((s, r) => s + r.romCm, 0) / rawReps.length, 1)
      : null;

  const reps: LiftVbtRep[] = rawReps.map((rep, idx) => {
    const loss =
      bestMeanVelMs && bestMeanVelMs > 0
        ? Math.max(0, roundTo(((bestMeanVelMs - rep.meanVelMs) / bestMeanVelMs) * 100, 1))
        : 0;
    return {
      repNumber: idx + 1,
      ...rep,
      velocityLossPct: loss,
    };
  });

  // Set-level velocity loss (best vs slowest / final fatigued rep)
  const slowestMeanVelMs =
    reps.length > 0 ? Math.min(...reps.map((r) => r.meanVelMs)) : null;
  const velocityLossPct =
    bestMeanVelMs && bestMeanVelMs > 0 && slowestMeanVelMs !== null
      ? Math.max(0, roundTo(((bestMeanVelMs - slowestMeanVelMs) / bestMeanVelMs) * 100, 1))
      : 0;
  const fatigueInfo = classifyVelocityLossZone(velocityLossPct);

  // e1RM estimation
  const e1RmRes =
    bestMeanVelMs !== null
      ? estimate1RmFromProfile(profile, loadKg, bestMeanVelMs)
      : { e1RmKg: null, method: "none" as const, warning: null };
  if (e1RmRes.warning) warnings.push(e1RmRes.warning);

  // FPS & camera MPV warnings (Slice 5b)
  if (fps === null || fps < 120) {
    warnings.push(
      `Captured at ${fps !== null ? `${fps} fps` : "unknown fps"} — prefer Mean Velocity (MV) over MPV on phone video; second-derivative acceleration for MPV requires encoder validation.`
    );
  }
  if (reps.length === 0) {
    warnings.push(`No concentric repetitions met the minimum ROM (${minRomCm} cm) and velocity deadband (${deadband} m/s).`);
  }

  // Build normalized bar path (0..1 space, centered X around 0.5, Y=0 top lockout, Y=1 bottom)
  const minX = Math.min(...smoothX);
  const maxX = Math.max(...smoothX);
  const minY = Math.min(...smoothY);
  const maxY = Math.max(...smoothY);
  const spanX = Math.max(1e-3, maxX - minX);
  const spanY = Math.max(1e-3, maxY - minY);
  const maxPts = 120;
  const step = Math.max(1, Math.ceil(n / maxPts));
  const barPathNormalized: BarPathPoint[] = [];
  for (let i = 0; i < n; i += step) {
    const sx = smoothX[i] ?? 0;
    const sy = smoothY[i] ?? 0;
    const nx = spanX < 2 ? 0.5 : 0.15 + ((sx - minX) / spanX) * 0.7;
    const ny = (sy - minY) / spanY;
    barPathNormalized.push({
      x: roundTo(nx, 3),
      y: roundTo(ny, 3),
      v: roundTo(vel[i] ?? 0, 2),
      t: roundTo(times[i] ?? 0, 3),
    });
  }

  return {
    exerciseKey,
    loadKg: Math.max(0, Number.isFinite(loadKg) ? loadKg : 0),
    plateDiameterMm,
    pxPerMeter: roundTo(pxPerMeter, 2),
    fps,
    repCount: reps.length,
    reps,
    bestMeanVelMs,
    avgMeanVelMs,
    peakVelMs,
    velocityLossPct,
    fatigueZone: fatigueInfo.zone,
    fatigueLabel: fatigueInfo.label,
    avgRomCm,
    estimated1RmKg: e1RmRes.e1RmKg,
    e1RmMethod: e1RmRes.method,
    barPathNormalized,
    warnings,
  };
}

export interface CalibratedLiftDemo {
  samples: BarbellSample[];
  plateDiameterPx: number;
  pxPerMeter: number;
  fps: number;
  analysis: LiftVbtAnalysis;
}

/**
 * Generates a realistic calibrated 5-rep barbell trajectory (60 fps, 450 mm plate = 90 px -> 200 px/m)
 * with progressive velocity decay (~15–18%) and slight horizontal bar path drift.
 */
export function buildCalibratedLiftDemo(
  exerciseKey: LiftExerciseKey = "back_squat",
  loadKg = 100
): CalibratedLiftDemo {
  const profile = EXERCISE_VBT_PROFILES[exerciseKey];
  const fps = 60;
  const dt = 1 / fps;
  const plateDiameterPx = 90;
  const pxPerMeter = calibratePxPerMeter(plateDiameterPx, STANDARD_BUMPER_PLATE_MM) ?? 200;
  const romM = profile.typicalDemoRomCm / 100;
  const romPx = romM * pxPerMeter;
  const topY = 140;
  const centerX = 240;

  // Target concentric mean velocities decaying realistically across 5 reps
  const decayFactors = [1.0, 0.98, 0.93, 0.87, 0.82];
  const samples: BarbellSample[] = [];
  let t = 0;

  const pushPoint = (x: number, y: number) => {
    samples.push({
      t: roundTo(t, 4),
      x: roundTo(x, 2),
      y: roundTo(y, 2),
      plateDiameterPx,
      confidence: 0.96,
    });
    t += dt;
  };

  // Brief standing start
  for (let i = 0; i < 12; i++) pushPoint(centerX, topY);

  for (let rep = 0; rep < 5; rep++) {
    const targetMeanV = profile.typicalDemoMeanVelMs * (decayFactors[rep] ?? 0.82);
    const eccDur = 1.15 + rep * 0.04;
    const pauseDur = 0.18;
    const concDur = Math.max(0.32, romM / targetMeanV);
    const restDur = 0.45;
    const driftPx = exerciseKey === "bench_press" ? 26 : exerciseKey === "back_squat" ? 12 : 8;

    // Eccentric descent (cosine ease)
    const eccFrames = Math.max(8, Math.round(eccDur * fps));
    for (let i = 0; i < eccFrames; i++) {
      const p = i / (eccFrames - 1);
      const y = topY + romPx * 0.5 * (1 - Math.cos(Math.PI * p));
      const x = centerX + driftPx * Math.sin(Math.PI * p * 0.5);
      pushPoint(x, y);
    }

    // Bottom pause
    const pauseFrames = Math.max(3, Math.round(pauseDur * fps));
    for (let i = 0; i < pauseFrames; i++) {
      pushPoint(centerX + driftPx, topY + romPx);
    }

    // Concentric drive (cosine ease with mild mid-rep slight sticking wave on rep 4/5)
    const concFrames = Math.max(8, Math.round(concDur * fps));
    for (let i = 0; i < concFrames; i++) {
      const p = i / (concFrames - 1);
      const stickingDip = rep >= 3 ? -0.04 * Math.sin(Math.PI * 2 * p) * Math.sin(Math.PI * p) : 0;
      const frac = Math.max(0, Math.min(1, 0.5 * (1 - Math.cos(Math.PI * p)) + stickingDip));
      const y = topY + romPx * (1 - frac);
      // Realistic J-curve back toward shoulders/racked position
      const x = centerX + driftPx * (1 - frac) - (exerciseKey === "bench_press" ? 8 : 3) * Math.sin(Math.PI * p);
      pushPoint(x, y);
    }

    // Brief lockout stabilization
    const restFrames = Math.max(6, Math.round(restDur * fps));
    for (let i = 0; i < restFrames; i++) {
      pushPoint(centerX, topY);
    }
  }

  const analysis = analyzeBarbellTrajectory(
    samples,
    loadKg,
    STANDARD_BUMPER_PLATE_MM,
    exerciseKey,
    { pxPerMeter, fps }
  );

  return { samples, plateDiameterPx, pxPerMeter, fps, analysis };
}

// ============================================================================
// 3. SPRINT & AGILITY TIMING (Slice 5c)
// ============================================================================

export type SprintDrillKey = "10m" | "20m" | "30m" | "5-0-5" | "t_test" | "pro_agility";

export interface SprintDrillSpec {
  key: SprintDrillKey;
  label: string;
  type: "linear" | "cods";
  distanceM: number;
  splitMarksM: readonly number[];
  notes: string;
  /** Published male normative reference bands (seconds; lower is faster). */
  maleNormsSec: {
    tier: string;
    rangeLabel: string;
  }[];
  /** Published female normative reference bands where retrieved in Slice 5c. */
  femaleNormsSec: {
    tier: string;
    rangeLabel: string;
  }[];
  femaleNormsNote: string | null;
}

export const SPRINT_DRILL_SPECS: Record<SprintDrillKey, SprintDrillSpec> = {
  "10m": {
    key: "10m",
    label: "10m Sprint",
    type: "linear",
    distanceM: 10,
    splitMarksM: [5, 10],
    notes: "Static start, electronic dual-gate proxy. Camera perpendicular 10–15+ m back.",
    maleNormsSec: [
      { tier: "Elite", rangeLabel: "1.58–1.65 s (0–5 m: 0.94–0.98 s)" },
      { tier: "Collegiate", rangeLabel: "1.68–1.74 s (0–5 m: 1.00–1.04 s)" },
      { tier: "Sub-Elite", rangeLabel: "1.75–1.85 s (0–5 m: 1.05–1.12 s)" },
    ],
    femaleNormsSec: [],
    femaleNormsNote: "Exact female split tables were not retrieved in Slice 5c (literature notes ~0.3–0.6 s slower over 30 m).",
  },
  "20m": {
    key: "20m",
    label: "20m Sprint",
    type: "linear",
    distanceM: 20,
    splitMarksM: [5, 10, 20],
    notes: "Static start. Tracks early acceleration (0–10 m) and transition speed (10–20 m).",
    maleNormsSec: [
      { tier: "Elite", rangeLabel: "2.75–2.85 s (10–20 m: 1.15–1.20 s)" },
      { tier: "Collegiate", rangeLabel: "2.95–3.02 s (10–20 m: 1.22–1.28 s)" },
      { tier: "Sub-Elite", rangeLabel: "3.10–3.25 s (10–20 m: 1.30–1.40 s)" },
    ],
    femaleNormsSec: [],
    femaleNormsNote: "Exact female split tables were not retrieved in Slice 5c (literature notes ~0.3–0.6 s slower over 30 m).",
  },
  "30m": {
    key: "30m",
    label: "30m Sprint",
    type: "linear",
    distanceM: 30,
    splitMarksM: [5, 10, 20, 30],
    notes: "Reaches ~90–95% of max velocity (team-sport peak: collegiate 7.5–8.3 m/s, elite 8.5–9.8 m/s).",
    maleNormsSec: [
      { tier: "Elite", rangeLabel: "3.78–3.90 s (20–30 m: 0.98–1.03 s)" },
      { tier: "Collegiate", rangeLabel: "4.00–4.15 s (20–30 m: 1.05–1.09 s)" },
      { tier: "Sub-Elite", rangeLabel: "4.20–4.45 s (20–30 m: 1.10–1.20 s)" },
    ],
    femaleNormsSec: [],
    femaleNormsNote: "Exact female split tables were not retrieved in Slice 5c (literature notes ~0.3–0.6 s slower over 30 m).",
  },
  "5-0-5": {
    key: "5-0-5",
    label: "5-0-5 Change of Direction",
    type: "cods",
    distanceM: 10,
    splitMarksM: [5, 10],
    notes: "15 m entry, time final 5 m in + 5 m out around 180° plant. Test L & R; flag asymmetry >5–10%.",
    maleNormsSec: [
      { tier: "Excellent (16+)", rangeLabel: "<2.25 s" },
      { tier: "Good (16+)", rangeLabel: "2.25–2.55 s" },
      { tier: "Average (16+)", rangeLabel: "2.56–2.75 s" },
      { tier: "Poor (16+)", rangeLabel: ">2.75 s" },
    ],
    femaleNormsSec: [
      { tier: "Excellent (16+)", rangeLabel: "<2.39 s" },
      { tier: "Good (16+)", rangeLabel: "2.39–2.70 s" },
      { tier: "Average (16+)", rangeLabel: "2.71–2.95 s" },
      { tier: "Poor (16+)", rangeLabel: ">2.95 s" },
    ],
    femaleNormsNote: null,
  },
  pro_agility: {
    key: "pro_agility",
    label: "Pro Agility (5-10-5 / 20 yd)",
    type: "cods",
    distanceM: 18.288,
    splitMarksM: [4.572, 13.716, 18.288],
    notes: "Pre-planned 20 yd shuttle (5 yd, 10 yd, 5 yd). Surface and footwear sensitive.",
    maleNormsSec: [
      { tier: "Excellent", rangeLabel: "<4.10–4.30 s" },
      { tier: "Good", rangeLabel: "4.31–4.50 s" },
      { tier: "Average", rangeLabel: "4.51–4.80 s" },
      { tier: "Poor", rangeLabel: ">4.80 s" },
    ],
    femaleNormsSec: [
      { tier: "Excellent", rangeLabel: "<4.70–4.85 s" },
      { tier: "Good", rangeLabel: "4.86–5.10 s" },
      { tier: "Average", rangeLabel: "5.11–5.40 s" },
      { tier: "Poor", rangeLabel: ">5.40 s" },
    ],
    femaleNormsNote: null,
  },
  t_test: {
    key: "t_test",
    label: "Agility T-Test (40 yd)",
    type: "cods",
    distanceM: 36.576,
    splitMarksM: [9.144, 13.716, 22.86, 27.432, 36.576],
    notes: "Pauole et al. (2000) college/adult norms. Pre-planned CODS, not reactive agility.",
    maleNormsSec: [
      { tier: "Excellent", rangeLabel: "<9.50 s" },
      { tier: "Good", rangeLabel: "9.50–10.50 s" },
      { tier: "Average", rangeLabel: "10.51–11.50 s" },
      { tier: "Poor", rangeLabel: ">11.50 s" },
    ],
    femaleNormsSec: [
      { tier: "Excellent", rangeLabel: "<10.50 s" },
      { tier: "Good", rangeLabel: "10.50–11.50 s" },
      { tier: "Average", rangeLabel: "11.51–12.50 s" },
      { tier: "Poor", rangeLabel: ">12.50 s" },
    ],
    femaleNormsNote: null,
  },
};

/**
 * Sub-frame linear interpolation for virtual dual-gate crossing time.
 * Supports both left-to-right and right-to-left gate crossings; returns null if x1 === x0 or gateX is outside [x0, x1].
 */
export function interpolateGateCrossing(
  x0: number,
  t0: number,
  x1: number,
  t1: number,
  gateX: number
): number | null {
  if (
    !Number.isFinite(x0) ||
    !Number.isFinite(t0) ||
    !Number.isFinite(x1) ||
    !Number.isFinite(t1) ||
    !Number.isFinite(gateX)
  ) {
    return null;
  }
  const dx = x1 - x0;
  if (Math.abs(dx) < 1e-9) return null;
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  if (gateX < minX || gateX > maxX) return null;
  return t0 + ((gateX - x0) / dx) * (t1 - t0);
}

export interface SprintCrossingPoint {
  distanceM: number;
  timeSec: number;
}

export interface SprintAnalysisInput {
  drill: SprintDrillKey;
  crossings: readonly SprintCrossingPoint[];
  fps?: number;
  /** Individual ground footstrike timestamps (s) for step cadence and stride calculation. */
  stepEventsSec?: readonly number[];
  /** Individual measured ground contact times (ms) for GCT calculation (valid only at >=120 fps). */
  contactTimesMs?: readonly number[];
}

export interface SprintSplit {
  distanceM: number;
  intervalDistanceM: number;
  timeSec: number;
  intervalSec: number;
  speedMs: number;
  speedKmh: number;
}

export interface SprintVelocityPoint {
  distanceM: number;
  timeSec: number;
  speedMs: number;
  accelMs2: number;
}

export interface SprintAnalysis {
  drill: SprintDrillKey;
  distanceM: number;
  fps: number | null;
  totalSec: number;
  splits: SprintSplit[];
  peakSpeedMs: number;
  peakSpeedKmh: number;
  /** Interval acceleration delta-v / delta-t (m/s^2) — avoids naive 2d/t^2 inflation. */
  maxAccelMs2: number;
  /** Full stride length = 2 * step length (m). */
  avgStrideLengthM: number | null;
  avgStepLengthM: number | null;
  /** Cadence in steps per second (Hz; SPM / 60). */
  cadenceSps: number | null;
  cadenceSpm: number | null;
  avgGctMs: number | null;
  gctConfidenceWarning: string | null;
  velocityCurve: SprintVelocityPoint[];
  warnings: string[];
}

/**
 * Analyzes virtual gate crossings, computing splits, peak speed, interval acceleration (dv/dt),
 * step cadence (Hz), full stride length (2 x step length), and FPS-gated GCT confidence warnings.
 */
export function analyzeSprintCrossings(input: SprintAnalysisInput): SprintAnalysis {
  const spec = SPRINT_DRILL_SPECS[input.drill];
  const warnings: string[] = [];
  const fps = isPositiveFinite(input.fps) ? input.fps : null;

  const gctLowConfidence = fps === null || fps < 120;
  const gctConfidenceWarning = gctLowConfidence
    ? `Capture FPS (${fps !== null ? `${fps} fps` : "unknown"}) is below 120 fps — 30/60 fps cannot reliably measure 80–135 ms sprint GCT (16.7–33.3 ms quantization per edge). Record at 120–240 fps.`
    : null;

  if (gctLowConfidence) {
    warnings.push(
      `Sub-frame split timing at ${fps !== null ? `${fps} fps` : "unknown fps"} carries frame-step quantization (at 10 m/s: 30 fps = 33.3 cm/frame, 60 fps = 16.7 cm/frame, 240 fps = 4.17 cm/frame).`
    );
  }

  const validCrossings = input.crossings
    .filter((c) => Number.isFinite(c.distanceM) && c.distanceM >= 0 && Number.isFinite(c.timeSec))
    .sort((a, b) => a.distanceM - b.distanceM || a.timeSec - b.timeSec);

  if (validCrossings.length === 0) {
    warnings.push("No gate crossings recorded.");
    return {
      drill: input.drill,
      distanceM: spec.distanceM,
      fps,
      totalSec: 0,
      splits: [],
      peakSpeedMs: 0,
      peakSpeedKmh: 0,
      maxAccelMs2: 0,
      avgStrideLengthM: null,
      avgStepLengthM: null,
      cadenceSps: null,
      cadenceSpm: null,
      avgGctMs: null,
      gctConfidenceWarning,
      velocityCurve: [],
      warnings,
    };
  }

  // Ensure a zero-origin reference point
  const hasOrigin = validCrossings[0]?.distanceM === 0;
  const originTime = hasOrigin ? (validCrossings[0]?.timeSec ?? 0) : (validCrossings[0]?.timeSec ?? 0);
  const normalized: SprintCrossingPoint[] = hasOrigin
    ? validCrossings.map((c) => ({ distanceM: c.distanceM, timeSec: c.timeSec - originTime }))
    : [{ distanceM: 0, timeSec: 0 }, ...validCrossings.map((c) => ({ distanceM: c.distanceM, timeSec: c.timeSec - originTime }))];

  const splits: SprintSplit[] = [];
  const velocityCurve: SprintVelocityPoint[] = [{ distanceM: 0, timeSec: 0, speedMs: 0, accelMs2: 0 }];
  let prevDist = 0;
  let prevTime = 0;
  let prevSpeed = 0;
  let peakSpeedMs = 0;
  let maxAccelMs2 = 0;

  for (let i = 1; i < normalized.length; i++) {
    const pt = normalized[i];
    if (!pt) continue;
    const dd = pt.distanceM - prevDist;
    const dt = pt.timeSec - prevTime;
    if (dd <= 0 || dt <= 1e-4) continue;

    const speedMs = dd / dt;
    // Interval acceleration dv/dt (matches published 0–5 m avg accel 3.8–5.5 m/s^2, avoids 2d/t^2 inflation)
    const accelMs2 = (speedMs - prevSpeed) / dt;

    splits.push({
      distanceM: roundTo(pt.distanceM, 3),
      intervalDistanceM: roundTo(dd, 3),
      timeSec: roundTo(pt.timeSec, 3),
      intervalSec: roundTo(dt, 3),
      speedMs: roundTo(speedMs, 2),
      speedKmh: roundTo(speedMs * 3.6, 1),
    });

    velocityCurve.push({
      distanceM: roundTo(pt.distanceM, 3),
      timeSec: roundTo(pt.timeSec, 3),
      speedMs: roundTo(speedMs, 2),
      accelMs2: roundTo(accelMs2, 2),
    });

    if (speedMs > peakSpeedMs) peakSpeedMs = speedMs;
    if (accelMs2 > maxAccelMs2) maxAccelMs2 = accelMs2;

    prevDist = pt.distanceM;
    prevTime = pt.timeSec;
    prevSpeed = speedMs;
  }

  const totalSec = splits.length > 0 ? (splits[splits.length - 1]?.timeSec ?? 0) : 0;
  const totalDist = splits.length > 0 ? (splits[splits.length - 1]?.distanceM ?? spec.distanceM) : spec.distanceM;
  const meanRunSpeed = totalSec > 0 ? totalDist / totalSec : 0;

  // Step cadence (Hz = steps/s) and stride length (1 full stride = 2 steps!)
  let cadenceSps: number | null = null;
  let cadenceSpm: number | null = null;
  let avgStepLengthM: number | null = null;
  let avgStrideLengthM: number | null = null;

  const validSteps = (input.stepEventsSec ?? [])
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  if (validSteps.length >= 2) {
    const first = validSteps[0]!;
    const last = validSteps[validSteps.length - 1]!;
    const span = last - first;
    if (span > 0.05) {
      const rawCadence = (validSteps.length - 1) / span;
      if (Number.isFinite(rawCadence) && rawCadence > 0) {
        cadenceSps = roundTo(rawCadence, 2);
        cadenceSpm = roundTo(rawCadence * 60, 0);
        if (spec.type === "linear" && meanRunSpeed > 0) {
          // Use peak/flying segment speed when available for closer top-speed step length
          const stepLen = meanRunSpeed / rawCadence;
          avgStepLengthM = roundTo(stepLen, 2);
          avgStrideLengthM = roundTo(stepLen * 2, 2);
        }
      }
    }
  }

  // Ground Contact Time (ms)
  let avgGctMs: number | null = null;
  const validGcts = (input.contactTimesMs ?? []).filter((g) => isPositiveFinite(g) && g < 600);
  if (validGcts.length > 0) {
    avgGctMs = roundTo(validGcts.reduce((s, g) => s + g, 0) / validGcts.length, 1);
  }

  return {
    drill: input.drill,
    distanceM: roundTo(totalDist, 3),
    fps,
    totalSec,
    splits,
    peakSpeedMs: roundTo(peakSpeedMs, 2),
    peakSpeedKmh: roundTo(peakSpeedMs * 3.6, 1),
    maxAccelMs2: roundTo(maxAccelMs2, 2),
    avgStrideLengthM,
    avgStepLengthM,
    cadenceSps,
    cadenceSpm,
    avgGctMs,
    gctConfidenceWarning,
    velocityCurve,
    warnings,
  };
}

export interface CalibratedSprintDemo {
  input: SprintAnalysisInput;
  analysis: SprintAnalysis;
}

/**
 * Generates a realistic collegiate/team-sport sprint or CODS demo grounded in Slice 5c norms.
 */
export function buildCalibratedSprintDemo(
  drill: SprintDrillKey = "30m"
): CalibratedSprintDemo {
  let input: SprintAnalysisInput;

  switch (drill) {
    case "10m":
      input = {
        drill,
        fps: 120,
        crossings: [
          { distanceM: 0, timeSec: 0 },
          { distanceM: 5, timeSec: 1.02 },
          { distanceM: 10, timeSec: 1.71 },
        ],
        stepEventsSec: [0.22, 0.49, 0.74, 0.99, 1.23, 1.47, 1.71],
        contactTimesMs: [148, 134, 126, 121],
      };
      break;
    case "20m":
      input = {
        drill,
        fps: 120,
        crossings: [
          { distanceM: 0, timeSec: 0 },
          { distanceM: 5, timeSec: 1.02 },
          { distanceM: 10, timeSec: 1.71 },
          { distanceM: 20, timeSec: 2.96 },
        ],
        stepEventsSec: [0.22, 0.49, 0.74, 0.99, 1.23, 1.47, 1.71, 1.95, 2.2, 2.45, 2.7, 2.95],
        contactTimesMs: [145, 132, 124, 118, 115],
      };
      break;
    case "30m":
      input = {
        drill,
        fps: 120,
        crossings: [
          { distanceM: 0, timeSec: 0 },
          { distanceM: 5, timeSec: 1.02 },
          { distanceM: 10, timeSec: 1.71 },
          { distanceM: 20, timeSec: 2.96 },
          { distanceM: 30, timeSec: 4.03 },
        ],
        stepEventsSec: [
          0.22, 0.49, 0.74, 0.99, 1.23, 1.47, 1.71, 1.95, 2.2, 2.44, 2.68, 2.92, 3.16, 3.4, 3.63, 3.86,
        ],
        contactTimesMs: [138, 126, 119, 115, 112],
      };
      break;
    case "5-0-5":
      input = {
        drill,
        fps: 120,
        crossings: [
          { distanceM: 0, timeSec: 0 },
          { distanceM: 5, timeSec: 1.18 },
          { distanceM: 10, timeSec: 2.42 },
        ],
      };
      break;
    case "pro_agility":
      input = {
        drill,
        fps: 120,
        crossings: [
          { distanceM: 0, timeSec: 0 },
          { distanceM: 4.572, timeSec: 1.12 },
          { distanceM: 13.716, timeSec: 3.24 },
          { distanceM: 18.288, timeSec: 4.38 },
        ],
      };
      break;
    case "t_test":
      input = {
        drill,
        fps: 120,
        crossings: [
          { distanceM: 0, timeSec: 0 },
          { distanceM: 9.144, timeSec: 2.02 },
          { distanceM: 13.716, timeSec: 3.5 },
          { distanceM: 22.86, timeSec: 6.12 },
          { distanceM: 27.432, timeSec: 7.64 },
          { distanceM: 36.576, timeSec: 10.05 },
        ],
      };
      break;
  }

  return {
    input,
    analysis: analyzeSprintCrossings(input),
  };
}
