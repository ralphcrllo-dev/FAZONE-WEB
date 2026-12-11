// Canonical shared catalog imported by both frontend and Vercel /api/* handlers.
// Zero browser/Node globals so pricing and capacities cannot drift.

export type CoachId = "flight" | "ralph" | "chen";
export type ProgramId =
  | "assessment"
  | "training"
  | "private"
  | "digital"
  | "hybrid"
  | "pickleball"
  | "halfcourt";
export type ProgramMode = "FACILITY_SESSION" | "DIGITAL_PROGRAM" | "HYBRID_PASS" | "COURT_RENTAL";
export type PayMethodId = "qrph" | "dob" | "maya" | "gcash" | "card" | "cash";
export type SourceChannelId = "messenger" | "instagram" | "tiktok" | "facebook" | "walkin" | "web";
export type PainTrackId = "healthy" | "patellar" | "achilles";

export const VALID_COACH_IDS: readonly CoachId[] = ["flight", "ralph", "chen"] as const;
export const VALID_PROGRAM_IDS: readonly ProgramId[] = [
  "assessment",
  "training",
  "private",
  "digital",
  "hybrid",
  "pickleball",
  "halfcourt",
] as const;
// VALID_PAY_METHODS includes historical DB values for schema parity; active checkout uses ONLINE_MANUAL_PAY_METHODS
export const VALID_PAY_METHODS: readonly PayMethodId[] = ["qrph", "dob", "maya", "gcash", "card", "cash"] as const;
export const ONLINE_MANUAL_PAY_METHODS: readonly PayMethodId[] = ["qrph", "gcash", "maya", "dob"] as const;
export const VALID_SOURCE_CHANNELS: readonly SourceChannelId[] = ["messenger", "instagram", "tiktok", "facebook", "walkin", "web"] as const;
export const VALID_PAIN_TRACKS: readonly PainTrackId[] = ["healthy", "patellar", "achilles"] as const;

export const MIN_ATHLETE_AGE = 4;
export const MAX_ATHLETE_AGE = 99;
export const BOOKING_HOLD_TTL_MS = 25 * 60 * 1000;
export const MAX_UNPAID_ACTIVE_HOLDS = 2;
export const CASH_HOLD_ENABLED = false;
export const BOOKING_CODE_REGEX = /^FAZ-\d{6}-[A-Z0-9]{4,12}$/;

// 1-hour court schedule blocks (8:00 AM - 8:00 PM Mon-Sat) prevent Coaching vs. Rental overlaps cleanly
export const TIME_SLOTS = [
  "8:00 AM",
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
  "7:00 PM",
] as const;
export const DIGITAL_SLOT_LABEL = "Instant Portal Unlock";

export interface CatalogProgram {
  id: ProgramId;
  name: string;
  mode: ProgramMode;
  pricePhp: number;
  duration: string;
  maxCapacity: number;
  includedGymCredits: number;
  defaultCoachId: CoachId;
}

export const CATALOG_PROGRAMS: readonly CatalogProgram[] = [
  {
    id: "assessment",
    name: "Vertical Jump & Reach Assessment",
    mode: "FACILITY_SESSION",
    pricePhp: 500,
    duration: "60 min",
    maxCapacity: 2,
    includedGymCredits: 1,
    defaultCoachId: "flight",
  },
  {
    id: "training",
    name: "First-Dunk & Rim Attack Clinic",
    mode: "FACILITY_SESSION",
    pricePhp: 1200,
    duration: "90 min",
    maxCapacity: 2,
    includedGymCredits: 1,
    defaultCoachId: "ralph",
  },
  {
    id: "private",
    name: "1-on-1 Private Flight Coaching",
    mode: "FACILITY_SESSION",
    pricePhp: 2000,
    duration: "60 min",
    maxCapacity: 1,
    includedGymCredits: 1,
    defaultCoachId: "chen",
  },
  {
    id: "digital",
    name: "8-Week Built-In Digital Jump Program",
    mode: "DIGITAL_PROGRAM",
    pricePhp: 1499,
    duration: "8 Weeks Self-Paced",
    maxCapacity: 99,
    includedGymCredits: 0,
    defaultCoachId: "ralph",
  },
  {
    id: "hybrid",
    name: "8-Week Hybrid Flight Pass",
    mode: "HYBRID_PASS",
    pricePhp: 3499,
    duration: "8 Weeks + 4 Gym Sessions",
    maxCapacity: 2,
    includedGymCredits: 4,
    defaultCoachId: "flight",
  },
  {
    id: "pickleball",
    name: "Pickleball Court Rental",
    mode: "COURT_RENTAL",
    pricePhp: 300,
    duration: "60 min · 5–10 Players",
    maxCapacity: 1,
    includedGymCredits: 0,
    defaultCoachId: "flight",
  },
  {
    id: "halfcourt",
    name: "Basketball Half-Court Rental",
    mode: "COURT_RENTAL",
    pricePhp: 300,
    duration: "60 min · Up to 8 Players (₱50/head walk-in)",
    maxCapacity: 1,
    includedGymCredits: 0,
    defaultCoachId: "ralph",
  },
] as const;

export function isCourtRentalMode(mode: ProgramMode | null | undefined): boolean {
  return mode === "COURT_RENTAL";
}

export const GATEWAY_RATES: Record<PayMethodId, { athleteRate: number; fixedPhp: number; merchantRate: number }> = {
  qrph: { athleteRate: 0, fixedPhp: 0, merchantRate: 0.015 },
  dob: { athleteRate: 0, fixedPhp: 0, merchantRate: 0.008 },
  maya: { athleteRate: 0, fixedPhp: 0, merchantRate: 0.02 },
  gcash: { athleteRate: 0, fixedPhp: 0, merchantRate: 0.025 },
  card: { athleteRate: 0.035, fixedPhp: 15, merchantRate: 0.035 },
  cash: { athleteRate: 0, fixedPhp: 0, merchantRate: 0 },
};

export function findCatalogProgram(id: string | null | undefined): CatalogProgram | null {
  if (!id) return null;
  return CATALOG_PROGRAMS.find((p) => p.id === id) ?? null;
}

export function computeCatalogFees(programId: ProgramId | null, methodId: PayMethodId | null) {
  const prog = findCatalogProgram(programId);
  const training = prog?.pricePhp ?? 0;
  const rate = methodId ? GATEWAY_RATES[methodId] : undefined;
  if (!rate) {
    return { training, processing: 0, gatewayAbsorbed: 0, total: training };
  }
  const processing = Math.round((training * rate.athleteRate + rate.fixedPhp) * 100) / 100;
  const gatewayAbsorbed =
    rate.athleteRate === 0 ? Math.round(training * rate.merchantRate * 100) / 100 : 0;
  return { training, processing, gatewayAbsorbed, total: training + processing };
}
