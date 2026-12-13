import {
  CATALOG_PROGRAMS,
  computeCatalogFees,
  DIGITAL_SLOT_LABEL,
  findCatalogProgram,
  FLAGSHIP_PROGRAM_ID,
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
  FLAGSHIP_PROGRAM_ID,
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
  "jump-foundation": {
    blurb: "Complete 3-Tier Vertical Jump App (Beginner, Intermediate & Advanced) running online and without internet connection, with camera RSI Analyzer and Sleep + Nutrition Fueling.",
    detail: "One-Time Website Unlock · Works Online & Without Signal",
    benefit: "All 3 Tiers · Motion Demos · Jump Analyzer · Fueling",
    image: "/assets/photos/basketball-action.jpg",
    deliverables: [
      "Beginner, Intermediate & Advanced 4-Week x 5-Day Vertical Jump Plans (60 guided days)",
      "36 original FA Zone exercises with 60fps biomechanical motion loops & Court / DB / Full Gym swaps",
      "Built-in Camera Jump & RSI Analyzer (height cm/in, GCT, RSI, Sayers peak power)",
      "Personalized Sleep Cycle Optimizer, PH Meal & Macro Engine & Joint Readiness Pain Swaps",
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

export const FLAGSHIP_PROGRAM: BookingProgram = BOOKING_PROGRAMS[0]!;

export const SPORTS = [
  "Basketball (Guard / Wing)",
  "Basketball (Forward / Center)",
  "Volleyball (Outside / Opposite Spiker)",
  "Volleyball (Middle Blocker / Setter)",
  "Pickleball / Court Athlete",
  "Track / Combine / General Athlete",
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

export const DEFAULT_SOURCE_CHANNEL: SourceChannel = SOURCE_CHANNELS[5]!;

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
      "Submit your reference below; coaches confirm payment and unlock your FA Zone account lifetime access",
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
      "Submit your reference below so our coaches verify and unlock your account",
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
      "Paste the reference below to unlock full FA Zone App access upon coach confirmation",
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
      "Submit the reference below so coaches confirm and unlock your training app",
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
      "Your FA Zone account unlocks full training access right after PayMongo confirms",
    ],
  },
];

export function getPayMethodLabel(id: PayMethodId | string): string {
  const matched = PAY_METHODS.find((m) => m.id === id);
  if (matched) return matched.name;
  if (id === "cash") return "Cash On Site (Legacy)";
  return "Online Transfer";
}

export const DEFAULT_PAY_METHOD: PayMethod = PAY_METHODS[0]!;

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
  guardianName: string;
  guardianPhone: string;
  privacyConsent: boolean;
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
  guardianName: "",
  guardianPhone: "",
  privacyConsent: false,
  sport: "Basketball (Guard / Wing)",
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
  programId: "jump-foundation",
  date: null,
  time: DIGITAL_SLOT_LABEL,
  athlete: EMPTY_ATHLETE,
  method: "qrph",
  paymentReference: "",
  bookingNumber: null,
};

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
  BOOKING_PROGRAMS.find((p) => p.id === id) ?? FLAGSHIP_PROGRAM;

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
}

