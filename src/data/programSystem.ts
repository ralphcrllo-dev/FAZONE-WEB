// FA Zone 3-Tier Vertical Jump Training Engine (60 Guided Days: Beginner, Intermediate & Advanced)
// Fixes GymVerse week-transition crashes, rigid smart-weights, and missing Intermediate/Advanced levels.

import type { AthleteTier, EquipmentTrack, JumpProtocol } from "../../shared/catalog";
import type { JointZoneId, JumpMeasurementRecord, WeightUnit } from "../db/fazoneDb";
import { EXERCISES, getExerciseSafe, type ExerciseCategory, type ExerciseSpec } from "./exercises";

export interface TierOverview {
  id: AthleteTier;
  badge: string;
  title: string;
  subtitle: string;
  targetAudience: string;
  weeklyContacts: string;
  weeksLabel: string;
}

export const TIER_OVERVIEWS: Record<AthleteTier, TierOverview> = {
  beginner: {
    id: "beginner",
    badge: "Tier 1",
    title: "Jump Foundation",
    subtitle: "Landing Absorption, Tendon Armor & Clean Takeoff",
    targetAudience: "Athletes building clean deceleration, single-leg balance, and controlled approach mechanics.",
    weeklyContacts: "35-55 contacts / wk",
    weeksLabel: "4 Weeks · 5 Days/Wk",
  },
  intermediate: {
    id: "intermediate",
    badge: "Tier 2",
    title: "Force & Elastic Power",
    subtitle: "Strength-to-Jump Contrast & Penultimate Conversion",
    targetAudience: "Lifters and hoopers converting gym strength into faster vertical takeoff impulse.",
    weeklyContacts: "60-85 contacts / wk",
    weeksLabel: "4 Weeks · 5 Days/Wk",
  },
  advanced: {
    id: "advanced",
    badge: "Tier 3",
    title: "Peak Flight & Reactive RSI",
    subtitle: "Sub-200 ms Depth Rebounds, French Contrast & Taper",
    targetAudience: "High-output jumpers dialing reactive Achilles stiffness and peak rim-attack timing.",
    weeklyContacts: "70-100 contacts / wk",
    weeksLabel: "4 Weeks · 5 Days/Wk",
  },
};

export const EQUIPMENT_TRACK_LABELS: Record<EquipmentTrack, { label: string; shortLabel: string }> = {
  court_bodyweight: { label: "Court & Bodyweight", shortLabel: "Court" },
  home_dumbbell: { label: "Home Dumbbells & Box", shortLabel: "Home DB" },
  full_gym: { label: "Full Gym Barbell / Trap-Bar", shortLabel: "Full Gym" },
};

export interface DayExerciseTemplate {
  exerciseId: string;
  defaultLevel: 1 | 2 | 3;
  setsOverride?: number;
}

export interface DayTemplate {
  tier: AthleteTier;
  week: 1 | 2 | 3 | 4;
  day: 1 | 2 | 3 | 4 | 5;
  title: string;
  focusSubtitle: string;
  isRecoveryDay: boolean;
  items: DayExerciseTemplate[];
}

const WEEK_THEMES: Record<1 | 2 | 3 | 4, { phaseLabel: string; levelBump: 0 | 1; volumeScale: number }> = {
  1: { phaseLabel: "Week 1/4 · Mechanics & Tendon Armor", levelBump: 0, volumeScale: 1 },
  2: { phaseLabel: "Week 2/4 · Force & Elastic Build", levelBump: 0, volumeScale: 1.05 },
  3: { phaseLabel: "Week 3/4 · Max Output Overreach", levelBump: 1, volumeScale: 1.1 },
  4: { phaseLabel: "Week 4/4 · CNS Taper & Jump Re-Test", levelBump: 1, volumeScale: 0.75 },
};

const TIER_DAY_BLUEPRINTS: Record<
  AthleteTier,
  Record<1 | 2 | 3 | 4 | 5, { title: string; focusSubtitle: string; isRecoveryDay: boolean; exercises: [string, 1 | 2 | 3][] }>
