import {
  CATALOG_PROGRAMS,
  computeCatalogFees,
  DIGITAL_SLOT_LABEL,
  findCatalogProgram,
  isCourtRentalMode,
  TIME_SLOTS,
  type CoachId,
  type PainTrackId,
  type PayMethodId,
  type ProgramId,
  type ProgramMode,
  type SourceChannelId,
} from "../shared/catalog";
import { getCoachById } from "./config";

export {
  DIGITAL_SLOT_LABEL,
  isCourtRentalMode,
  TIME_SLOTS,
  type CoachId,
  type PainTrackId,
  type PayMethodId,
  type ProgramId,
  type ProgramMode,
  type SourceChannelId,
};

export interface BookingProgram {
  id: ProgramId;
  name: string;
  mode: ProgramMode;
  price: number;
  duration: string;
  maxCapacity: number;
  includedGymCredits: number;
  defaultCoachId: CoachId;
  blurb: string;
  detail: string;
  benefit: string;
  image: string;
  deliverables: string[];
}

const PROGRAM_MARKETING: Record<
  ProgramId,
  {
    blurb: string;
    detail: string;
    benefit: string;
    image: string;
    deliverables: string[];
  }
> = {
  assessment: {
    blurb: "Standing reach, countermovement jump, approach vertical test, and landing screen at the North Caloocan court.",
    detail: "Best First Step · In-Person",
    benefit: "Baseline numbers + custom phase assignment",
    image: "/assets/photos/volleyball-team.jpg",
    deliverables: [
      "Standing reach and approach touch measurement in cm and inches",
      "One-foot vs. two-foot takeoff video breakdown",
      "Ankle and patellar tendon readiness check",
    ],
  },
  training: {
    blurb: "Penultimate stride timing, arm swing speed, lob timing, and rim-finish progression (1-on-1 or partner clinic).",
    detail: "Rim Chasers · Max 2 Athletes",
    benefit: "+10 to 20 cm (+4 to 8 in) approach gains",
    image: "/assets/photos/basketball-action.jpg",
    deliverables: [
      "Penultimate step braking and upward force transfer",
      "Low-rim to 3.05 m (10 ft) dunk progression with Coach Ralph Carillo",
      "Trap-bar and contrast power blocks",
    ],
  },
  private: {
    blurb: "Private 1-on-1 session tailored to your takeoff style, sport position, tendon history, and game schedule.",
    detail: "1:1 Private Session · Solo",
    benefit: "Dedicated coaching with Chen, Flight, or Ralph",
    image: "/assets/photos/basketball-training.jpg",
    deliverables: [
      "60 minutes of undivided 1-on-1 floor and rack coaching",
      "Frame-by-frame plant angle and knee-tracking correction",
      "Custom weekly load adjustment in your Athlete Portal",
    ],
  },
  digital: {
    blurb: "Instant Athlete Portal access to our 3-phase vertical jump curriculum with daily drills, sets, reps, and jump logging.",
    detail: "Online Only · Train Anywhere",
    benefit: "Structured 8-week phone curriculum",
    image: "/assets/photos/volleyball-jump.jpg",
    deliverables: [
      "12 core drills across 3 progressive phases",
      "Cues from Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza",
      "Interactive drill checklist and weekly vertical jump tracker",
    ],
  },
  hybrid: {
    blurb: "Full 8-Week Digital Jump Program plus 4 scheduled 1-on-1 or clinic sessions at the Thunderbird court.",
    detail: "Complete Package · Best Value",
    benefit: "Digital program + 4 coached court sessions",
    image: "/assets/photos/court.jpg",
    deliverables: [
      "Full 8-Week Built-In Digital Jump Program",
      "4 In-Person Court Facility sessions (Baseline Assessment + 3 Private / Rim Attack sessions)",
      "Priority Vertec re-tests and video form reviews",
    ],
  },
  pickleball: {
    blurb: "Private 60-minute Thunderbird court rental with regulation pickleball net included for 5 to 10 players.",
    detail: "Court Rental · 5–10 Players",
    benefit: "Exclusive 1-hour pickleball court slot",
    image: "/assets/photos/fa-zone-pickleball.jpg",
    deliverables: [
      "Full hour private access to the Thunderbird pickleball court (5 to 10 players)",
      "Regulation net setup ready prior to check-in",
      "Zero double-booking with jump coaching sessions",
    ],
  },
  halfcourt: {
    blurb: "Private 60-minute basketball half-court rental at ₱300/hr for up to 8 players, or ₱50 per head during open front-desk hours.",
    detail: "Court Rental · Up to 8 Players",
    benefit: "₱300/hr private slot · ₱50/head walk-in",
    image: "/assets/photos/fa-zone-facility.jpg",
    deliverables: [
      "Full hour private half-court access for up to 8 players at ₱300/hr",
      "₱50 per head walk-in open-court option at Thunderbird front desk",
      "Regulation 3.05 m (10 ft) rim with zero overlap against coaching sessions",
    ],
  },
};

