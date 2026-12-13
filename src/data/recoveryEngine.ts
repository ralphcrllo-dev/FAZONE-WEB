// Recovery Readiness, Sleep Cycle Optimizer & Filipino-Accessible Nutrition Engine

import type { JointZoneId } from "../db/fazoneDb";

export interface JointZoneMeta {
  id: JointZoneId;
  label: string;
  shortLabel: string;
  bodySide: "front" | "back" | "both";
  tendonRisk: "patellar" | "achilles" | "general";
}

export const JOINT_ZONES: readonly JointZoneMeta[] = [
  { id: "quads", label: "Quadriceps", shortLabel: "Quads", bodySide: "front", tendonRisk: "general" },
  { id: "knees", label: "Knees / Patellar", shortLabel: "Knees", bodySide: "front", tendonRisk: "patellar" },
  { id: "hips", label: "Glutes & Hips", shortLabel: "Hips", bodySide: "both", tendonRisk: "general" },
  { id: "hamstrings", label: "Hamstrings", shortLabel: "Hamstrings", bodySide: "back", tendonRisk: "general" },
  { id: "achilles", label: "Achilles & Calves", shortLabel: "Achilles", bodySide: "back", tendonRisk: "achilles" },
  { id: "ankles", label: "Ankles & Shins", shortLabel: "Ankles", bodySide: "front", tendonRisk: "achilles" },
  { id: "lower_back", label: "Lower Back", shortLabel: "Back", bodySide: "back", tendonRisk: "general" },
] as const;

export interface ReadinessResult {
  score: number;
  tendonStatus: "green" | "amber" | "red";
  maxSoreness: number;
  maxZoneLabel: string;
  patellarFlag: boolean;
  achillesFlag: boolean;
  headline: string;
  recommendations: string[];
}

export function computeReadinessScore(params: {
  sleepHours: number;
  sleepQuality: 1 | 2 | 3 | 4 | 5;
  hydrationLiters: number;
  sorenessMap: Record<JointZoneId, number>;
}): ReadinessResult {
  const sleepScore = Math.min(45, Math.max(8, (params.sleepHours / 8.5) * 32 + params.sleepQuality * 2.6));
  const hydrationScore = Math.min(15, Math.max(3, (params.hydrationLiters / 2.8) * 15));

  const entries = Object.entries(params.sorenessMap) as [JointZoneId, number][];
  let maxSoreness = 0;
  let maxZone: JointZoneId = "knees";
  let sumSoreness = 0;

  for (const [zone, val] of entries) {
    const clean = Math.max(0, Math.min(10, Number(val) || 0));
    sumSoreness += clean;
    if (clean > maxSoreness) {
      maxSoreness = clean;
      maxZone = zone;
    }
  }

  const patellarScore = params.sorenessMap.knees ?? 0;
  const achillesScore = Math.max(params.sorenessMap.achilles ?? 0, params.sorenessMap.ankles ?? 0);
  const patellarFlag = patellarScore >= 3;
  const achillesFlag = achillesScore >= 3;

  const sorenessPenalty = maxSoreness * 3.1 + Math.max(0, sumSoreness - maxSoreness) * 0.8;
  const jointScore = Math.max(4, 40 - sorenessPenalty);
  const score = Math.round(Math.min(100, Math.max(20, sleepScore + hydrationScore + jointScore)));

  let tendonStatus: "green" | "amber" | "red" = "green";
  if (maxSoreness >= 6 || patellarScore >= 5 || achillesScore >= 5 || params.sleepHours < 5.5) {
    tendonStatus = "red";
  } else if (maxSoreness >= 3 || patellarFlag || achillesFlag || params.sleepHours < 7) {
    tendonStatus = "amber";
  }

  const zoneMeta = JOINT_ZONES.find((z) => z.id === maxZone);
  const maxZoneLabel = maxSoreness > 0 ? `${zoneMeta?.label ?? maxZone} (${maxSoreness}/10)` : "No joint hotspot";

  const recommendations: string[] = [];
  if (tendonStatus === "red") {
    recommendations.push("High joint load flagged: swap jumping drills to Spanish squat or soleus isometric holds today.");
  } else if (tendonStatus === "amber") {
    recommendations.push("Moderate soreness detected: keep ground contacts crisp under RPE 7.5 and add 5-min extra warm-up.");
  } else {
    recommendations.push("Clear green light for max-intent explosive drive and full prescribed plyo contacts.");
  }

  if (params.sleepHours < 7.5) {
    recommendations.push("Add a 20-minute early-afternoon nap before evening practice to protect CNS snap.");
  }
  if (params.hydrationLiters < 2.5) {
    recommendations.push("Drink 500 ml water + pinch of sea salt 60 min before training to stop cramping.");
  }

  const headline =
    tendonStatus === "red"
      ? "Isometric Deload Recommended"
      : tendonStatus === "amber"
        ? "Controlled Volume + Tendon Care"
        : "Peak Neuromuscular Readiness";

  return {
    score,
    tendonStatus,
    maxSoreness,
    maxZoneLabel,
    patellarFlag,
    achillesFlag,
    headline,
    recommendations,
  };
}

export interface SleepCycleSuggestion {
  wakeTimeLabel: string;
  bedtime5Cycles: string;
  bedtime6Cycles: string;
  windDownStart: string;
  caffeineCutoff: string;
}