> = {
  beginner: {
    1: {
      title: "Lower-Body Force & Snap Stick",
      focusSubtitle: "Absorb cleanly and build quad-glute force base",
      isRecoveryDay: false,
      exercises: [
        ["ex_couch_hip_flow", 1],
        ["ex_snap_down_stick", 1],
        ["ex_tempo_squat", 1],
        ["ex_rdl_hinge", 1],
        ["ex_calf_raise_heavy", 1],
        ["ex_deadbug_hollow", 1],
      ],
    },
    2: {
      title: "Ankle Spring & Approach Rhythm",
      focusSubtitle: "Teach crisp pogo bounce and 2-step penultimate gather",
      isRecoveryDay: false,
      exercises: [
        ["ex_tibialis_raise", 1],
        ["ex_ankling_pogo", 1],
        ["ex_penultimate_step", 1],
        ["ex_pause_cmj", 1],
        ["ex_broad_jump_stick", 1],
      ],
    },
    3: {
      title: "Tendon Flush, Core & Hip Reset",
      focusSubtitle: "Zero impact recovery flow so legs bounce back fresher",
      isRecoveryDay: true,
      exercises: [
        ["ex_spanish_squat_iso", 1],
        ["ex_achilles_iso_hold", 1],
        ["ex_hip_airplane_control", 1],
        ["ex_cossack_adductor", 1],
        ["ex_paloff_anti_rot", 1],
      ],
    },
    4: {
      title: "Single-Leg Balance & Court Brake",
      focusSubtitle: "Eliminate left-right asymmetry and decelerate safely",
      isRecoveryDay: false,
      exercises: [
        ["ex_sl_balance_stick", 1],
        ["ex_bulgarian_split", 1],
        ["ex_step_up_drive", 1],
        ["ex_shuttle_decel", 1],
        ["ex_soleus_bent_knee", 1],
      ],
    },
    5: {
      title: "Primer Contrast & Vertical Check",
      focusSubtitle: "Put strength into live rim touches and track Analyzer height",
      isRecoveryDay: false,
      exercises: [
        ["ex_line_hops_multi", 1],
        ["ex_seated_box_jump", 1],
        ["ex_approach_2ft", 1],
        ["ex_hip_thrust_drive", 1],
        ["ex_nordic_ham", 1],
      ],
    },
  },
  intermediate: {
    1: {
      title: "Force-Velocity & Contrast Drive",
      focusSubtitle: "Heavy lower-body force paired with fast takeoff intent",
      isRecoveryDay: false,
      exercises: [
        ["ex_couch_hip_flow", 2],
        ["ex_depth_drop_land", 2],
        ["ex_tempo_squat", 2],
        ["ex_trap_squat_drive", 2],
        ["ex_nordic_ham", 2],
        ["ex_calf_raise_heavy", 2],
      ],
    },
    2: {
      title: "Elastic Hurdles & 2-Foot Approach",
      focusSubtitle: "Drive fast ground contact under high horizontal speed",
      isRecoveryDay: false,
      exercises: [
        ["ex_ankling_pogo", 2],
        ["ex_hurdle_hop_series", 2],
        ["ex_penultimate_step", 2],
        ["ex_approach_2ft", 2],
        ["ex_repeat_tip_jump", 2],
      ],
    },
    3: {
      title: "Isometric Patellar & Hip Armor",
      focusSubtitle: "Heavy isometric analgesia, adductor glide, and core lock",
      isRecoveryDay: true,
      exercises: [
        ["ex_spanish_squat_iso", 2],
        ["ex_split_iso_hold", 2],
        ["ex_achilles_iso_hold", 2],
        ["ex_hip_airplane_control", 2],
        ["ex_paloff_anti_rot", 2],
      ],
    },
    4: {
      title: "Unilateral Drive & Lateral Bounds",
      focusSubtitle: "Build explosive 1-foot impulse and multi-planar brakes",
      isRecoveryDay: false,
      exercises: [
        ["ex_lateral_skate_bound", 2],
        ["ex_bulgarian_split", 2],
        ["ex_alternating_bound", 2],
        ["ex_rdl_hinge", 2],
        ["ex_soleus_bent_knee", 2],
        ["ex_shuttle_decel", 2],
      ],
    },
    5: {
      title: "1-Foot / 2-Foot Rim Attack & Check",
      focusSubtitle: "Express peak readiness with full 3-minute neural rest",
      isRecoveryDay: false,
      exercises: [
        ["ex_line_hops_multi", 2],
        ["ex_seated_box_jump", 2],
        ["ex_pause_cmj", 2],
        ["ex_approach_1ft", 2],
        ["ex_hip_thrust_drive", 2],
      ],
    },
  },
  advanced: {
    1: {
      title: "French Contrast PAP & Heavy Drive",
      focusSubtitle: "Post-activation potentiation clusters for elite force speed",
      isRecoveryDay: false,
      exercises: [
        ["ex_couch_hip_flow", 3],
        ["ex_french_contrast_cluster", 2],
        ["ex_tempo_squat", 3],
        ["ex_nordic_ham", 3],
        ["ex_calf_raise_heavy", 3],
        ["ex_deadbug_hollow", 3],
      ],
    },
    2: {
      title: "Sub-200ms Depth Drops & Reactive Flight",
      focusSubtitle: "Maximize RSI efficiency before rim conversion",
      isRecoveryDay: false,
      exercises: [
        ["ex_ankling_pogo", 3],
        ["ex_depth_jump_rsi", 2],
        ["ex_hurdle_hop_series", 3],
        ["ex_approach_2ft", 3],
        ["ex_repeat_tip_jump", 3],
      ],
    },
    3: {
      title: "High-Tension Tendon Iso & Torque Reset",
      focusSubtitle: "Maintain collagen stiffness while clearing CNS fatigue",
      isRecoveryDay: true,
      exercises: [
        ["ex_spanish_squat_iso", 3],
        ["ex_achilles_iso_hold", 3],
        ["ex_tibialis_raise", 3],
        ["ex_cossack_adductor", 3],
        ["ex_paloff_anti_rot", 3],
      ],
    },
    4: {
      title: "1-Foot Track Bounds & Multi-Cut Power",
      focusSubtitle: "Single-leg horizontal-to-vertical speed conversion",
      isRecoveryDay: false,
      exercises: [
        ["ex_alternating_bound", 3],
        ["ex_step_up_drive", 3],
        ["ex_lateral_skate_bound", 3],
        ["ex_rdl_hinge", 3],
        ["ex_shuttle_decel", 3],
        ["ex_soleus_bent_knee", 3],
      ],
    },
    5: {
      title: "Peak Rim Attack & Analyzer PR Test",
      focusSubtitle: "Low-fatigue max-ceiling testing day for vertical & RSI",
      isRecoveryDay: false,
      exercises: [
        ["ex_trap_squat_drive", 3],
        ["ex_pause_cmj", 3],
        ["ex_approach_1ft", 3],
        ["ex_seated_box_jump", 3],
        ["ex_hip_thrust_drive", 3],
      ],
    },
  },
};