export const BOOKING_PROGRAMS: BookingProgram[] = CATALOG_PROGRAMS.map((cat) => {
  const mkt = PROGRAM_MARKETING[cat.id];
  return {
    id: cat.id,
    name: cat.name,
    mode: cat.mode,
    price: cat.pricePhp,
    duration: cat.duration,
    maxCapacity: cat.maxCapacity,
    includedGymCredits: cat.includedGymCredits,
    defaultCoachId: cat.defaultCoachId,
    ...mkt,
  };
});

export const TRAINING_PROGRAMS: BookingProgram[] = BOOKING_PROGRAMS.filter((p) => p.mode !== "COURT_RENTAL");
export const COURT_RENTAL_PROGRAMS: BookingProgram[] = BOOKING_PROGRAMS.filter((p) => p.mode === "COURT_RENTAL");

export const SPORTS = [
  "Basketball (Guard / Wing)",
  "Basketball (Forward / Center)",
  "Volleyball (Outside / Opposite Spiker)",
  "Volleyball (Middle Blocker / Setter)",
  "Pickleball / Court Athlete",
  "Track / Court Combine Athlete",
] as const;

export interface SourceChannel {
  id: SourceChannelId;
  label: string;
  shortLabel: string;
  deepLinkParam: string;
}

export const SOURCE_CHANNELS: SourceChannel[] = [
  { id: "messenger", label: "Facebook Messenger DM", shortLabel: "Messenger", deepLinkParam: "messenger" },
  { id: "instagram", label: "Instagram DM / Bio Link", shortLabel: "Instagram", deepLinkParam: "ig" },
  { id: "tiktok", label: "TikTok Bio / Video Link", shortLabel: "TikTok", deepLinkParam: "tiktok" },
  { id: "facebook", label: "FA Zone Facebook Page", shortLabel: "Facebook", deepLinkParam: "fb" },
  { id: "walkin", label: "Gym Front Desk Walk-In QR", shortLabel: "Walk-In", deepLinkParam: "walkin" },
  { id: "web", label: "Direct Website Visit", shortLabel: "Direct Web", deepLinkParam: "web" },
];

export const DEFAULT_SOURCE_CHANNEL: SourceChannel = SOURCE_CHANNELS[5] ?? {
  id: "web",
  label: "Direct Website Visit",
  shortLabel: "Direct Web",
  deepLinkParam: "web",
};

export const normalizeSourceChannel = (raw?: string | null): SourceChannelId => {
  if (!raw) return "web";
  const s = raw.toLowerCase();
  if (s === "messenger" || s === "m" || s === "msg") return "messenger";
  if (s === "ig" || s === "instagram") return "instagram";
  if (s === "tt" || s === "tiktok") return "tiktok";
  if (s === "fb" || s === "facebook") return "facebook";
  if (s === "walkin" || s === "qr" || s === "gym") return "walkin";
  return "web";
};

export interface PayMethod {
  id: PayMethodId;
  name: string;
  badge?: string;
  hint: string;
  athleteFeeRate: number;
  fixedFeePhp: number;
  recommended?: boolean;
  steps: string[];
}