export const PAIN_TRACKS: PainTrackProtocol[] = [
  {
    id: "healthy",
    name: "Max-Flight Elasticity Track",
    painRangeLabel: "0-2 / 10 Tendon Load",
    targetIssue: "Healthy tendons ready for high-velocity plyometrics and contrast lifts",
    leadCoachId: "ralph",
    summary: "Full approach jump volume, depth jumps, and heavy contrast sets inside the FA Zone App.",
  },
  {
    id: "patellar",
    name: "Patellar & Quad Tendon Pain-Relief Track",
    painRangeLabel: "3-10 / 10 Front-Knee Load",
    targetIssue: "Jumper's knee discomfort around or below the kneecap",
    leadCoachId: "flight",
    summary: "Auto-swaps jumping exercises inside your workout player for 45-second Spanish squat isometrics and tempo split squats.",
  },
  {
    id: "achilles",
    name: "Achilles & Shin Splint Elasticity Track",
    painRangeLabel: "3-10 / 10 Achilles / Shin Stiffness",
    targetIssue: "Achilles stiffness or calf soreness from court volume",
    leadCoachId: "chen",
    summary: "Auto-swaps impact plyometrics for mid-range calf isometric holds and bent-knee soleus armor.",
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
  recommendedTier: "beginner" | "intermediate" | "advanced";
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
  const bw = Math.max(30, input.bodyweightKg || 70);
  const squat = Math.max(25, input.squatKg || 100);
  const powerClean = Math.max(20, input.powerCleanKg ?? Math.round(squat * 0.65));
  const standingCm = Math.max(25, input.standingVertCm || 58);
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
  const percentileRank = Math.min(99, Math.max(15, Math.round(((approachIn - 18) / 22) * 85 + 12)));

  let recommendedTier: "beginner" | "intermediate" | "advanced" = "beginner";
  if (pain >= 3 || strengthRatio < 1.35 || years < 1) {
    recommendedTier = "beginner";
  } else if (strengthRatio >= 1.75 && years >= 2) {
    recommendedTier = "advanced";
  } else {
    recommendedTier = "intermediate";
  }

  let primaryDeficit: DeficitKey = "REACTIVE_ELASTICITY";
  if (pain >= 3) primaryDeficit = "TENDON_PAIN";
  else if (strengthScore <= techniqueScore && strengthScore <= elasticityScore) primaryDeficit = "MAX_STRENGTH";
  else if (techniqueScore <= strengthScore && techniqueScore <= elasticityScore) primaryDeficit = "APPROACH_TECHNIQUE";

  const metrics = {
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
  };

  if (primaryDeficit === "TENDON_PAIN") {
    return {
      primaryDeficit,
      recommendedTier,
      headline: "Primary Limiter: Tendon Pain Inhibition",
      diagnosis: `Your tendon pain score (${pain}/10) causes your nervous system to brake during takeoff and landing. Clearing pain comes first.`,
      prescription:
        "Unlock the FA Zone App and begin Tier 1 (Beginner) with Spanish Squat Isometric auto-swaps active before advancing to depth drops.",
      recommendedProgramId: "jump-foundation",
      recommendedCoachId: "flight",
      recommendedPainTrackId: "patellar",
      percentileRank,
      metrics,
    };
  }

  if (primaryDeficit === "MAX_STRENGTH") {
    return {
      primaryDeficit,
      recommendedTier,
      headline: "Primary Limiter: Lower-Body Force Deficit",
      diagnosis: `Your squat-to-bodyweight ratio is ${strengthRatio}x BW (target: ${targetStrengthRatio}x BW). Adding force potential raises your jump ceiling fastest.`,
      prescription:
        `Start with the ${recommendedTier.toUpperCase()} Track inside the FA Zone App focusing on pause force squats, trap-bar contrast pulls, and clean single-leg work.`,
      recommendedProgramId: "jump-foundation",
      recommendedCoachId: "flight",
      recommendedPainTrackId: "healthy",
      percentileRank,
      metrics,
    };
  }

  if (primaryDeficit === "APPROACH_TECHNIQUE") {
    return {
      primaryDeficit,
      recommendedTier,
      headline: "Primary Limiter: Approach-to-Standing Conversion Deficit",
      diagnosis: `Your running approach adds +${approachGapCm} cm (+${approachGapIn} in) above your standing jump (target: +15.2 cm / +6.0 in).`,
      prescription:
        `Run the ${recommendedTier.toUpperCase()} Track Day 2 penultimate gather progressions with Coach Ralph Carillo's motion demos inside the FA Zone App.`,
      recommendedProgramId: "jump-foundation",
      recommendedCoachId: "ralph",
      recommendedPainTrackId: "healthy",
      percentileRank,
      metrics,
    };
  }

  return {
    primaryDeficit,
    recommendedTier,
    headline: "Primary Limiter: Reactive Tendon Elasticity (RSI) Deficit",
    diagnosis: `Your strength base (${strengthRatio}x BW) outpaces reactive elastic recoil. Cutting ground contact time unlocks higher flight.`,
    prescription:
      `Select the ${recommendedTier.toUpperCase()} Track inside the FA Zone App for stiff-ankle pogos, sub-200 ms depth rebounds, and Drop Jump RSI checks.`,
    recommendedProgramId: "jump-foundation",
    recommendedCoachId: "chen",
    recommendedPainTrackId: "healthy",
    percentileRank,
    metrics,
  };
}