export function getDayTemplate(
  tier: AthleteTier,
  week: 1 | 2 | 3 | 4,
  day: 1 | 2 | 3 | 4 | 5
): DayTemplate {
  const bp = TIER_DAY_BLUEPRINTS[tier][day];
  const weekTheme = WEEK_THEMES[week];

  let title = bp.title;
  let focusSubtitle = bp.focusSubtitle;
  if (week === 4 && day === 5) {
    title = "Week 4 Peak Vertical & RSI Re-Test";
    focusSubtitle = "Compare matching Jump Protocol tests in Analyzer after 4-day CNS taper";
  } else if (week === 4) {
    focusSubtitle = `Taper intensity high, volume -25% · ${bp.focusSubtitle}`;
  }

  const items: DayExerciseTemplate[] = bp.exercises.map(([exerciseId, baseLvl]) => {
    const bumped = Math.min(3, Math.max(1, baseLvl + weekTheme.levelBump)) as 1 | 2 | 3;
    const spec = getExerciseSafe(exerciseId);
    const baseSets = spec.levels[bumped].sets;
    const setsOverride =
      week === 4
        ? Math.max(2, Math.round(baseSets * weekTheme.volumeScale))
        : week === 3 && spec.category !== "mobility_core"
          ? Math.min(5, baseSets)
          : baseSets;

    return {
      exerciseId,
      defaultLevel: week === 4 && !bp.isRecoveryDay ? (Math.max(1, baseLvl) as 1 | 2 | 3) : bumped,
      setsOverride,
    };
  });

  return {
    tier,
    week,
    day,
    title,
    focusSubtitle,
    isRecoveryDay: bp.isRecoveryDay,
    items,
  };
}