export const PAY_METHODS: PayMethod[] = [
  {
    id: "qrph",
    name: "QR Ph Merchant Transfer (GCash, Maya, BPI, UnionBank, GoTyme)",
    badge: "0% Extra Fee · Recommended",
    hint: "Scan the FA Zone QR or transfer via any PH bank/e-wallet app, then enter your reference number below.",
    athleteFeeRate: 0,
    fixedFeePhp: 0,
    recommended: true,
    steps: [
      "Scan the FA Zone QR Ph code or send to the verified account details below",
      "Save a screenshot of your confirmation and copy the Transaction Reference Number",
      "Enter your reference number here and submit; coaches confirm bookings within operating hours (or message us on Messenger to verify fast)",
    ],
  },
  {
    id: "gcash",
    name: "GCash App Transfer",
    badge: "0% Extra Fee",
    hint: "Send via GCash Express Send or QR Ph, then submit your GCash Ref No. for coach verification.",
    athleteFeeRate: 0,
    fixedFeePhp: 0,
    steps: [
      "Open GCash and send the exact peso amount using the FA Zone QR or account number",
      "Copy the 13-digit GCash Reference Number from your receipt",
      "Submit your reference number below and send the screenshot on Messenger if booking within 24 hours",
    ],
  },
  {
    id: "maya",
    name: "Maya Wallet Transfer",
    badge: "0% Extra Fee",
    hint: "Send via Maya Scan to Pay or wallet transfer, then submit your Reference ID.",
    athleteFeeRate: 0,
    fixedFeePhp: 0,
    steps: [
      "Open Maya and scan the FA Zone QR code",
      "Copy the Maya Transaction Reference ID after sending",
      "Paste the reference below to lock your booking under coach verification",
    ],
  },
  {
    id: "dob",
    name: "InstaPay / PESONet Bank Transfer (BPI / UnionBank / BDO / GoTyme)",
    badge: "0% Extra Fee",
    hint: "Transfer from any PH mobile banking app using QR Ph and submit your InstaPay trace number.",
    athleteFeeRate: 0,
    fixedFeePhp: 0,
    steps: [
      "Use InstaPay or Scan to Pay inside BPI, UnionBank, BDO, or GoTyme",
      "Save your reference number and receipt screenshot",
      "Submit the reference below so our coaching desk confirms your pass",
    ],
  },
  {
    id: "card",
    name: "Credit or Debit Card (Visa / Mastercard)",
    badge: "+3.5% + ₱15 Gateway Fee",
    hint: "Instant checkout via PayMongo Hosted Checkout (requires active PayMongo gateway mode).",
    athleteFeeRate: 0.035,
    fixedFeePhp: 15,
    steps: [
      "Proceed to PayMongo Hosted Checkout on the next screen",
      "Authorize with Visa or Mastercard via 3DS verification",
      "Your booking pass and Athlete Portal activate right after PayMongo confirms",
    ],
  },
  {
    id: "cash",
    name: "Cash On Site (North Caloocan Front Desk Hold)",
    badge: "In-Person Sessions Only",
    hint: "Hold your Thunderbird court slot now and pay cash 15 minutes before class. Disabled for Digital-only purchases.",
    athleteFeeRate: 0,
    fixedFeePhp: 0,
    steps: [
      "Your North Caloocan slot is held under status CASH HOLD",
      "Arrive 15 minutes before your session to settle at the front desk",
      "Send a quick Messenger notice if you run late so we keep your slot",
    ],
  },
];

export const DEFAULT_PAY_METHOD: PayMethod = PAY_METHODS[0] ?? {
  id: "qrph",
  name: "QR Ph Merchant Transfer",
  hint: "Send via QR Ph and submit your reference number.",
  athleteFeeRate: 0,
  fixedFeePhp: 0,
  steps: ["Pay via QR Ph and submit reference number."],
};

export type RimStatus =
  | "Below backboard / net"
  | "Touching backboard / 2.24 m women's net"
  | "Grazing 3.05 m (10 ft) rim / 2.43 m men's net"
  | "Dunking / above-antenna spiker";

