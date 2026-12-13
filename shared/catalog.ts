// Canonical shared catalog imported by both frontend and Vercel /api/* handlers.
// Zero browser/Node globals so pricing and capacities cannot drift.

export type CoachId = "flight" | "ralph" | "chen";
export type ProgramId = "jump-foundation";
export type ProgramMode = "FACILITY_SESSION" | "DIGITAL_PROGRAM" | "HYBRID_PASS" | "COURT_RENTAL";
export type PayMethodId = "qrph" | "dob" | "maya" | "gcash" | "card" | "cash";
export type SourceChannelId = "messenger" | "instagram" | "tiktok" | "facebook" | "walkin" | "web";
export type PainTrackId = "healthy" | "patellar" | "achilles";

export type AthleteTier = "beginner" | "intermediate" | "advanced";
export type EquipmentTrack = "court_bodyweight" | "home_dumbbell" | "full_gym";
export type JumpProtocol = "cmj" | "approach_2ft" | "approach_1ft" | "drop_rsi";

export const VALID_COACH_IDS: readonly CoachId[] = ["flight", "ralph", "chen"] as const;
export const VALID_PROGRAM_IDS: readonly ProgramId[] = ["jump-foundation"] as const;
export const FLAGSHIP_PROGRAM_ID: ProgramId = "jump-foundation";

// VALID_PAY_METHODS includes historical DB values for schema parity; active checkout uses ONLINE_MANUAL_PAY_METHODS
export const VALID_PAY_METHODS: readonly PayMethodId[] = ["qrph", "dob", "maya", "gcash", "card", "cash"] as const;
export const ONLINE_MANUAL_PAY_METHODS: readonly PayMethodId[] = ["qrph", "gcash", "maya", "dob"] as const;
export const VALID_SOURCE_CHANNELS: readonly SourceChannelId[] = ["messenger", "instagram", "tiktok", "facebook", "walkin", "web"] as const;
export const VALID_PAIN_TRACKS: readonly PainTrackId[] = ["healthy", "patellar", "achilles"] as const;

export const VALID_ATHLETE_TIERS: readonly AthleteTier[] = ["beginner", "intermediate", "advanced"] as const;
export const VALID_EQUIPMENT_TRACKS: readonly EquipmentTrack[] = ["court_bodyweight", "home_dumbbell", "full_gym"] as const;
export const VALID_JUMP_PROTOCOLS: readonly JumpProtocol[] = ["cmj", "approach_2ft", "approach_1ft", "drop_rsi"] as const;

export const MIN_ATHLETE_AGE = 4;
export const MAX_ATHLETE_AGE = 99;
export const BOOKING_HOLD_TTL_MS = 25 * 60 * 1000;
export const MAX_UNPAID_ACTIVE_HOLDS = 2;
export const CASH_HOLD_ENABLED = false;
export const BOOKING_CODE_REGEX = /^FAZ-\d{6}-[A-Z0-9]{4,12}$/;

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
export const DIGITAL_SLOT_LABEL = "Instant App Unlock";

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
    id: "jump-foundation",
    name: "FA Zone Jump Performance System",
    mode: "DIGITAL_PROGRAM",
    pricePhp: 499,
    duration: "Beginner, Intermediate & Advanced (4 Wks/Tier)",
    maxCapacity: 999,
    includedGymCredits: 0,
    defaultCoachId: "flight",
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

export function getFlagshipProgram(): CatalogProgram {
  return CATALOG_PROGRAMS[0]!;
}

export function computeCatalogFees(programId: ProgramId | null, methodId: PayMethodId | null) {
  const prog = findCatalogProgram(programId) ?? getFlagshipProgram();
  const training = prog.pricePhp;
  const rate = methodId ? GATEWAY_RATES[methodId] : undefined;
  if (!rate) {
    return { training, processing: 0, gatewayAbsorbed: 0, total: training };
  }
  const processing = Math.round((training * rate.athleteRate + rate.fixedPhp) * 100) / 100;
  const gatewayAbsorbed =
    rate.athleteRate === 0 ? Math.round(training * rate.merchantRate * 100) / 100 : 0;
  return { training, processing, gatewayAbsorbed, total: training + processing };
}