export interface ResolvedWorkoutItem {
  slotIndex: number;
  exercise: ExerciseSpec;
  variantTitle: string;
  variantSetup: string;
  level: 1 | 2 | 3;
  sets: number;
  repTarget: string;
  defaultReps: number;
  restSec: number;
  rpeTarget: number;
  defaultLoadKg: number;
  contactsTotal: number;
  swappedFromId: string | null;
  painSwapped: boolean;
  painReason: string | null;
}

export interface ResolvedDayPlan {
  tier: AthleteTier;
  week: 1 | 2 | 3 | 4;
  day: 1 | 2 | 3 | 4 | 5;
  phaseLabel: string;
  dayTitle: string;
  focusSubtitle: string;
  isRecoveryDay: boolean;
  estimatedMinutes: number;
  totalContacts: number;
  gameDayAdjusted: boolean;
  painAutoSwapsCount: number;
  items: ResolvedWorkoutItem[];
}

export function applyGameDayModulation(
  items: ResolvedWorkoutItem[],
  isGameDay: boolean
): ResolvedWorkoutItem[] {
  if (!isGameDay) return items;
  return items.map((item) => {
    if (item.exercise.id === "ex_depth_jump_rsi" || item.exercise.id === "ex_french_contrast_cluster") {
      const replacement = getExerciseSafe("ex_spanish_squat_iso");
      const lvl = replacement.levels[item.level];
      return {
        ...item,
        exercise: replacement,
        variantTitle: replacement.equipmentVariants.court_bodyweight.title,
        variantSetup: replacement.equipmentVariants.court_bodyweight.setup,
        sets: 2,
        repTarget: lvl.repTarget,
        defaultReps: lvl.defaultReps,
        restSec: 60,
        rpeTarget: 6.5,
        contactsTotal: 0,
        swappedFromId: item.exercise.id,
        painReason: "Game-Day CNS & tendon protection swap",
      };
    }
    if (item.exercise.category === "plyo" || item.exercise.category === "contrast") {
      const reducedSets = Math.max(1, Math.round(item.sets * 0.6));
      const perSetContacts = item.sets > 0 ? Math.round(item.contactsTotal / item.sets) : 0;
      return {
        ...item,
        sets: reducedSets,
        contactsTotal: reducedSets * perSetContacts,
      };
    }
    if (item.exercise.category === "strength" || item.exercise.category === "unilateral") {
      return {
        ...item,
        sets: Math.max(2, item.sets - 1),
      };
    }
    return item;
  });
}