export type TakeoffStyle = "One-Foot Jumper" | "Two-Foot Jumper" | "Hybrid / Both";

export interface AthleteInfo {
  fullName: string;
  age: string;
  guardianConsent: boolean;
  sport: string;
  phone: string;
  email: string;
  height: string;
  weight: string;
  standingReach: string;
  currentVertical: string;
  rimStatus: RimStatus;
  takeoffStyle: TakeoffStyle;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  coachId: CoachId;
  injuryNotes: string;
}

export const EMPTY_ATHLETE: AthleteInfo = {
  fullName: "",
  age: "",
  guardianConsent: false,
  sport: "",
  phone: "",
  email: "",
  height: "",
  weight: "",
  standingReach: "",
  currentVertical: "",
  rimStatus: "Below backboard / net",
  takeoffStyle: "Two-Foot Jumper",
  sourceChannel: "web",
  socialHandle: "",
  coachId: "flight",
  injuryNotes: "",
};

export interface BookingState {
  programId: ProgramId | null;
  date: string | null;
  time: string | null;
  athlete: AthleteInfo;
  method: PayMethodId | null;
  paymentReference: string;
  bookingNumber: string | null;
}

export const EMPTY_BOOKING: BookingState = {
  programId: null,
  date: null,
  time: null,
  athlete: EMPTY_ATHLETE,
  method: "qrph",
  paymentReference: "",
  bookingNumber: null,
};

export interface WorkoutDrill {
  id: string;
  name: string;
  setsReps: string;
  plyoContacts?: number;
  rest: string;
  coachId: CoachId;
  cue: string;
}

export interface ProgramPhase {
  id: string;
  phaseNumber: number;
  weeksLabel: string;
  title: string;
  leadCoachId: CoachId;
  objective: string;
  daysPerWeek: number;
  drills: WorkoutDrill[];
}