function formatClockMinutes(totalMinutes: number): string {
  const norm = ((totalMinutes % 1440) + 1440) % 1440;
  const hrs24 = Math.floor(norm / 60);
  const mins = norm % 60;
  const period = hrs24 >= 12 ? "PM" : "AM";
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${hrs12}:${String(mins).padStart(2, "0")} ${period}`;
}

export function computeSleepCycles(wakeTimeHHMM: string): SleepCycleSuggestion {
  const match = /^(\d{1,2}):(\d{2})$/.exec(wakeTimeHHMM.trim());
  const h = match ? Math.min(23, Math.max(0, Number(match[1]))) : 6;
  const m = match ? Math.min(59, Math.max(0, Number(match[2]))) : 30;
  const wakeTotal = h * 60 + m;

  // 5 cycles = 450 min + 15 min sleep latency; 6 cycles = 540 min + 15 min sleep latency
  return {
    wakeTimeLabel: formatClockMinutes(wakeTotal),
    bedtime5Cycles: formatClockMinutes(wakeTotal - 465),
    bedtime6Cycles: formatClockMinutes(wakeTotal - 555),
    windDownStart: formatClockMinutes(wakeTotal - 465 - 45),
    caffeineCutoff: formatClockMinutes(wakeTotal - 465 - 480),
  };
}

export const SLEEP_HABIT_CHECKLIST = [
  { id: "habit_screens", label: "Screens & bright LEDs dimmed 45 min before bed" },
  { id: "habit_magnesium", label: "Cool shower or calf stretch before lying down" },
  { id: "habit_caffeine", label: "Zero coffee, cobra/energy drinks, or soda after 2:00 PM" },
  { id: "habit_hydration", label: "Finish main fluids 60 min pre-sleep to prevent wake-ups" },
] as const;

export type TrainingDayType = "jump" | "conditioning" | "rest";

export interface NutritionPlan {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  waterLiters: number;
  electrolyteMg: number;
  dayTypeLabel: string;
  meals: {
    slot: string;
    title: string;
    detail: string;
  }[];
}

export function computeDailyNutritionPlan(params: {
  weightKg: number;
  heightCm: number;
  age: number;
  dayType: TrainingDayType;
}): NutritionPlan {
  const w = Math.max(25, Math.min(180, params.weightKg || 68));
  const h = Math.max(110, Math.min(230, params.heightCm || 175));
  const age = Math.max(8, Math.min(80, params.age || 18));

  // Mifflin-St Jeor athletic baseline adjusted for youth/adult jump volume
  const bmr = 10 * w + 6.25 * h - 5 * age + 5;
  const activityFactor = params.dayType === "jump" ? 1.62 : params.dayType === "conditioning" ? 1.55 : 1.38;
  const calories = Math.round((bmr * activityFactor) / 25) * 25;

  const proteinGrams = Math.round(w * 2.0);
  const carbMultiplier = params.dayType === "jump" ? 4.6 : params.dayType === "conditioning" ? 4.2 : 3.0;
  const carbsGrams = Math.round(w * carbMultiplier);
  const remainingKcal = Math.max(350, calories - proteinGrams * 4 - carbsGrams * 4);
  const fatsGrams = Math.round(remainingKcal / 9);

  const baseWater = Math.round((w * (params.dayType === "rest" ? 0.036 : 0.045)) * 10) / 10;
  const waterLiters = Math.max(1.8, Math.min(4.8, baseWater));
  const electrolyteMg = params.dayType === "rest" ? 400 : 800;

  const dayTypeLabel =
    params.dayType === "jump"
      ? "Explosive Jump & Strength Day (High Glycogen)"
      : params.dayType === "conditioning"
        ? "Court Conditioning Day (Moderate-High Carbs)"
        : "Recovery & Tendon Repair Day (Steady Protein)";

  const meals = [
    {
      slot: "Pre-Jump (60-90 min before)",
      title: "2 Saba Bananas + 1 Tbsp Peanut Butter or Pandesal",
      detail: "Fast glycogen (~45g carbs) plus 500 ml water + pinch of salt for clean takeoff snap.",
    },
    {
      slot: "Post-Workout (Within 60 min)",
      title: "Grilled Chicken Breast / Tokwa + 1.5-2 Cups Steamed Rice + Veggies",
      detail: `Delivers ~${Math.round(proteinGrams * 0.32)}g lean protein + ${Math.round(carbsGrams * 0.35)}g rice carbs to reload legs.`,
    },
    {
      slot: "Dinner & Tendon Collagen",
      title: "Tinola / Bangus Sinigang / Chicken Bone Soup + Eggs",
      detail: "Rich broth glycine + citrus Vitamin C supports patellar and Achilles collagen remodeling overnight.",
    },
    {
      slot: "Evening Recovery Snack",
      title: "Taho (light syrup) or Milk / Soy Drink + Oats",
      detail: "Slow-digesting overnight amino acids for muscle repair while you hit 5-6 sleep cycles.",
    },
  ];

  return {
    calories,
    proteinGrams,
    carbsGrams,
    fatsGrams,
    waterLiters,
    electrolyteMg,
    dayTypeLabel,
    meals,
  };
}