export function resolveDayWorkout(params: {
  tier: AthleteTier;
  equipmentTrack: EquipmentTrack;
  week: 1 | 2 | 3 | 4;
  day: 1 | 2 | 3 | 4 | 5;
  sorenessMap?: Partial<Record<JointZoneId, number>>;
  customSwaps?: Record<string, string>;
  recallLevels?: Record<string, 1 | 2 | 3>;
  gameDayActive?: boolean;
}): ResolvedDayPlan {
  const template = getDayTemplate(params.tier, params.week, params.day);
  const weekTheme = WEEK_THEMES[params.week];
  const kneePain = Number(params.sorenessMap?.knees ?? 0);
  const achillesPain = Math.max(
    Number(params.sorenessMap?.achilles ?? 0),
    Number(params.sorenessMap?.ankles ?? 0)
  );

  let painAutoSwapsCount = 0;

  let resolvedItems: ResolvedWorkoutItem[] = template.items.map((slot, idx) => {
    let activeId = params.customSwaps?.[slot.exerciseId] ?? slot.exerciseId;
    let swappedFromId: string | null = activeId !== slot.exerciseId ? slot.exerciseId : null;
    let painSwapped = false;
    let painReason: string | null = null;

    const initialSpec = getExerciseSafe(activeId);
    if (kneePain >= 3 && initialSpec.painSwaps.patellar && initialSpec.painSwaps.patellar !== activeId) {
      swappedFromId = activeId;
      activeId = initialSpec.painSwaps.patellar;
      painSwapped = true;
      painReason = `Patellar soreness ${kneePain}/10 -> Isometric swap`;
      painAutoSwapsCount += 1;
    } else if (achillesPain >= 3 && initialSpec.painSwaps.achilles && initialSpec.painSwaps.achilles !== activeId) {
      swappedFromId = activeId;
      activeId = initialSpec.painSwaps.achilles;
      painSwapped = true;
      painReason = `Achilles soreness ${achillesPain}/10 -> Tendon swap`;
      painAutoSwapsCount += 1;
    }

    const spec = getExerciseSafe(activeId);
    const level = params.recallLevels?.[spec.id] ?? slot.defaultLevel;
    const lvSpec = spec.levels[level];
    const sets = slot.setsOverride ?? lvSpec.sets;
    const eqInfo = spec.equipmentVariants[params.equipmentTrack] ?? spec.equipmentVariants.court_bodyweight;
    const contactsTotal = lvSpec.contactsPerSet * sets;

    return {
      slotIndex: idx,
      exercise: spec,
      variantTitle: eqInfo.title,
      variantSetup: eqInfo.setup,
      level,
      sets,
      repTarget: lvSpec.repTarget,
      defaultReps: lvSpec.defaultReps,
      restSec: lvSpec.restSec,
      rpeTarget: lvSpec.rpeTarget,
      defaultLoadKg: spec.defaultLoadKg[params.equipmentTrack] ?? 0,
      contactsTotal,
      swappedFromId,
      painSwapped,
      painReason,
    };
  });

  if (params.gameDayActive) {
    resolvedItems = applyGameDayModulation(resolvedItems, true);
  }

  const totalContacts = resolvedItems.reduce((acc, item) => acc + item.contactsTotal, 0);
  const totalWorkMin = Math.round(
    resolvedItems.reduce((acc, item) => acc + item.sets * (0.5 + item.restSec / 60), 6)
  );

  return {
    tier: params.tier,
    week: params.week,
    day: params.day,
    phaseLabel: weekTheme.phaseLabel,
    dayTitle: template.title,
    focusSubtitle: template.focusSubtitle,
    isRecoveryDay: template.isRecoveryDay,
    estimatedMinutes: Math.max(20, Math.min(75, totalWorkMin)),
    totalContacts,
    gameDayAdjusted: Boolean(params.gameDayActive),
    painAutoSwapsCount,
    items: resolvedItems,
  };
}

/**
 * Pure deterministic week rollover: avoids GymVerse Week 1 -> Week 2 crash bugs.
 */
export function advanceWorkoutDay(input: {
  tier: AthleteTier;
  currentWeek: 1 | 2 | 3 | 4;
  currentDay: 1 | 2 | 3 | 4 | 5;
  completedDayKeys: string[];
}): {
  completedKey: string;
  completedDayKeys: string[];
  nextWeek: 1 | 2 | 3 | 4;
  nextDay: 1 | 2 | 3 | 4 | 5;
  cycleCompleted: boolean;
} {
  const completedKey = `${input.tier}-w${input.currentWeek}-d${input.currentDay}`;
  const updatedKeys = input.completedDayKeys.includes(completedKey)
    ? input.completedDayKeys
    : [...input.completedDayKeys, completedKey];

  if (input.currentDay < 5) {
    return {
      completedKey,
      completedDayKeys: updatedKeys,
      nextWeek: input.currentWeek,
      nextDay: (input.currentDay + 1) as 1 | 2 | 3 | 4 | 5,
      cycleCompleted: false,
    };
  }

  if (input.currentWeek < 4) {
    return {
      completedKey,
      completedDayKeys: updatedKeys,
      nextWeek: (input.currentWeek + 1) as 1 | 2 | 3 | 4,
      nextDay: 1,
      cycleCompleted: false,
    };
  }

  return {
    completedKey,
    completedDayKeys: updatedKeys,
    nextWeek: 4,
    nextDay: 5,
    cycleCompleted: true,
  };
}

