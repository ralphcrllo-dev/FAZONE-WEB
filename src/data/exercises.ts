// Original FA Zone 36-Exercise Vertical Jump & Tendon Catalog
// Covers Beginner, Intermediate & Advanced progressions across Court/Bodyweight, Home DB, and Full Gym.

import type { EquipmentTrack } from "../../shared/catalog";
import type { JointZoneId } from "../db/fazoneDb";

export type ExerciseCategory =
  | "strength"
  | "contrast"
  | "plyo"
  | "unilateral"
  | "tendon_iso"
  | "mobility_core";

export type MotionPattern =
  | "cmj_jump"
  | "depth_drop"
  | "pogo_hop"
  | "squat_drive"
  | "split_squat"
  | "rdl_hinge"
  | "calf_raise"
  | "lunge_bound"
  | "spanish_iso"
  | "hip_airplane"
  | "core_brace"
  | "sprint_bound";

export interface ExerciseLevelVariant {
  label: string;
  prescriptionCue: string;
  sets: number;
  repTarget: string;
  defaultReps: number;
  restSec: number;
  rpeTarget: number;
  contactsPerSet: number;
}

export interface ExerciseSpec {
  id: string;
  name: string;
  category: ExerciseCategory;
  targetZones: JointZoneId[];
  muscleBadge: string;
  motionPattern: MotionPattern;
  defaultLoadKg: Record<EquipmentTrack, number>;
  equipmentVariants: Record<EquipmentTrack, { title: string; setup: string }>;
  levels: Record<1 | 2 | 3, ExerciseLevelVariant>;
  cues: [string, string, string];
  commonFaults: [string, string];
  swapPool: string[];
  painSwaps: {
    patellar?: string;
    achilles?: string;
  };
}

function lv(
  label: string,
  prescriptionCue: string,
  sets: number,
  repTarget: string,
  defaultReps: number,
  restSec: number,
  rpeTarget: number,
  contactsPerSet = 0
): ExerciseLevelVariant {
  return { label, prescriptionCue, sets, repTarget, defaultReps, restSec, rpeTarget, contactsPerSet };
}