export const JUMP_CURRICULUM: ProgramPhase[] = [
  {
    id: "phase-1",
    phaseNumber: 1,
    weeksLabel: "Weeks 1-2",
    title: "Tendon Stiffness, Ankle Bounce & Landing Mechanics",
    leadCoachId: "chen",
    objective: "Build Achilles and patellar tendon elasticity while preventing knee valgus on two-foot and one-foot landings.",
    daysPerWeek: 3,
    drills: [
      {
        id: "p1-d1",
        name: "Pogo Hops (Stiff-Ankle Contacts)",
        setsReps: "4 sets x 20 contacts",
        plyoContacts: 80,
        rest: "60 sec",
        coachId: "chen",
        cue: "Keep knees soft and rebound off the ball of each foot like a spring with short ground contact.",
      },
      {
        id: "p1-d2",
        name: "Altitude Drop Landings (45 cm / 18 in Box)",
        setsReps: "4 sets x 5 reps",
        plyoContacts: 20,
        rest: "90 sec",
        coachId: "flight",
        cue: "Step off the box and stick a quiet landing in your exact takeoff stance with hips back.",
      },
      {
        id: "p1-d3",
        name: "Isometric Spanish Squat Hold (Patellar Tendon Load)",
        setsReps: "4 sets x 45 sec hold",
        rest: "90 sec",
        coachId: "flight",
        cue: "Push shins vertical against the strap and hold a 90-degree knee angle to build patellar tendon tolerance.",
      },
      {
        id: "p1-d4",
        name: "Penultimate Step Rhythm Dry-Runs",
        setsReps: "3 sets x 6 approaches",
        plyoContacts: 18,
        rest: "60 sec",
        coachId: "ralph",
        cue: "Use a long-short rhythm: lower your hips on the second-to-last step, punch your block foot ahead, and swing both arms fast overhead.",
      },
    ],
  },
  {
    id: "phase-2",
    phaseNumber: 2,
    weeksLabel: "Weeks 3-5",
    title: "Max Lower-Body Force & Approach Braking Power",
    leadCoachId: "flight",
    objective: "Raise vertical ground force with heavy contrast lifts paired with max-intent approach jumps.",
    daysPerWeek: 3,
    drills: [
      {
        id: "p2-d1",
        name: "Trap-Bar Deadlift (Explosive Concentric)",
        setsReps: "4 sets x 4 reps @ 82% 1RM",
        rest: "2.5 min",
        coachId: "flight",
        cue: "Drive the floor away fast on every rep and pause dead-stop between reps.",
      },
      {
        id: "p2-d2",
        name: "Contrast Box Jumps (Post-Activation Potentiation)",
        setsReps: "4 sets x 3 max-height jumps",
        plyoContacts: 12,
        rest: "2.5 min",
        coachId: "flight",
        cue: "Jump 60 seconds after your Trap-Bar set so your nervous system recruits fast-twitch fibers at peak speed.",
      },
      {
        id: "p2-d3",
        name: "Rear-Foot Elevated Split Squat Jumps",
        setsReps: "3 sets x 5 reps per leg",
        plyoContacts: 30,
        rest: "90 sec",
        coachId: "chen",
        cue: "Push through your front midfoot and drive both arms up at peak height.",
      },
      {
        id: "p2-d4",
        name: "Three-Step Approach Max Rim / Vertec Touches",
        setsReps: "4 sets x 4 touches",
        plyoContacts: 16,
        rest: "2 min",
        coachId: "ralph",
        cue: "Measure your highest Vertec vane or net touch on every rep; stop the set if touch height drops more than 2.5 cm (1 in).",
      },
    ],
  },
  {
    id: "phase-3",
    phaseNumber: 3,
    weeksLabel: "Weeks 6-8",
    title: "Peak Reactive Bounce, Depth Jumps & Rim Finishes",
    leadCoachId: "ralph",
    objective: "Convert gym strength into fast approach takeoff speed, lob timing, and peak game vertical.",
    daysPerWeek: 3,
    drills: [
      {
        id: "p3-d1",
        name: "Depth Jumps to Rim Target (45-60 cm Box)",
        setsReps: "4 sets x 4 reps",
        plyoContacts: 16,
        rest: "2.5 min",
        coachId: "flight",
        cue: "Rebound off the court under 0.20 seconds and reach both hands toward the target.",
      },
      {
        id: "p3-d2",
        name: "Self-Lob & Two-Foot / One-Foot Dunk Progression",
        setsReps: "5 sets x 3 attempts",
        plyoContacts: 15,
        rest: "2 min",
        coachId: "ralph",
        cue: "Bounce the lob high off the iron, accelerate through your final two steps, and meet the ball at peak reach.",
      },
      {
        id: "p3-d3",
        name: "Max-Velocity Approach Takeoff & Rim Hang",
        setsReps: "4 sets x 4 sequences",
        plyoContacts: 16,
        rest: "90 sec",
        coachId: "chen",
        cue: "Carry sprint speed into a crisp penultimate stride, plant hard, and explode upward.",
      },
      {
        id: "p3-d4",
        name: "Barbell Velocity Quarter-Squat (Speed-Strength)",
        setsReps: "4 sets x 3 reps @ 65% 1RM",
        rest: "2 min",
        coachId: "flight",
        cue: "Match the knee angle of your jump plant and drive hips fast to lockout.",
      },
    ],
  },
];

export const DEFAULT_PROGRAM_PHASE: ProgramPhase = JUMP_CURRICULUM[0]!;

export const peso = (n: number) =>
  "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

export const toCm = (inches: number) => Math.round(inches * 2.54 * 10) / 10;
export const toIn = (cm: number) => Math.round((cm / 2.54) * 10) / 10;

export const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const fromISO = (iso: string) => {
  const [yRaw, mRaw, dRaw] = iso.split("-").map(Number);
  const y = yRaw && Number.isFinite(yRaw) ? yRaw : 2026;
  const m = mRaw && Number.isFinite(mRaw) ? mRaw : 1;
  const d = dRaw && Number.isFinite(dRaw) ? dRaw : 1;
  return new Date(y, m - 1, d);
};

export const longDate = (iso: string) =>
  fromISO(iso).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