export function suggestNextLoad(params: {
  previousLoadKg: number;
  lastRpe: number;
  category: ExerciseCategory;
  weightUnit: WeightUnit;
}): {
  suggestedLoadKg: number;
  repDelta: number;
  hint: string;
} {
  const cleanKg = Math.max(0, params.previousLoadKg);
  const stepKg = params.weightUnit === "lb" ? 2.3 : 2.5;

  if (params.lastRpe <= 7) {
    if (cleanKg > 0 && (params.category === "strength" || params.category === "unilateral" || params.category === "contrast")) {
      const next = Math.round((cleanKg + stepKg) * 10) / 10;
      const disp = params.weightUnit === "lb" ? `+5 lb` : `+2.5 kg`;
      return {
        suggestedLoadKg: next,
        repDelta: 0,
        hint: `RPE ${params.lastRpe} felt crisp -> Suggest ${disp} next set (1-tap override)`,
      };
    }
    return {
      suggestedLoadKg: cleanKg,
      repDelta: 1,
      hint: `RPE ${params.lastRpe} controlled -> Ready for +1 crisp rep or level up`,
    };
  }

  if (params.lastRpe >= 9.5) {
    const dropped = cleanKg > stepKg ? Math.round((cleanKg - stepKg) * 10) / 10 : cleanKg;
    return {
      suggestedLoadKg: dropped,
      repDelta: 0,
      hint: `RPE ${params.lastRpe} near max -> Hold speed or trim load slightly`,
    };
  }

  return {
    suggestedLoadKg: cleanKg,
    repDelta: 0,
    hint: `On target (RPE ${params.lastRpe}) -> Repeat clean velocity next set`,
  };
}

export const PROTOCOL_LABELS: Record<JumpProtocol, { label: string; shortLabel: string }> = {
  cmj: { label: "Countermovement Jump (CMJ)", shortLabel: "CMJ" },
  approach_2ft: { label: "2-Foot Approach Jump", shortLabel: "2-Ft Approach" },
  approach_1ft: { label: "1-Foot Speed Approach", shortLabel: "1-Ft Approach" },
  drop_rsi: { label: "Drop Jump Reactive (RSI)", shortLabel: "Drop RSI" },
};

export function filterMeasurementsByProtocol(
  measurements: JumpMeasurementRecord[],
  protocol: JumpProtocol
): JumpMeasurementRecord[] {
  return measurements
    .filter((m) => m.protocol === protocol)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export interface MomentumBar {
  id: string;
  label: string;
  valueCm: number;
  heightPct: number;
  isRecentOrPr: boolean;
  isMeasured: boolean;
}

export function buildMomentumBars(
  measurements: JumpMeasurementRecord[],
  count = 8
): MomentumBar[] {
  const recent = measurements.slice(-count);
  if (recent.length === 0) {
    return Array.from({ length: count }, (_, idx) => ({
      id: `empty-${idx}`,
      label: `T${idx + 1}`,
      valueCm: 0,
      heightPct: 22 + idx * 5,
      isRecentOrPr: idx >= count - 2,
      isMeasured: false,
    }));
  }

  const maxCm = Math.max(...recent.map((r) => r.heightCm), 30);
  const minCm = Math.min(...recent.map((r) => r.heightCm), maxCm * 0.65);
  const spread = Math.max(8, maxCm - minCm);

  const padded: (JumpMeasurementRecord | null)[] = [
    ...Array.from({ length: Math.max(0, count - recent.length) }, () => null),
    ...recent,
  ];

  return padded.map((entry, idx) => {
    if (!entry) {
      return {
        id: `pad-${idx}`,
        label: "-",
        valueCm: 0,
        heightPct: 18,
        isRecentOrPr: false,
        isMeasured: false,
      };
    }
    const norm = (entry.heightCm - minCm + spread * 0.25) / (spread * 1.25);
    const heightPct = Math.round(Math.min(100, Math.max(26, norm * 100)));
    const isPr = entry.heightCm >= maxCm - 0.1;
    const isLatest = idx === padded.length - 1;
    return {
      id: entry.id,
      label: typeof entry.manilaDate === "string" && entry.manilaDate.length >= 10 ? entry.manilaDate.slice(5) : `T${idx + 1}`,
      valueCm: entry.heightCm,
      heightPct,
      isRecentOrPr: isPr || isLatest,
      isMeasured: true,
    };
  });
}

export function getCycleWeekFromDayKeys(completedCount: number): number {
  return Math.min(4, Math.floor(completedCount / 5) + 1);
}