export const EXERCISES: Record<string, ExerciseSpec> = {
  ex_tempo_squat: {
    id: "ex_tempo_squat",
    name: "Pause Force Squat",
    category: "strength",
    targetZones: ["quads", "hips", "knees"],
    muscleBadge: "Quads & Glutes",
    motionPattern: "squat_drive",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 18, full_gym: 60 },
    equipmentVariants: {
      court_bodyweight: { title: "Tempo Pause Prisoner Squat", setup: "3-sec lower, 2-sec dead pause, drive up fast." },
      home_dumbbell: { title: "Goblet Pause Squat", setup: "Hold heavy dumbbell at sternum; knees track toes." },
      full_gym: { title: "Pause Back Squat", setup: "Bar across upper traps; 2-sec bottom pause then accelerate." },
    },
    levels: {
      1: lv("L1 Tempo", "3s lower · 2s pause", 3, "8", 8, 90, 7, 0),
      2: lv("L2 Power", "1s pause · max bar speed", 4, "6", 6, 120, 8, 0),
      3: lv("L3 Force", "Heavy drive · crisp lock", 4, "4", 4, 150, 8.5, 0),
    },
    cues: ["Brace ribcage down before descending", "Spread the floor with mid-foot pressure", "Drive hips up at peak speed"],
    commonFaults: ["Knees caving inward -> push shins out gently", "Heels lifting off floor -> elevate heel slightly or open stance"],
    swapPool: ["ex_bulgarian_split", "ex_step_up_drive"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_hip_thrust_drive" },
  },

  ex_trap_squat_drive: {
    id: "ex_trap_squat_drive",
    name: "Speed Jump Pull",
    category: "contrast",
    targetZones: ["quads", "hips", "hamstrings"],
    muscleBadge: "Triple Extension",
    motionPattern: "squat_drive",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 16, full_gym: 70 },
    equipmentVariants: {
      court_bodyweight: { title: "Reset Countermovement Squat Jump", setup: "Full arm snap with silent soft landing per rep." },
      home_dumbbell: { title: "Dumbbell Trap Jump Pull", setup: "Hold dumbbells at sides, hinge slightly, explode vertically." },
      full_gym: { title: "Trap-Bar Jump Pull (30-45% 1RM)", setup: "Stand inside trap bar and drive cleanly through full height." },
    },
    levels: {
      1: lv("L1 Speed", "Light reactive pull", 3, "5", 5, 90, 7, 5),
      2: lv("L2 Ballistic", "Max velocity triple extension", 4, "4", 4, 120, 8, 4),
      3: lv("L3 Cluster", "Heavy contrast velocity", 4, "3", 3, 150, 8.5, 3),
    },
    cues: ["Start from mid-shin power angle", "Violent ankle-knee-hip extension", "Reset 2 seconds between explosive reps"],
    commonFaults: ["Rounding lower back -> chest proud", "Pulling with arms -> let hips launch the load"],
    swapPool: ["ex_pause_cmj", "ex_hip_thrust_drive"],
    painSwaps: { patellar: "ex_hip_thrust_drive", achilles: "ex_rdl_hinge" },
  },

  ex_bulgarian_split: {
    id: "ex_bulgarian_split",
    name: "Rear-Foot Elevated Split Squat",
    category: "unilateral",
    targetZones: ["quads", "hips", "knees"],
    muscleBadge: "Single-Leg Drive",
    motionPattern: "split_squat",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 14, full_gym: 40 },
    equipmentVariants: {
      court_bodyweight: { title: "Bleacher Elevated Split Squat", setup: "Back laces on low bench, drive through front heel." },
      home_dumbbell: { title: "Goblet / Dual DB Split Squat", setup: "Hold weights steady without twisting torso." },
      full_gym: { title: "Safety Bar / DB Heavy Split Squat", setup: "Slow lower, explosive stand without knee bounce." },
    },
    levels: {
      1: lv("L1 Control", "6-8 reps per leg", 3, "8/side", 8, 75, 7, 0),
      2: lv("L2 Drive", "Faster concentric pop", 3, "6/side", 6, 90, 8, 0),
      3: lv("L3 Iso-Pop", "2s bottom hold + drive", 4, "5/side", 5, 110, 8.5, 0),
    },
    cues: ["Lean torso 10-15 deg over front mid-foot", "Keep front knee tracking second toe", "Drive straight up like a single-leg takeoff"],
    commonFaults: ["Back hip twisting open -> square belt buckle forward", "Over-pushing off rear foot -> keep 80% load on front leg"],
    swapPool: ["ex_step_up_drive", "ex_tempo_squat"],
    painSwaps: { patellar: "ex_split_iso_hold", achilles: "ex_hip_thrust_drive" },
  },

  ex_rdl_hinge: {
    id: "ex_rdl_hinge",
    name: "Athletic Posterior RDL",
    category: "strength",
    targetZones: ["hamstrings", "hips", "lower_back"],
    muscleBadge: "Glutes & Hamstrings",
    motionPattern: "rdl_hinge",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 20, full_gym: 70 },
    equipmentVariants: {
      court_bodyweight: { title: "Single-Leg Airplane RDL", setup: "Soft knee bend, push hips straight back toward wall." },
      home_dumbbell: { title: "Dual Dumbbell RDL", setup: "Slide weights down thighs while locking lats tight." },
      full_gym: { title: "Barbell / Trap-Bar RDL", setup: "Push floor away and snap hips forward cleanly." },
    },
    levels: {
      1: lv("L1 Pattern", "Deep stretch to mid-shin", 3, "10", 10, 75, 7, 0),
      2: lv("L2 Force", "Loaded stretch + fast lockout", 3, "8", 8, 90, 8, 0),
      3: lv("L3 Heavy", "Eccentric 3s + snappy hip", 4, "6", 6, 120, 8.5, 0),
    },
    cues: ["Push hips back horizontally, not down", "Keep bar or dumbbells shaving your legs", "Squeeze glutes tall without over-arching back"],
    commonFaults: ["Dropping chest without pushing hips back", "Locking knees straight -> maintain 15 deg athletic bend"],
    swapPool: ["ex_hip_thrust_drive", "ex_nordic_ham"],
    painSwaps: { patellar: "ex_rdl_hinge", achilles: "ex_nordic_ham" },
  },

  ex_step_up_drive: {
    id: "ex_step_up_drive",
    name: "Explosive Box Knee Drive",
    category: "unilateral",
    targetZones: ["quads", "hips"],
    muscleBadge: "1-Foot Takeoff Drive",
    motionPattern: "split_squat",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 10, full_gym: 24 },
    equipmentVariants: {
      court_bodyweight: { title: "Speed Bleacher Drive", setup: "Punch swing-leg knee violently toward chest." },
      home_dumbbell: { title: "DB Explosive Step-Up", setup: "No push-off from trail foot; snap front leg up." },
      full_gym: { title: "Barbell / Weighted Box Drive", setup: "Knee height box, crisp top balance." },
    },
    levels: {
      1: lv("L1 Rhythm", "Controlled drive + balance", 3, "8/side", 8, 75, 7, 0),
      2: lv("L2 Snap", "Pop off top ankle", 3, "6/side", 6, 90, 8, 0),
      3: lv("L3 Airborne", "Hop 3-5 cm off box", 4, "5/side", 5, 105, 8.5, 5),
    },
    cues: ["Keep trail toes curled up so you cannot push off ground", "Drive opposite arm & swing knee simultaneously", "Control the lower back down in 2 seconds"],
    commonFaults: ["Pushing off trail calf -> flex trail ankle up", "Box too high causing hip hike -> use knee-level box"],
    swapPool: ["ex_bulgarian_split", "ex_alternating_bound"],
    painSwaps: { patellar: "ex_split_iso_hold", achilles: "ex_hip_thrust_drive" },
  },

  ex_calf_raise_heavy: {
    id: "ex_calf_raise_heavy",
    name: "Straight-Knee Achilles Calf Raise",
    category: "strength",
    targetZones: ["achilles", "ankles"],
    muscleBadge: "Gastroc & Achilles",
    motionPattern: "calf_raise",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 16, full_gym: 50 },
    equipmentVariants: {
      court_bodyweight: { title: "Single-Leg Court Edge Raise", setup: "Hold fence/wall lightly; full stretch and peak hold." },
      home_dumbbell: { title: "Single-Leg DB Step Raise", setup: "Hold dumbbell on working-leg side." },
      full_gym: { title: "Standing Smith / Calf Raise", setup: "Pause 1s at bottom stretch, drive tall through big toe." },
    },
    levels: {
      1: lv("L1 Tempo", "2s up · 2s top · 3s down", 3, "12/side", 12, 60, 7, 0),
      2: lv("L2 Heavy", "Loaded full-range drive", 3, "10/side", 10, 75, 8, 0),
      3: lv("L3 Spring", "Heavy load + brisk push", 4, "8/side", 8, 90, 8.5, 0),
    },
    cues: ["Press evenly through big-toe mound, not pinky side", "Hold 1 full second at highest heel peak", "Lower slowly for Achilles tendon remodeling"],
    commonFaults: ["Rolling ankle outward at top", "Bouncing at bottom -> pause cleanly on every rep"],
    swapPool: ["ex_soleus_bent_knee", "ex_tibialis_raise"],
    painSwaps: { patellar: "ex_calf_raise_heavy", achilles: "ex_achilles_iso_hold" },
  },

  ex_soleus_bent_knee: {
    id: "ex_soleus_bent_knee",
    name: "Bent-Knee Soleus Power Raise",
    category: "strength",
    targetZones: ["achilles", "ankles"],
    muscleBadge: "Soleus Stiffness",
    motionPattern: "calf_raise",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 16, full_gym: 45 },
    equipmentVariants: {
      court_bodyweight: { title: "Wall-Sit Single-Leg Heel Lift", setup: "Bend knee 45 deg and lift heel cleanly." },
      home_dumbbell: { title: "Seated Dumbbell Knee Raise", setup: "Rest dumbbell on knee over bench/step." },
      full_gym: { title: "Seated Calf Machine", setup: "Heavy controlled pump through bent knee." },
    },
    levels: {
      1: lv("L1 Base", "Steady heel elevation", 3, "15", 15, 60, 7, 0),
      2: lv("L2 Load", "Single-leg bent raise", 3, "12/side", 12, 60, 8, 0),
      3: lv("L3 Stiff", "High load tendon armor", 4, "10/side", 10, 75, 8.5, 0),
    },
    cues: ["Maintain 45-degree knee bend throughout", "Do not straighten knee to cheat rep", "Pause smoothly at bottom"],
    commonFaults: ["Knees shifting upright", "Half-reps without full ankle dorsiflexion"],
    swapPool: ["ex_calf_raise_heavy", "ex_achilles_iso_hold"],
    painSwaps: { patellar: "ex_soleus_bent_knee", achilles: "ex_achilles_iso_hold" },
  },

  ex_nordic_ham: {
    id: "ex_nordic_ham",
    name: "Hamstring Eccentric Curl",
    category: "strength",
    targetZones: ["hamstrings", "knees"],
    muscleBadge: "Hamstrings & ACL Shield",
    motionPattern: "rdl_hinge",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 10, full_gym: 20 },
    equipmentVariants: {
      court_bodyweight: { title: "Single-Leg Bridge Walkout", setup: "Walk heels out step-by-step holding hips high." },
      home_dumbbell: { title: "Prone DB / Towel Hamstring Curl", setup: "Slow 4-sec lower on slick floor or bench." },
      full_gym: { title: "Assisted Nordic Negative", setup: "Anchor ankles, lower chest with straight hip line 4s." },
    },
    levels: {
      1: lv("L1 Bridge", "Double-leg bridge slide", 3, "10", 10, 60, 7, 0),
      2: lv("L2 Slow", "Single-leg 3s slide", 3, "6/side", 6, 75, 8, 0),
      3: lv("L3 Nordic", "4s anchored eccentric", 3, "5", 5, 90, 8.5, 0),
    },
    cues: ["Keep hips fully extended â€” no pike break", "Control descent until hamstrings fire hard", "Pull elbows under catch cleanly on Nordics"],
    commonFaults: ["Bending at waist first -> squeeze glutes tight", "Dropping too fast through final 30 degrees"],
    swapPool: ["ex_rdl_hinge", "ex_hip_thrust_drive"],
    painSwaps: { patellar: "ex_rdl_hinge", achilles: "ex_hip_thrust_drive" },
  },

  ex_hip_thrust_drive: {
    id: "ex_hip_thrust_drive",
    name: "Fast Glute Hip Lockout",
    category: "strength",
    targetZones: ["hips", "hamstrings", "lower_back"],
    muscleBadge: "Glute Acceleration",
    motionPattern: "squat_drive",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 22, full_gym: 80 },
    equipmentVariants: {
      court_bodyweight: { title: "Explosive Single-Leg Glute Bridge", setup: "Shoulder blades anchored, pop hip into straight line." },
      home_dumbbell: { title: "Single-Leg / Heavy DB Hip Thrust", setup: "Pause 1s at top, ribs tucked down." },
      full_gym: { title: "Barbell Speed Hip Thrust", setup: "Punch hips fast with 90-deg shins at lockout." },
    },
    levels: {
      1: lv("L1 Bridge", "Crisp single-leg drive", 3, "10/side", 10, 60, 7, 0),
      2: lv("L2 Power", "Heavy lockout squeeze", 3, "8", 8, 90, 8, 0),
      3: lv("L3 Ballistic", "Fast concentric snap", 4, "6", 6, 105, 8.5, 0),
    },
    cues: ["Look forward at chin level â€” do not crane neck back", "Shins vertical at top lockout", "Posterior pelvic tilt at peak squeeze"],
    commonFaults: ["Hyperextending lower back at top", "Feet placed too far from glutes"],
    swapPool: ["ex_rdl_hinge", "ex_cossack_adductor"],
    painSwaps: { patellar: "ex_hip_thrust_drive", achilles: "ex_hip_thrust_drive" },
  },

  ex_cossack_adductor: {
    id: "ex_cossack_adductor",
    name: "Lateral Adductor Shift Squat",
    category: "mobility_core",
    targetZones: ["hips", "knees", "ankles"],
    muscleBadge: "Groin & Lateral Drive",
    motionPattern: "lunge_bound",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 10, full_gym: 20 },
    equipmentVariants: {
      court_bodyweight: { title: "Assisted Court Cossack Shift", setup: "Keep working heel flat while pointing opposite toes skyward." },
      home_dumbbell: { title: "Counterbalance Goblet Cossack", setup: "Hold dumbbell forward for upright spine depth." },
      full_gym: { title: "Plate-Loaded Cossack Flow", setup: "Shift low side-to-side under full hip control." },
    },
    levels: {
      1: lv("L1 Assisted", "High stance lateral flow", 2, "6/side", 6, 45, 6, 0),
      2: lv("L2 Full Depth", "Deep hip drop + drive back", 3, "6/side", 6, 60, 7, 0),
      3: lv("L3 Loaded", "Weighted lateral transfer", 3, "5/side", 5, 75, 7.5, 0),
    },
    cues: ["Keep working heel glued down cleanly", "Sit hip back rather than pushing knee far forward", "Push powerfully through full foot to return"],
    commonFaults: ["Working heel peeling off floor", "Torso collapsing onto thigh"],
    swapPool: ["ex_couch_hip_flow", "ex_hip_airplane_control"],
    painSwaps: { patellar: "ex_couch_hip_flow", achilles: "ex_hip_airplane_control" },
  },

  ex_spanish_squat_iso: {
    id: "ex_spanish_squat_iso",
    name: "Spanish Squat Patellar Isometric",
    category: "tendon_iso",
    targetZones: ["knees", "quads"],
    muscleBadge: "Patellar Analgesic Shield",
    motionPattern: "spanish_iso",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 10, full_gym: 16 },
    equipmentVariants: {
      court_bodyweight: { title: "Wall-Sit Deep Quad Iso (70 deg)", setup: "Press heels firmly; hold tension 45 seconds cleanly." },
      home_dumbbell: { title: "Band / DB Spanish Squat Iso", setup: "Loop thick band behind knees and sit back vertical." },
      full_gym: { title: "Rack Strap Spanish Squat Iso", setup: "Shins vertical, hold 45s to unload & desensitize patella." },
    },
    levels: {
      1: lv("L1 30s Hold", "Pain <= 2/10 only", 3, "30s hold", 30, 60, 6, 0),
      2: lv("L2 45s Hold", "Deep upright tension", 4, "45s hold", 45, 75, 7, 0),
      3: lv("L3 Loaded 45s", "Goblet / plate iso hold", 4, "45s hold", 45, 90, 7.5, 0),
    },
    cues: ["Keep shins nearly vertical to isolate patellar tendon load", "Breathe steady nasal rhythm during 45s burn", "Pain should settle below 2/10 after set"],
    commonFaults: ["Holding breath and tensing neck", "Sliding into shallow 20-deg angle -> drop near 65-70 deg"],
    swapPool: ["ex_split_iso_hold", "ex_hip_thrust_drive"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_hip_thrust_drive" },
  },

  ex_split_iso_hold: {
    id: "ex_split_iso_hold",
    name: "Split-Stance Tendon Iso Hold",
    category: "tendon_iso",
    targetZones: ["quads", "knees", "hips"],
    muscleBadge: "Single-Leg Tendon Health",
    motionPattern: "split_squat",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 10, full_gym: 20 },
    equipmentVariants: {
      court_bodyweight: { title: "Court Lunge 30s Isometric", setup: "Hover back knee 3 cm off court; breathe slow." },
      home_dumbbell: { title: "DB Split Squat Isometric", setup: "Load front leg at 90-deg bend safely." },
      full_gym: { title: "Rack Safety Split Iso", setup: "Steady heavy isometric tension on front quad." },
    },
    levels: {
      1: lv("L1 25s", "25s per side hold", 3, "25s/side", 25, 60, 6.5, 0),
      2: lv("L2 35s", "35s low hover hold", 3, "35s/side", 35, 75, 7, 0),
      3: lv("L3 Weighted", "40s loaded front-leg iso", 4, "40s/side", 40, 90, 7.5, 0),
    },
    cues: ["Keep weight centered over mid-foot", "Hover back knee off ground â€” zero rest", "Stay upright through trunk"],
    commonFaults: ["Front heel rising -> slide front foot half-step forward", "Shifting backward onto rear foot"],
    swapPool: ["ex_spanish_squat_iso", "ex_achilles_iso_hold"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_spanish_squat_iso" },
  },

  ex_achilles_iso_hold: {
    id: "ex_achilles_iso_hold",
    name: "Mid-Range Achilles Iso Hold",
    category: "tendon_iso",
    targetZones: ["achilles", "ankles"],
    muscleBadge: "Achilles Tendon Armor",
    motionPattern: "calf_raise",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 14, full_gym: 30 },
    equipmentVariants: {
      court_bodyweight: { title: "Single-Leg Flat Court Calf Iso", setup: "Raise heel 3 cm on flat floor and hold solid 45s." },
      home_dumbbell: { title: "DB Mid-Height Calf Iso", setup: "Hold dumbbell over working hip with steady ankle." },
      full_gym: { title: "Smith / Standing Calf Iso", setup: "Mid-range plantarflexion hold for tendon stiffness." },
    },
    levels: {
      1: lv("L1 30s", "Double- or single-leg 30s", 3, "30s/side", 30, 60, 6.5, 0),
      2: lv("L2 45s", "Single-leg 45s hold", 4, "45s/side", 45, 75, 7.5, 0),
      3: lv("L3 Loaded 45s", "Added load mid-range hold", 4, "45s/side", 45, 90, 8, 0),
    },
    cues: ["Avoid deep bottom heel drop if Achilles is irritable", "Lock knee softly at 5-10 deg and drive big toe down", "Lower calmly after timer ends"],
    commonFaults: ["Shaking ankle letting heel drop slowly", "Grip-tensing toes instead of mid-ball push"],
    swapPool: ["ex_tibialis_raise", "ex_soleus_bent_knee"],
    painSwaps: { patellar: "ex_achilles_iso_hold", achilles: "ex_achilles_iso_hold" },
  },

  ex_tibialis_raise: {
    id: "ex_tibialis_raise",
    name: "Wall Tibialis Dorsiflexion",
    category: "tendon_iso",
    targetZones: ["ankles", "knees"],
    muscleBadge: "Shin Decel Brake",
    motionPattern: "calf_raise",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 6, full_gym: 12 },
    equipmentVariants: {
      court_bodyweight: { title: "Wall-Lean Tibialis Raise", setup: "Glutes against wall, heels 40 cm forward, pull toes up." },
      home_dumbbell: { title: "Band / Toe-Strap Tib Raise", setup: "Full range dorsal pull against resistance." },
      full_gym: { title: "Tib Bar Raise", setup: "Controlled peak squeeze with 2-sec eccentric." },
    },
    levels: {
      1: lv("L1 Prep", "Moderate distance from wall", 2, "15", 15, 45, 6.5, 0),
      2: lv("L2 Burn", "Full range dorsiflexion", 3, "20", 20, 45, 7.5, 0),
      3: lv("L3 Loaded", "2s squeeze per rep", 3, "18", 18, 60, 8, 0),
    },
    cues: ["Keep knees completely straight", "Pull toes all the way toward shins", "Avoid sliding glutes down wall"],
    commonFaults: ["Swinging hips away from wall", "Rushing the downward lower"],
    swapPool: ["ex_achilles_iso_hold", "ex_soleus_bent_knee"],
    painSwaps: { patellar: "ex_tibialis_raise", achilles: "ex_tibialis_raise" },
  },

  ex_snap_down_stick: {
    id: "ex_snap_down_stick",
    name: "Rapid Snap-Down & Stick",
    category: "plyo",
    targetZones: ["knees", "hips", "ankles"],
    muscleBadge: "Landing Absorption",
    motionPattern: "depth_drop",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Reach-Tall Court Snap-Down", setup: "Rise on toes, snap arms down into rock-solid jump stance." },
      home_dumbbell: { title: "Rapid Quarter-Drop Catch", setup: "Fast eccentric brake holding athletic rim-ready posture." },
      full_gym: { title: "Low Box Snap-Down Freeze", setup: "Step off low plate/box and freeze quietly in quarter squat." },
    },
    levels: {
      1: lv("L1 Stick", "2-sec silent freeze", 3, "5", 5, 60, 6.5, 5),
      2: lv("L2 Snap", "Faster downward punch", 3, "6", 6, 60, 7, 6),
      3: lv("L3 Switch", "Split-stance snap stick", 4, "5", 5, 75, 7.5, 5),
    },
    cues: ["Land quiet like a cat â€” zero loud shoe slap", "Knees stay aligned over second toes", "Hips back + chest over mid-foot"],
    commonFaults: ["Dropping onto heels silently off balance", "Allowing knees to knock inward on impact"],
    swapPool: ["ex_sl_balance_stick", "ex_ankling_pogo"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_ankling_pogo: {
    id: "ex_ankling_pogo",
    name: "Stiff-Ankle Reactive Pogos",
    category: "plyo",
    targetZones: ["achilles", "ankles"],
    muscleBadge: "Elastic Tendon Spring",
    motionPattern: "pogo_hop",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Vertical Two-Foot Court Pogos", setup: "Pull toes up mid-air and bounce off forefeet like a pogo stick." },
      home_dumbbell: { title: "Rapid Cadence Pogo Hops", setup: "Minimize ground time; stiff knees with springy calves." },
      full_gym: { title: "Band-Light / Turf Pogos", setup: "Max height with <170 ms ground rebound." },
    },
    levels: {
      1: lv("L1 Rhythm", "Medium height, clean spring", 3, "12", 12, 60, 6.5, 12),
      2: lv("L2 High-Fast", "Tall rebound, quiet snap", 3, "10", 10, 75, 7.5, 10),
      3: lv("L3 Single-Foot", "Alternating or SL pogos", 4, "8/side", 8, 90, 8, 16),
    },
    cues: ["Keep toes pointed skyward in mid-air before contact", "Do not sink deep into knee bend", "Heels kiss-and-leave â€” never slam flat"],
    commonFaults: ["Heels clapping heavily on court", "Excessive knee flexion slowing ground contact"],
    swapPool: ["ex_line_hops_multi", "ex_tibialis_raise"],
    painSwaps: { patellar: "ex_ankling_pogo", achilles: "ex_achilles_iso_hold" },
  },

  ex_line_hops_multi: {
    id: "ex_line_hops_multi",
    name: "4-Way Court Line Hops",
    category: "plyo",
    targetZones: ["ankles", "achilles", "knees"],
    muscleBadge: "Multi-Planar Ankle Bounce",
    motionPattern: "pogo_hop",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Key-Line Side-to-Side & Forward Hops", setup: "Use free-throw or tape line; rapid crisp rebounds." },
      home_dumbbell: { title: "Tape-Line Reactive Matrix", setup: "Forward-back + lateral sequence with stiff torso." },
      full_gym: { title: "Mini-Wicket Line Bound", setup: "Pop sharply across 2 tape lines." },
    },
    levels: {
      1: lv("L1 Two-Foot", "10 rapid taps", 3, "10", 10, 60, 6.5, 10),
      2: lv("L2 Fast-Two", "Max cadence rhythm", 3, "12", 12, 60, 7.5, 12),
      3: lv("L3 Single-Leg", "8 per side clean bounce", 3, "8/side", 8, 75, 8, 16),
    },
    cues: ["Keep hips centered while feet dance over the line", "Stay on balls of feet cleanly", "Breathe smooth â€” do not hold breath"],
    commonFaults: ["Upper body swaying wildly left and right", "Heel striking ground between hops"],
    swapPool: ["ex_ankling_pogo", "ex_lateral_skate_bound"],
    painSwaps: { patellar: "ex_tibialis_raise", achilles: "ex_achilles_iso_hold" },
  },

  ex_sl_balance_stick: {
    id: "ex_sl_balance_stick",
    name: "Single-Leg Hop & Freeze",
    category: "plyo",
    targetZones: ["knees", "hips", "ankles"],
    muscleBadge: "Unilateral Landing Brake",
    motionPattern: "depth_drop",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Single-Leg Court Stick", setup: "Forward small hop and freeze knee steady 2 full seconds." },
      home_dumbbell: { title: "Diagonal Single-Leg Stick", setup: "45-deg hop and absorb silently into hip." },
      full_gym: { title: "Low Box 1-Foot Stick", setup: "Step off 20 cm box onto 1 foot with zero wobble." },
    },
    levels: {
      1: lv("L1 Short", "Controlled 30 cm hop", 3, "5/side", 5, 60, 6.5, 10),
      2: lv("L2 Medium", "45-deg diagonal stick", 3, "5/side", 5, 75, 7.5, 10),
      3: lv("L3 Far-Stick", "Max reach + 2s freeze", 3, "4/side", 4, 90, 8, 8),
    },
    cues: ["Drop hip backward to catch force in glutes", "Knee points over shoelaces on landing", "Freeze for 2 count before stepping out"],
    commonFaults: ["Ankle wobbling rapidly inward -> tighten big toe grip", "Landing upright with locked knee"],
    swapPool: ["ex_snap_down_stick", "ex_step_up_drive"],
    painSwaps: { patellar: "ex_split_iso_hold", achilles: "ex_achilles_iso_hold" },
  },

  ex_broad_jump_stick: {
    id: "ex_broad_jump_stick",
    name: "Standing Broad Jump & Reset",
    category: "plyo",
    targetZones: ["hips", "quads", "hamstrings"],
    muscleBadge: "Horizontal Power Drive",
    motionPattern: "lunge_bound",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Baseline Broad Jump", setup: "Swing arms deeply and project at 45-deg angle." },
      home_dumbbell: { title: "3-Step Broad Jump + Freeze", setup: "Clean landing reset between max distance efforts." },
      full_gym: { title: "Broad Jump Over Low Hurdles", setup: "Project forward AND high cleanly." },
    },
    levels: {
      1: lv("L1 Technique", "Smooth swing + stick", 3, "4", 4, 75, 7, 4),
      2: lv("L2 Distance", "Max horizontal launch", 4, "3", 3, 90, 8, 3),
      3: lv("L3 Double", "2 consecutive broad jumps", 4, "3", 3, 120, 8.5, 6),
    },
    cues: ["Throw hands aggressively upward-and-forward", "Extend ankle and hip all the way off court", "Catch softly in athletic squat"],
    commonFaults: ["Tucking feet early causing short landing", "Landing stiff-legged upright"],
    swapPool: ["ex_alternating_bound", "ex_pause_cmj"],
    painSwaps: { patellar: "ex_hip_thrust_drive", achilles: "ex_rdl_hinge" },
  },

  ex_pause_cmj: {
    id: "ex_pause_cmj",
    name: "Max Countermovement Jump",
    category: "plyo",
    targetZones: ["quads", "hips", "ankles"],
    muscleBadge: "Pure Vertical Output",
    motionPattern: "cmj_jump",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Paused / Full-Whip Vertical Touch", setup: "Jump up for max target height with full arm swing." },
      home_dumbbell: { title: "Weighted-to-Free CMJ Contrast", setup: "1 light jump + 2 pure max bodyweight touches." },
      full_gym: { title: "Vertec / Rim Max CMJ", setup: "Film sideways at 60-240fps inside FA Zone Analyzer." },
    },
    levels: {
      1: lv("L1 Paused", "1s bottom pause vertical", 3, "4", 4, 90, 7.5, 4),
      2: lv("L2 Reactive", "Full-speed stretch-shorten", 4, "4", 4, 120, 8.5, 4),
      3: lv("L3 Peak", "100% max-intent ceiling reps", 4, "3", 3, 150, 9, 3),
    },
    cues: ["Whip hands straight overhead past ears", "Drop smoothly only as deep as quick rebound power", "Wait full 2-min rest between hard sets"],
    commonFaults: ["Over-sinking past 95 deg losing elastic tension", "Rushing reps back-to-back fatigued"],
    swapPool: ["ex_seated_box_jump", "ex_approach_2ft"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_seated_box_jump: {
    id: "ex_seated_box_jump",
    name: "Dead-Start Seated Box Jump",
    category: "plyo",
    targetZones: ["quads", "hips"],
    muscleBadge: "Starting Rate of Force",
    motionPattern: "cmj_jump",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Bleacher Seated Vertical Launch", setup: "Sit steady on bench without rocking back, then explode upward." },
      home_dumbbell: { title: "Bench Seated Reach Jump", setup: "Touch highest overhead point from dead stop." },
      full_gym: { title: "Seated High-Box Clearance", setup: "Land high with soft upright chest â€” zero extreme knee tuck." },
    },
    levels: {
      1: lv("L1 Unweighted", "Clean pause before firing", 3, "4", 4, 90, 7.5, 4),
      2: lv("L2 High-Drive", "Max vertical concentric push", 4, "3", 3, 120, 8.5, 3),
      3: lv("L3 Peak", "Heavy focus on bar-speed snap", 4, "3", 3, 135, 9, 3),
    },
    cues: ["Hold weight still on bench â€” NO rocking momentum", "Fire arms upward fast to initiate triple extension", "Land quietly on mid-foot"],
    commonFaults: ["Rocking shoulders back before firing", "Just tucking knees without raising hips high"],
    swapPool: ["ex_pause_cmj", "ex_step_up_drive"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_hip_thrust_drive" },
  },

  ex_penultimate_step: {
    id: "ex_penultimate_step",
    name: "Penultimate Stride Gather",
    category: "plyo",
    targetZones: ["quads", "ankles", "hips"],
    muscleBadge: "Approach Mechanics",
    motionPattern: "lunge_bound",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "2-Step Long-Quick Penultimate Plant", setup: "Long stride lowering center of mass -> sharp block step -> up." },
      home_dumbbell: { title: "Approach Footwork Rhythm Drill", setup: "Practice Left-Right and Right-Left symmetrical gather." },
      full_gym: { title: "Turf/Court Penultimate Launch", setup: "Convert horizontal speed vertically without braking stutter." },
    },
    levels: {
      1: lv("L1 Rhythm", "Walk-in 2-step cadence", 3, "5", 5, 75, 7, 5),
      2: lv("L2 Jog-In", "3-step smooth conversion", 4, "4", 4, 90, 8, 4),
      3: lv("L3 Attack", "Fast approach vertical block", 4, "4", 4, 120, 8.5, 4),
    },
    cues: ["Reach penultimate heel slightly ahead to lower hip", "Slam block foot smoothly to bounce speed straight up", "Swing both arms back early behind hips"],
    commonFaults: ["Tiny choppy steps slowing momentum", "Floating forward past takeoff spot -> block firmer"],
    swapPool: ["ex_approach_2ft", "ex_approach_1ft"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_approach_2ft: {
    id: "ex_approach_2ft",
    name: "2-Foot Rim Approach Jump",
    category: "plyo",
    targetZones: ["quads", "hips", "knees"],
    muscleBadge: "Max Flight Skill",
    motionPattern: "cmj_jump",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "2-Foot Full Rim/Backboard Touch", setup: "Full speed penultimate step -> vertical max touch." },
      home_dumbbell: { title: "2-Foot Overhead Target Jump", setup: "Pick concrete rim, net, or chalk ceiling mark to attack." },
      full_gym: { title: "Measured 2-Foot Approach", setup: "Track highest reach with 120-240s recovery per set." },
    },
    levels: {
      1: lv("L1 Submax", "85% effort clean plant", 3, "4", 4, 90, 7.5, 4),
      2: lv("L2 Game Speed", "95% intent approach", 4, "3", 3, 120, 8.5, 3),
      3: lv("L3 Rim Peak", "100% rim attack touches", 4, "3", 3, 150, 9, 3),
    },
    cues: ["Last 2 steps are long-then-FAST ('boom-BAP')", "Keep eyes focused on high rim target", "Train BOTH Left-Right and Right-Left plant"],
    commonFaults: ["Leaning chest sideways on takeoff", "Slowing down during final step instead of accelerating"],
    swapPool: ["ex_approach_1ft", "ex_pause_cmj"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_approach_1ft: {
    id: "ex_approach_1ft",
    name: "1-Foot Speed Approach Jump",
    category: "plyo",
    targetZones: ["ankles", "achilles", "hips"],
    muscleBadge: "Elastic 1-Foot Flight",
    motionPattern: "sprint_bound",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "3-Step 1-Foot Penultimate Launch", setup: "Stay tall over penultimate stride and punch knee high." },
      home_dumbbell: { title: "Open-Space 1-Foot Glide", setup: "Focus on fast ground contact (<185 ms) at takeoff." },
      full_gym: { title: "Full-Runway 1-Foot Rim Touch", setup: "High horizontal momentum into vertical pop." },
    },
    levels: {
      1: lv("L1 3-Step", "Short smooth runway", 3, "4", 4, 90, 7.5, 4),
      2: lv("L2 Mid-Run", "Fast reactive punch", 4, "3", 3, 120, 8.5, 3),
      3: lv("L3 Full-Flight", "Max velocity rim attack", 4, "3", 3, 150, 9, 3),
    },
    cues: ["Plant takeoff foot directly under hip â€” avoid heavy braking squat", "Drive non-jump knee forcefully toward forehead", "Punch opposite arm skyward"],
    commonFaults: ["Stamping heel aggressively and losing elastic speed", "Running flat without penultimate lower"],
    swapPool: ["ex_approach_2ft", "ex_alternating_bound"],
    painSwaps: { patellar: "ex_split_iso_hold", achilles: "ex_achilles_iso_hold" },
  },

  ex_hurdle_hop_series: {
    id: "ex_hurdle_hop_series",
    name: "Continuous Hurdle Rebound",
    category: "plyo",
    targetZones: ["achilles", "ankles", "quads"],
    muscleBadge: "Fast Elastic RSI",
    motionPattern: "pogo_hop",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Imaginary Mini-Hurdle Pop", setup: "4 rapid forward hops keeping torso upright and springy." },
      home_dumbbell: { title: "Shoe / Cone Hurdle Hops", setup: "Bounce cleanly off balls of feet over 4 markers." },
      full_gym: { title: "Track Hurdle Continuous Bounce", setup: "Maximize air height while slashing ground contact time." },
    },
    levels: {
      1: lv("L1 Cones", "Bounce with tiny pause", 3, "4 hops", 4, 90, 7.5, 16),
      2: lv("L2 Rapid", "Zero pause rapid pop", 3, "4 hops", 4, 110, 8.5, 16),
      3: lv("L3 High-RSI", "Tall hurdles + crisp <190ms", 4, "4 hops", 4, 140, 9, 16),
    },
    cues: ["Pull toes up while rising over each hurdle", "Pre-tense ankles right BEFORE touching court", "Think hot lava floor â€” bounce instantly"],
    commonFaults: ["Pausing on court to reload knees between hurdles", "Dropping knees backward instead of keeping feet stacked under hips"],
    swapPool: ["ex_ankling_pogo", "ex_depth_jump_rsi"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_depth_drop_land: {
    id: "ex_depth_drop_land",
    name: "Box Altitude Absorb Drop",
    category: "plyo",
    targetZones: ["knees", "quads", "achilles"],
    muscleBadge: "Eccentric Braking Force",
    motionPattern: "depth_drop",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Bleacher Step-Off Freeze", setup: "Step off 25-35 cm step, stick quiet quarter-squat cleanly." },
      home_dumbbell: { title: "Low Step Eccentric Brake", setup: "Absorb symmetrically across both arches." },
      full_gym: { title: "30-45 cm Box Altitude Landing", setup: "No jump out â€” build rock-hard braking stiffness first." },
    },
    levels: {
      1: lv("L1 25cm", "Quiet 2-sec stick", 3, "5", 5, 75, 7, 5),
      2: lv("L2 35cm", "Fast sharp brake freeze", 3, "5", 5, 90, 7.5, 5),
      3: lv("L3 45cm", "Zero sway instant stop", 4, "4", 4, 105, 8, 4),
    },
    cues: ["Step forward off edge â€” NEVER jump down off box", "Balls of feet touch milliseconds before heels", "Hold athletic knee bend cleanly for 2 seconds"],
    commonFaults: ["Jumping upward off box inflating drop impact", "Collapsing past parallel knee angle"],
    swapPool: ["ex_snap_down_stick", "ex_sl_balance_stick"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_depth_jump_rsi: {
    id: "ex_depth_jump_rsi",
    name: "Reactive Depth Jump (<200ms)",
    category: "plyo",
    targetZones: ["achilles", "knees", "quads"],
    muscleBadge: "Peak Reactive RSI",
    motionPattern: "depth_drop",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Low Curb Depth Rebound", setup: "Step off low ledge -> explode max vertical instantly." },
      home_dumbbell: { title: "25-30 cm Fast GCT Depth Jump", setup: "Record inside Analyzer Drop Jump RSI mode (<200ms GCT)." },
      full_gym: { title: "30-40 cm Box-to-Rim Depth Jump", setup: "Highest RSI output with minimal heel slap." },
    },
    levels: {
      1: lv("L1 Low 20cm", "Focus on ultra-fast bounce", 3, "4", 4, 105, 7.5, 4),
      2: lv("L2 Std 30cm", "Target <200 ms contact", 4, "3", 3, 135, 8.5, 3),
      3: lv("L3 High 40cm", "Peak RSI ceiling flight", 4, "3", 3, 165, 9, 3),
    },
    cues: ["Pre-brace calves and quads BEFORE touching court", "Think upward rebound before your toes touch down", "Stop set if ground contact feels slow or muddy"],
    commonFaults: ["Sinking into deep slow countermovement squat", "Drop box too high causing >260 ms sluggish rebound"],
    swapPool: ["ex_hurdle_hop_series", "ex_pause_cmj"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_french_contrast_cluster: {
    id: "ex_french_contrast_cluster",
    name: "FA Contrast Power Triplet",
    category: "contrast",
    targetZones: ["quads", "hips", "achilles"],
    muscleBadge: "Peak PAP Transfer",
    motionPattern: "cmj_jump",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 20, full_gym: 80 },
    equipmentVariants: {
      court_bodyweight: { title: "Squat Push Iso + 3 Max Jumps + 4 Pogos", setup: "Heavy 5s iso push into explosive court jump contrast." },
      home_dumbbell: { title: "3 Heavy Goblet Squats + 3 CMJ + 4 Hurdles", setup: "20s transition between strength & plyo bursts." },
      full_gym: { title: "3 Fast Back/Trap Squats + 3 CMJ + 3 Depth Jumps", setup: "Elite post-activation potentiation flight cluster." },
    },
    levels: {
      1: lv("L1 Primer", "3 heavy + 2 CMJ contrast", 3, "2+2", 2, 150, 8, 2),
      2: lv("L2 Contrast", "3 force + 3 CMJ + 4 pogo", 3, "3+3", 3, 180, 8.5, 7),
      3: lv("L3 French PAP", "Full 3-tier contrast cluster", 4, "3+3", 3, 210, 9, 6),
    },
    cues: ["Move primary strength load with max velocity", "Transition within 15-20s to unweighted jumps", "Take full 3-minute neural rest between rounds"],
    commonFaults: ["Fatiguing strength set to failure (kills jump PAP)", "Skipping full rest period between clusters"],
    swapPool: ["ex_trap_squat_drive", "ex_pause_cmj"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_hip_thrust_drive" },
  },

  ex_lateral_skate_bound: {
    id: "ex_lateral_skate_bound",
    name: "Lateral Heiden Explosive Bound",
    category: "unilateral",
    targetZones: ["hips", "ankles", "knees"],
    muscleBadge: "Frontal Court Explosion",
    motionPattern: "lunge_bound",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Baseline Lateral Skater Bound", setup: "Push powerfully off outside edge of sneaker cleanly." },
      home_dumbbell: { title: "Bound + Single-Leg Stick", setup: "Pause 1.5s solidly on outside foot each side." },
      full_gym: { title: "Reactive Side-to-Side Bound", setup: "Fast hip redirect for explosive first-step blow-by." },
    },
    levels: {
      1: lv("L1 Stick", "Pause 1s per side", 3, "6/side", 6, 60, 7, 12),
      2: lv("L2 Wide", "Max width lateral push", 3, "5/side", 5, 75, 8, 10),
      3: lv("L3 Rebound", "Quick cut-and-return spring", 4, "5/side", 5, 90, 8.5, 10),
    },
    cues: ["Load inside hip and press floor away sideways", "Keep chest square â€” avoid twisting spine", "Catch silently over single mid-foot"],
    commonFaults: ["Sliding foot across dusty court -> load downward first", "Dropping inside shoulder awkwardly"],
    swapPool: ["ex_alternating_bound", "ex_line_hops_multi"],
    painSwaps: { patellar: "ex_cossack_adductor", achilles: "ex_achilles_iso_hold" },
  },

  ex_alternating_bound: {
    id: "ex_alternating_bound",
    name: "Alternating Flight Bounds",
    category: "plyo",
    targetZones: ["hips", "hamstrings", "achilles"],
    muscleBadge: "High-Speed Sprint Force",
    motionPattern: "sprint_bound",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Half-Court Smooth Flight Bounds", setup: "Hang in air between alternating powerful ground strikes." },
      home_dumbbell: { title: "Distance & Height Bounds", setup: "Aggressive knee punch + stiff ankle rebound." },
      full_gym: { title: "Track Bounding Series (20m)", setup: "Full triple-extension projection on each stride." },
    },
    levels: {
      1: lv("L1 Skips", "High rhythmic A-skips", 3, "6/side", 6, 75, 7, 12),
      2: lv("L2 Bounds", "20m powerful flight strides", 3, "5/side", 5, 90, 8, 10),
      3: lv("L3 Max Glide", "Max hang-time track bounds", 4, "5/side", 5, 120, 8.5, 10),
    },
    cues: ["Strike ground right underneath your hip center", "Float chest upright with big opposite arm swing", "Pull toes up early before each contact"],
    commonFaults: ["Overstriding far ahead of center of mass (brakes speed)", "Dropping chest forward fatigued"],
    swapPool: ["ex_approach_1ft", "ex_broad_jump_stick"],
    painSwaps: { patellar: "ex_hip_thrust_drive", achilles: "ex_achilles_iso_hold" },
  },

  ex_shuttle_decel: {
    id: "ex_shuttle_decel",
    name: "Court Closeout & Hard Brake",
    category: "unilateral",
    targetZones: ["quads", "ankles", "hips"],
    muscleBadge: "Game-Speed Deceleration",
    motionPattern: "lunge_bound",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Free-Throw Line Sprint-Brake", setup: "Sprint 5m -> chop 3 quick low steps into defensive freeze." },
      home_dumbbell: { title: "Brake & Re-Accelerate Shuttle", setup: "Drop hips cleanly then immediately attack vertically or laterally." },
      full_gym: { title: "Full-Court Brake-Jump Conditioning", setup: "Sprint -> hard stop -> immediate vertical contest." },
    },
    levels: {
      1: lv("L1 Closeout", "3-step controlled stop", 3, "4", 4, 75, 7, 4),
      2: lv("L2 Cut-Brake", "Sharp stop + fast re-drive", 4, "4", 4, 90, 8, 4),
      3: lv("L3 Contest", "Sprint brake -> vertical contest", 4, "4", 4, 105, 8.5, 8),
    },
    cues: ["Drop hips low before braking steps", "Keep weight inside big toes to cut instantly", "Stay crisp â€” conditioning stops if form degrades"],
    commonFaults: ["Tall stiff knees during sudden braking", "Sloppy slow footwork turning hips late"],
    swapPool: ["ex_lateral_skate_bound", "ex_snap_down_stick"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_repeat_tip_jump: {
    id: "ex_repeat_tip_jump",
    name: "Rapid Rebound Backboard Tips",
    category: "plyo",
    targetZones: ["achilles", "ankles", "quads"],
    muscleBadge: "Second-Jump Elasticity",
    motionPattern: "cmj_jump",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Quick Double/Triple Backboard Touches", setup: "Bounce straight back off toes for consecutive tip touches." },
      home_dumbbell: { title: "High Wall-Chalk Continuous Tips", setup: "Keep contact ultra-short while reaching peak ceiling mark." },
      full_gym: { title: "5-Rep Reactive Tip Cluster", setup: "Instant recoil bounce without deep squat pause." },
    },
    levels: {
      1: lv("L1 Double", "2 consecutive bounces", 3, "3 sets", 2, 75, 7, 6),
      2: lv("L2 Triple", "3 fast consecutive rebounds", 3, "3 sets", 3, 90, 8, 9),
      3: lv("L3 Quads", "4-5 tall elastic tip touches", 4, "4 tips", 4, 120, 8.5, 16),
    },
    cues: ["Reach alternating or same hand high on every tap", "Use calf-ankle recoil more than deep squatting", "Keep eyes glued to high contact point"],
    commonFaults: ["Sitting deep between tips turning quick jumps slow", "Landing off balance sideways"],
    swapPool: ["ex_pause_cmj", "ex_hurdle_hop_series"],
    painSwaps: { patellar: "ex_spanish_squat_iso", achilles: "ex_achilles_iso_hold" },
  },

  ex_couch_hip_flow: {
    id: "ex_couch_hip_flow",
    name: "Hip Flexor & Ankle Wall Mobilizer",
    category: "mobility_core",
    targetZones: ["hips", "ankles", "knees"],
    muscleBadge: "Runway Extension Prep",
    motionPattern: "hip_airplane",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Half-Kneeling Glute Tuck + Knee-to-Wall", setup: "Drive ankle mobility while opening tight front hip flexor." },
      home_dumbbell: { title: "Loaded Ankle Knee-Over-Toe Rock", setup: "Place light dumbbell over front knee for deep ankle glide." },
      full_gym: { title: "Bench Couch Stretch + Slant Ankle Rock", setup: "Unlock full hip extension so takeoff drive never leaks." },
    },
    levels: {
      1: lv("L1 Flow", "Smooth slow oscillations", 2, "8/side", 8, 30, 5, 0),
      2: lv("L2 Hold", "5s end-range breathe holds", 2, "10/side", 10, 30, 6, 0),
      3: lv("L3 Loaded", "Light knee load ankle glide", 3, "10/side", 10, 45, 6, 0),
    },
    cues: ["Squeeze rear glute tight to open hip cleanly", "Keep heel flat during knee-over-toe ankle rocks", "Exhale slowly into stretch"],
    commonFaults: ["Arching lower back to fake hip stretch", "Lifting heel early on ankle rock"],
    swapPool: ["ex_cossack_adductor", "ex_hip_airplane_control"],
    painSwaps: { patellar: "ex_couch_hip_flow", achilles: "ex_couch_hip_flow" },
  },

  ex_hip_airplane_control: {
    id: "ex_hip_airplane_control",
    name: "Single-Leg Hip Airplane",
    category: "mobility_core",
    targetZones: ["hips", "hamstrings", "ankles"],
    muscleBadge: "Pelvic Jump Stability",
    motionPattern: "hip_airplane",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 0, full_gym: 0 },
    equipmentVariants: {
      court_bodyweight: { title: "Fingertip Wall-Supported Airplane", setup: "Balance on soft bent knee, open pelvis away then close smoothly." },
      home_dumbbell: { title: "Freestanding Hip Airplane", setup: "Full glute-med stability without support." },
      full_gym: { title: "Weighted Airplane Hinge", setup: "Light kettlebell/DB hold for lateral hip armor." },
    },
    levels: {
      1: lv("L1 Supported", "Light wall/post touch", 2, "6/side", 6, 45, 5.5, 0),
      2: lv("L2 Free", "Freestanding balance control", 3, "6/side", 6, 45, 6.5, 0),
      3: lv("L3 Slow", "3s open/close rotational torque", 3, "5/side", 5, 60, 7, 0),
    },
    cues: ["Keep stance arch gripping floor strongly", "Rotate pelvis cleanly around stationary hip socket", "Maintain straight back-heel to head alignment"],
    commonFaults: ["Spinning shoulders instead of turning pelvis", "Locking standing knee straight"],
    swapPool: ["ex_cossack_adductor", "ex_couch_hip_flow"],
    painSwaps: { patellar: "ex_hip_airplane_control", achilles: "ex_hip_airplane_control" },
  },

  ex_deadbug_hollow: {
    id: "ex_deadbug_hollow",
    name: "Anti-Extension Pillar Brace",
    category: "mobility_core",
    targetZones: ["lower_back", "hips"],
    muscleBadge: "Force Transfer Core",
    motionPattern: "core_brace",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 6, full_gym: 10 },
    equipmentVariants: {
      court_bodyweight: { title: "Slow Contralateral Deadbug", setup: "Glue lower back flat into floor and extend opposite arm/leg." },
      home_dumbbell: { title: "DB Hollow Overhead Hold", setup: "Press weight skyward with zero lower-back gap." },
      full_gym: { title: "Hollow-Body Weighted Pulse / Slam", setup: "High-stiffness midline brace for heavy jumps." },
    },
    levels: {
      1: lv("L1 Deadbug", "Alternating controlled reach", 2, "10", 10, 45, 6, 0),
      2: lv("L2 Hollow Hold", "30s rock-solid hollow hold", 3, "30s hold", 30, 45, 7, 0),
      3: lv("L3 Loaded", "Weighted overhead deadbug", 3, "12", 12, 60, 7.5, 0),
    },
    cues: ["Press belly button flat against court â€” zero arch tunnel", "Exhale sharply as heel approaches floor", "Move limbs deliberately with quiet trunk"],
    commonFaults: ["Lower back popping off floor as heel drops", "Neck straining upward instead of tucked chin"],
    swapPool: ["ex_paloff_anti_rot", "ex_couch_hip_flow"],
    painSwaps: { patellar: "ex_deadbug_hollow", achilles: "ex_deadbug_hollow" },
  },

  ex_paloff_anti_rot: {
    id: "ex_paloff_anti_rot",
    name: "Suitcase & Anti-Rotation Core",
    category: "mobility_core",
    targetZones: ["lower_back", "hips"],
    muscleBadge: "Mid-Air Torque Lock",
    motionPattern: "core_brace",
    defaultLoadKg: { court_bodyweight: 0, home_dumbbell: 14, full_gym: 24 },
    equipmentVariants: {
      court_bodyweight: { title: "Side-Plank High-Knee Hold", setup: "Bridge hip crisp and pull top knee smoothly." },
      home_dumbbell: { title: "Single-Arm Suitcase March", setup: "Hold heavy DB one side, march slow without leaning." },
      full_gym: { title: "Cable/Band Pallof Press + Hold", setup: "Press out midline, resist sideways twist for 3s per rep." },
    },
    levels: {
      1: lv("L1 Plank", "25s clean side-plank/side", 2, "25s/side", 25, 45, 6.5, 0),
      2: lv("L2 March", "Anti-tilt loaded carry march", 3, "10/side", 10, 60, 7.5, 0),
      3: lv("L3 Heavy Lock", "Heavy single-arm march + press", 3, "12/side", 12, 60, 8, 0),
    },
    cues: ["Keep shoulders completely level like carrying a glass of water", "Brace sides + glutes together", "March slow with crisp single-leg pause"],
    commonFaults: ["Leaning away from single-side load", "Dropping hips forward in side plank"],
    swapPool: ["ex_deadbug_hollow", "ex_hip_airplane_control"],
    painSwaps: { patellar: "ex_paloff_anti_rot", achilles: "ex_paloff_anti_rot" },
  },
};

export const EXERCISE_LIST = Object.values(EXERCISES);

export function getExerciseSafe(id: string): ExerciseSpec {
  return EXERCISES[id] ?? EXERCISES.ex_tempo_squat!;
}