export const getProgram = (id: ProgramId | null): BookingProgram | null =>
  BOOKING_PROGRAMS.find((p) => p.id === id) ?? null;

export const getFees = (programId: ProgramId | null, method: PayMethodId | null) =>
  computeCatalogFees(programId, method);

export const getAssignedCoachName = (coachId?: CoachId | null, programId?: ProgramId | null) => {
  if (coachId) return getCoachById(coachId).name;
  const prog = findCatalogProgram(programId ?? null);
  return getCoachById(prog?.defaultCoachId ?? "flight").name;
};

export interface PainTrackProtocol {
  id: PainTrackId;
  name: string;
  painRangeLabel: string;
  targetIssue: string;
  leadCoachId: CoachId;
  summary: string;
  dailyProtocol: {
    drill: string;
    dosage: string;
    loadCue: string;
  }[];
}

export const PAIN_TRACKS: PainTrackProtocol[] = [
  {
    id: "healthy",
    name: "Max-Flight Elasticity Track",
    painRangeLabel: "0-2 / 10 Morning Tendon Pain",
    targetIssue: "Healthy tendons ready for high-velocity plyometrics and contrast lifts",
    leadCoachId: "ralph",
    summary: "Full approach jump volume, depth jumps, and heavy trap-bar contrast sets to raise your vertical.",
    dailyProtocol: [
      {
        drill: "Pre-Session Isometric Spanish Squat Warmup",
        dosage: "2 sets x 30 sec hold",
        loadCue: "Prime the patellar tendon before touching the court.",
      },
      {
        drill: "Max Approach Rim & Vertec Touches",
        dosage: "4 sets x 4 max-intent jumps",
        loadCue: "Stop the session if peak touch drops more than 2.5 cm (1 in).",
      },
    ],
  },
  {
    id: "patellar",
    name: "Patellar & Quad Tendon Pain-Relief Track",
    painRangeLabel: "3-10 / 10 Morning Knee Pain (Jumper's Knee)",
    targetIssue: "Front-knee soreness above or below the kneecap during takeoff and landing",
    leadCoachId: "flight",
    summary: "7-day pain-reduction protocol pairing heavy isometric holds with slow-tempo tendon loading before reactive jumps return.",
    dailyProtocol: [
      {
        drill: "Heavy Isometric Leg Extension / Spanish Squat",
        dosage: "5 sets x 45 sec hold @ 70% max",
        loadCue: "Hold a 60-degree knee angle; rest 2 minutes between sets for tendon pain relief.",
      },
      {
        drill: "3-Second Tempo Split Squat (Zero Bounce at Bottom)",
        dosage: "4 sets x 6 reps per leg",
        loadCue: "Keep your front shin vertical so load transfers across the patellar tendon without shearing.",
      },
      {
        drill: "Low-Impact Box Step-Off Deceleration",
        dosage: "3 sets x 5 controlled sticks",
        loadCue: "Absorb through hips and glutes rather than slamming knees forward.",
      },
    ],
  },
  {
    id: "achilles",
    name: "Achilles & Shin Splint Elasticity Track",
    painRangeLabel: "3-10 / 10 Lower-Leg / Ankle Stiffness",
    targetIssue: "Shin splints or Achilles soreness after heavy court minutes",
    leadCoachId: "chen",
    summary: "Rebuilds soleus, calf, and tibialis load capacity so your ankles act like stiff springs.",
    dailyProtocol: [
      {
        drill: "Bent-Knee Soleus Isometric Calf Raise",
        dosage: "4 sets x 45 sec hold",
        loadCue: "Bend the knee 25 degrees to target the soleus muscle that absorbs landing shock.",
      },
      {
        drill: "Tibialis Wall Raises & Ankle Inversion Holds",
        dosage: "3 sets x 15 controlled reps",
        loadCue: "Pause 1 full second at top dorsiflexion to shield shins from hard court impact.",
      },
      {
        drill: "Low-Amplitude Sub-Max Pogo Rhythm",
        dosage: "3 sets x 15 soft contacts",
        loadCue: "Keep tendon discomfort under 3/10 and stay tall on your midfoot.",
      },
    ],
  },
];

export const DEFAULT_PAIN_TRACK: PainTrackProtocol = PAIN_TRACKS[0]!;

export interface DeficitInput {
  standingVertCm: number;
  approachVertCm: number;
  bodyweightKg: number;
  squatKg: number;
  powerCleanKg?: number;
  trainingYears?: number;
  rsi?: number | null;
  kneePainScore: number;
}

export type DeficitKey = "TENDON_PAIN" | "MAX_STRENGTH" | "APPROACH_TECHNIQUE" | "REACTIVE_ELASTICITY";

export interface DeficitAnalysisResult {
  primaryDeficit: DeficitKey;
  headline: string;
  diagnosis: string;
  prescription: string;
  recommendedProgramId: ProgramId;
  recommendedCoachId: CoachId;
  recommendedPainTrackId: PainTrackId;
  percentileRank: number;
  metrics: {
    strengthRatio: number;
    targetStrengthRatio: number;
    strengthScore: number;
    powerCleanRatio: number;
    approachGapCm: number;
    approachGapIn: number;
    targetApproachGapCm: number;
    techniqueScore: number;
    elasticityScore: number;
    tendonHealthScore: number;
  };
}

export function analyzeJumpDeficit(input: DeficitInput): DeficitAnalysisResult {
  const bw = Math.max(40, input.bodyweightKg || 70);
  const squat = Math.max(30, input.squatKg || 100);
  const powerClean = Math.max(20, input.powerCleanKg ?? Math.round(squat * 0.65));
  const standingCm = Math.max(30, input.standingVertCm || 58);
  const approachCm = Math.max(standingCm, input.approachVertCm || standingCm + 10);
  const pain = Math.min(10, Math.max(0, input.kneePainScore ?? 0));
  const years = Math.max(0, input.trainingYears ?? 1);

  const approachIn = toIn(approachCm);
  const standingIn = toIn(standingCm);

  const strengthRatio = Math.round((squat / bw) * 100) / 100;
  const powerCleanRatio = Math.round((powerClean / bw) * 100) / 100;
  const targetStrengthRatio = 1.9;
  const strengthScore = Math.min(100, Math.max(18, Math.round((strengthRatio / targetStrengthRatio) * 100)));

  const approachGapCm = Math.round((approachCm - standingCm) * 10) / 10;
  const approachGapIn = Math.round((approachIn - standingIn) * 10) / 10;
  const targetApproachGapCm = 15.2;
  const techniqueScore = Math.min(100, Math.max(20, Math.round((approachGapCm / targetApproachGapCm) * 100)));

  const expectedVertFromStrengthIn = 18 + strengthRatio * 8.5 + Math.min(1.5, years * 0.25);
  let elasticityScore = Math.min(100, Math.max(22, Math.round((approachIn / Math.max(22, expectedVertFromStrengthIn)) * 84)));
  if (typeof input.rsi === "number" && input.rsi > 0) {
    const measuredRsiScore = Math.min(100, Math.max(20, Math.round((input.rsi / 2.6) * 85)));
    const cleanScore = Math.min(100, Math.max(20, Math.round((powerCleanRatio / 1.25) * 90)));
    elasticityScore = Math.round(measuredRsiScore * 0.6 + cleanScore * 0.25 + elasticityScore * 0.15);
  } else {
    const cleanScore = Math.min(100, Math.max(20, Math.round((powerCleanRatio / 1.25) * 90)));
    elasticityScore = Math.round(elasticityScore * 0.7 + cleanScore * 0.3);
  }

  const tendonHealthScore = Math.max(10, 100 - pain * 11);

  const percentileRank = Math.min(
    99,
    Math.max(15, Math.round(((approachIn - 18) / 22) * 85 + 12))
  );

  let primaryDeficit: DeficitKey = "REACTIVE_ELASTICITY";
  if (pain >= 3) {
    primaryDeficit = "TENDON_PAIN";
  } else if (strengthScore <= techniqueScore && strengthScore <= elasticityScore) {
    primaryDeficit = "MAX_STRENGTH";
  } else if (techniqueScore <= strengthScore && techniqueScore <= elasticityScore) {
    primaryDeficit = "APPROACH_TECHNIQUE";
  }

  if (primaryDeficit === "TENDON_PAIN") {
    return {
      primaryDeficit,
      headline: "Primary Limiter: Tendon Pain Inhibition",
      diagnosis: `Your tendon pain score (${pain}/10) causes your nervous system to brake during takeoff and landing. Clearing pain comes first.`,
      prescription:
        "Begin with our 7-Day Tendon Pain-Relief Track (45-second Spanish squat isometrics and tempo split squats) alongside Coach Flight Albiso before ramping reactive depth jumps.",
      recommendedProgramId: "hybrid",
      recommendedCoachId: "flight",
      recommendedPainTrackId: "patellar",
      percentileRank,
      metrics: {
        strengthRatio,
        targetStrengthRatio,
        strengthScore,
        powerCleanRatio,
        approachGapCm,
        approachGapIn,
        targetApproachGapCm,
        techniqueScore,
        elasticityScore,
        tendonHealthScore,
      },
    };
  }

  if (primaryDeficit === "MAX_STRENGTH") {
    return {
      primaryDeficit,
      headline: "Primary Limiter: Lower-Body Force Deficit",
      diagnosis: `Your squat-to-bodyweight ratio is ${strengthRatio}x BW (target: ${targetStrengthRatio}x BW for high flight). You already convert force well, so building raw strength raises your ceiling fastest.`,
      prescription:
        "Book a Vertical Jump & Reach Assessment with Coach Flight Albiso and build Phase 2 heavy trap-bar contrast pairs.",
      recommendedProgramId: "assessment",
      recommendedCoachId: "flight",
      recommendedPainTrackId: "healthy",
      percentileRank,
      metrics: {
        strengthRatio,
        targetStrengthRatio,
        strengthScore,
        powerCleanRatio,
        approachGapCm,
        approachGapIn,
        targetApproachGapCm,
        techniqueScore,
        elasticityScore,
        tendonHealthScore,
      },
    };
  }

  if (primaryDeficit === "APPROACH_TECHNIQUE") {
    return {
      primaryDeficit,
      headline: "Primary Limiter: Approach-to-Standing Conversion Deficit",
      diagnosis: `Your running approach adds +${approachGapCm} cm (+${approachGapIn} in) above your standing jump (target: +15.2 cm / +6.0 in). You lose horizontal speed at the plant.`,
      prescription:
        "Train penultimate stride lowering, block-foot punch, and double-arm swing timing with Coach Ralph Carillo in the First-Dunk & Rim Attack Clinic.",
      recommendedProgramId: "training",
      recommendedCoachId: "ralph",
      recommendedPainTrackId: "healthy",
      percentileRank,
      metrics: {
        strengthRatio,
        targetStrengthRatio,
        strengthScore,
        powerCleanRatio,
        approachGapCm,
        approachGapIn,
        targetApproachGapCm,
        techniqueScore,
        elasticityScore,
        tendonHealthScore,
      },
    };
  }

  return {
    primaryDeficit,
    headline: "Primary Limiter: Reactive Tendon Elasticity (RSI) Deficit",
    diagnosis: `Your strength base (${strengthRatio}x BW squat, ${powerCleanRatio}x BW clean) outpaces your reactive spring. Shortening ground contact time unlocks your strength off the floor.`,
    prescription:
      "Train 1-on-1 reactive pogo stiffness, sub-0.20s depth jumps, and approach takeoff speed with Coach Chen Mendoza.",
    recommendedProgramId: "private",
    recommendedCoachId: "chen",
    recommendedPainTrackId: "healthy",
    percentileRank,
    metrics: {
      strengthRatio,
      targetStrengthRatio,
      strengthScore,
      powerCleanRatio,
      approachGapCm,
      approachGapIn,
      targetApproachGapCm,
      techniqueScore,
      elasticityScore,
      tendonHealthScore,
    },
  };
}
