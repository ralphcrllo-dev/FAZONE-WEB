import { randomBytes } from "node:crypto";
import {
  BOOKING_CODE_REGEX,
  BOOKING_HOLD_TTL_MS,
  CATALOG_PROGRAMS,
  computeCatalogFees,
  DIGITAL_SLOT_LABEL,
  findCatalogProgram,
  MAX_UNPAID_ACTIVE_HOLDS,
  TIME_SLOTS,
  type CoachId,
  type PainTrackId,
  type PayMethodId,
  type ProgramId,
  type SourceChannelId,
} from "../../shared/catalog.js";
import {
  computeAccountPasswordEpoch,
  generateSixDigitOtp,
  hashAccountResetOtp,
  hashPortalOtp,
  isPasswordEpochValid,
  isValidStrictEmail,
  normalizePhMobileDigits,
  verifyAccountResetOtpHash,
  verifyPasswordScrypt,
  verifyPortalOtpHash,
  type ValidatedBookingInput,
  type ValidatedInquiryInput,
  type ValidatedRegisterInput,
} from "./security.js";

export type BookingRecordStatus =
  | "PENDING_VERIFICATION"
  | "PENDING_PAYMENT"
  | "PAID_CONFIRMED"
  | "CASH_HOLD"
  | "CHECKED_IN"
  | "CANCELLED"
  | "EXPIRED";

export const CHECKOUT_HOLD_TTL_MS = BOOKING_HOLD_TTL_MS;
const MAX_JUMP_LOGS_PER_BOOKING = 100;
const MAX_VIDEOS_PER_BOOKING = 25;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const PORTAL_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_PORTAL_FAILED_ATTEMPTS = 5;

export function isBookingEntitled(booking: Pick<BookingRecord, "status">): boolean {
  return booking.status === "PAID_CONFIRMED" || booking.status === "CHECKED_IN";
}

function isCheckoutHoldExpired(isoTs: string | null | undefined): boolean {
  if (!isoTs) return false;
  const parsed = Date.parse(isoTs);
  if (!Number.isFinite(parsed)) return false;
  return Date.now() - parsed > CHECKOUT_HOLD_TTL_MS;
}

export function isPendingBookingExpired(booking: {
  status: BookingRecordStatus;
  expiresAt?: string | null;
  createdAt: string;
}): boolean {
  if (booking.status !== "PENDING_PAYMENT") return false;
  if (booking.expiresAt) {
    const exp = Date.parse(booking.expiresAt);
    if (Number.isFinite(exp)) return Date.now() > exp;
  }
  return isCheckoutHoldExpired(booking.createdAt);
}

export interface BookingRecord {
  id: string;
  bookingNumber: string;
  accountId?: string | null;
  paymentReference: string;
  programId: ProgramId;
  programName: string;
  date: string;
  time: string;
  athleteName: string;
  age: number;
  guardianConsent: boolean;
  guardianName?: string;
  guardianPhone?: string;
  consentAcceptedAt?: string | null;
  sport: string;
  phone: string;
  email: string;
  heightCm: number;
  weightKg: number;
  standingReachCm: number;
  baselineVerticalIn: number;
  currentVerticalIn: number;
  rimStatus: string;
  takeoffStyle: string;
  injuryNotes: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  coachId: CoachId;
  paymentMethod: PayMethodId;
  baseAmountPhp: number;
  feeAmountPhp: number;
  totalAmountPhp: number;
  status: BookingRecordStatus;
  completedDrills: string[];
  activePainTrackId: PainTrackId;
  morningPainScore: number;
  paymongoCheckoutId?: string | null;
  paymongoPaymentId?: string | null;
  paidAt?: string | null;
  expiresAt?: string | null;
  webhookEventId?: string | null;
  createdAt: string;
}

export interface JumpLogRecord {
  id: string;
  bookingNumber: string;
  athleteName: string;
  weekLabel: string;
  recordedDate: string;
  standingReachCm: number;
  verticalInches: number;
  coachId: CoachId;
  coachNote: string;
  coachVerified: boolean;
}

export interface VideoSubmissionRecord {
  id: string;
  bookingNumber: string;
  athleteName: string;
  clipTitle: string;
  videoUrlOrNote: string;
  coachId: CoachId;
  coachFeedback: string;
  status: "REVIEWED" | "PENDING_REVIEW";
  submittedAt: string;
}

export interface InquiryRecord {
  id: string;
  name: string;
  age: string;
  guardianConsent?: boolean;
  guardianName?: string;
  guardianPhone?: string;
  consentAcceptedAt?: string | null;
  phone: string;
  email: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  interest: string;
  message: string;
  createdAt: string;
  resolved: boolean;
}

interface PortalAuthState {
  otpHash: string | null;
  otpExpiresAtMs: number;
  otpSentAtMs: number;
  attempts: number;
  lockedUntilMs: number;
}

const memPortalSecurity = new Map<string, PortalAuthState>();

// Local-dev memory store (starts empty of sample client PII for strict privacy).
// When SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY exist, PostgREST REST API backs every call.
const memBookings: BookingRecord[] = [];
const memJumpLogs: JumpLogRecord[] = [];
const memVideos: VideoSubmissionRecord[] = [];
const memInquiries: InquiryRecord[] = [];

export interface AthleteAccountRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  age: number;
  phone: string;
  guardianConsent: boolean;
  guardianName: string;
  guardianPhone: string;
  consentAcceptedAt: string | null;
  hasPaidAccess: boolean;
  paidProgramId: string | null;
  paidAt: string | null;
  resetOtpHash: string | null;
  resetOtpExpiresAt: string | null;
  resetOtpAttempts: number;
  resetOtpLockedUntil: string | null;
  resetOtpSentAt: string | null;
  trainingState: Record<string, unknown>;
  recoveryState: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PublicAthleteAccount {
  id: string;
  email: string;
  fullName: string;
  age: number;
  phone: string;
  guardianConsent: boolean;
  guardianName: string;
  guardianPhone: string;
  consentAcceptedAt: string | null;
  hasPaidAccess: boolean;
  paidProgramId: string | null;
  paidAt: string | null;
  pendingBookingNumber?: string | null;
  pendingPaymentRef?: string | null;
  pendingPaymentMethod?: PayMethodId | null;
  trainingState: Record<string, unknown>;
  recoveryState: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

const memAccounts: AthleteAccountRecord[] = [];

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export class DatabaseConfigurationError extends Error {
  readonly status = 503;
  constructor(message = "Production database configuration is missing. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.") {
    super(message);
  }
}

export function assertDatabaseReady(): void {
  if (!getSupabaseConfig() && (process.env.VERCEL === "1" || process.env.VERCEL_ENV === "production")) {
    throw new DatabaseConfigurationError();
  }
}

const keyedLocks = new Map<string, Promise<unknown>>();

async function withKeyedLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = keyedLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  keyedLocks.set(key, current);
  await previous.catch(() => {});
  try {
    return await task();
  } finally {
    release();
    if (keyedLocks.get(key) === current) {
      keyedLocks.delete(key);
    }
  }
}

export interface CatalogSyncSummary {
  mode: "supabase" | "local_memory";
  status: "synced" | "skipped_local_memory" | "error";
  syncedCount: number;
  deactivatedIds: string[];
  lastSyncedAt: string | null;
  error?: string;
}

const CATALOG_SYNC_TTL_MS = 10 * 60 * 1000;
let lastCatalogSync: CatalogSyncSummary | null = null;
let lastCatalogSyncAt = 0;
let inFlightCatalogSync: Promise<CatalogSyncSummary> | null = null;

export async function syncCatalogProgramsToSupabase(force = false): Promise<CatalogSyncSummary> {
  if (!getSupabaseConfig()) {
    return {
      mode: "local_memory",
      status: "skipped_local_memory",
      syncedCount: CATALOG_PROGRAMS.length,
      deactivatedIds: [],
      lastSyncedAt: null,
    };
  }

  if (!force && lastCatalogSync && Date.now() - lastCatalogSyncAt < CATALOG_SYNC_TTL_MS) {
    return lastCatalogSync;
  }

  if (inFlightCatalogSync) {
    return inFlightCatalogSync;
  }

  inFlightCatalogSync = (async (): Promise<CatalogSyncSummary> => {
    const rows = CATALOG_PROGRAMS.map((p) => ({
      id: p.id,
      name: p.name,
      mode: p.mode,
      price_centavos: Math.round(p.pricePhp * 100),
      duration_label: p.duration,
      max_capacity: p.maxCapacity,
      included_gym_credits: p.includedGymCredits,
      lead_coach: p.defaultCoachId,
      is_active: true,
    }));

    await sbFetch("programs?on_conflict=id", {
      method: "POST",
      headers: {
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(rows),
    });

    const existingRows = await sbFetch<{ id: string; is_active: boolean }[]>("programs?select=id,is_active");
    const activeCatalogIds = new Set<string>(CATALOG_PROGRAMS.map((p) => p.id));
    const deactivatedIds: string[] = [];

    for (const row of existingRows ?? []) {
      if (row.is_active && !activeCatalogIds.has(row.id)) {
        const qs = new URLSearchParams({ id: `eq.${row.id}` });
        await sbFetch(`programs?${qs.toString()}`, {
          method: "PATCH",
          body: JSON.stringify({ is_active: false }),
        });
        deactivatedIds.push(row.id);
      }
    }

    const summary: CatalogSyncSummary = {
      mode: "supabase",
      status: "synced",
      syncedCount: rows.length,
      deactivatedIds,
      lastSyncedAt: formatManilaTimestamp(),
    };
    lastCatalogSync = summary;
    lastCatalogSyncAt = Date.now();
    return summary;
  })().finally(() => {
    inFlightCatalogSync = null;
  });

  return inFlightCatalogSync;
}

export function getStorageMode(): "supabase" | "local_memory" {
  return getSupabaseConfig() ? "supabase" : "local_memory";
}

async function sbFetch<T>(pathAndQuery: string, init?: RequestInit): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("Supabase configuration missing.");
  }
  // Supabase's newer sb_secret_* keys are non-JWT keys and must be sent via `apikey` only;
  // legacy JWT service_role keys (3 dot-separated parts) accept Authorization: Bearer as well.
  const isJwtKey = cfg.key.split(".").length === 3;
  const resp = await fetch(`${cfg.url}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: {
      apikey: cfg.key,
      ...(isJwtKey ? { Authorization: `Bearer ${cfg.key}` } : {}),
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Supabase REST error (${resp.status}): ${errText}`);
  }
  const text = await resp.text();
  return (text ? JSON.parse(text) : null) as T;
}

function makeBookingNumber(dateIso: string): string {
  const datePart = dateIso.replace(/-/g, "").slice(2);
  const rand = randomBytes(4).toString("hex").toUpperCase();
  return `FAZ-${datePart}-${rand}`;
}

function formatManilaDateShort(): string {
  return new Date().toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
  });
}

function formatManilaTimestamp(): string {
  return new Date().toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface SbBookingRow {
  id: string;
  booking_number: string;
  account_id?: string | null;
  payment_reference: string;
  program_id: ProgramId;
  program_name: string;
  slot_date: string;
  slot_time: string;
  athlete_name: string;
  age: number;
  guardian_consent: boolean;
  guardian_name?: string | null;
  guardian_phone?: string | null;
  consent_accepted_at?: string | null;
  sport: string;
  phone: string;
  email: string;
  height_cm: number;
  weight_kg: number;
  standing_reach_cm: number;
  baseline_vertical_in: number;
  current_vertical_in: number;
  rim_status: string;
  takeoff_style: string;
  injury_notes: string;
  source_channel: SourceChannelId;
  social_handle: string;
  coach_id: CoachId;
  payment_method: PayMethodId;
  base_amount_php: number;
  fee_amount_php: number;
  total_amount_php: number;
  status: BookingRecordStatus;
  completed_drills: string[] | null;
  active_pain_track: PainTrackId;
  morning_pain_score: number;
  paymongo_checkout_id?: string | null;
  paymongo_payment_id?: string | null;
  paid_at?: string | null;
  expires_at?: string | null;
  webhook_event_id?: string | null;
  portal_otp_hash?: string | null;
  portal_otp_expires_at?: string | null;
  portal_otp_attempts?: number | null;
  portal_otp_locked_until?: string | null;
  portal_otp_sent_at?: string | null;
  created_at: string;
}

function mapSbBooking(r: SbBookingRow): BookingRecord {
  return {
    id: r.id,
    bookingNumber: r.booking_number,
    accountId: r.account_id ?? null,
    paymentReference: r.payment_reference || "",
    programId: r.program_id,
    programName: r.program_name,
    date: r.slot_date,
    time: r.slot_time,
    athleteName: r.athlete_name,
    age: Number(r.age),
    guardianConsent: Boolean(r.guardian_consent),
    guardianName: r.guardian_name || "",
    guardianPhone: r.guardian_phone || "",
    consentAcceptedAt: r.consent_accepted_at ?? null,
    sport: r.sport,
    phone: r.phone,
    email: r.email,
    heightCm: Number(r.height_cm),
    weightKg: Number(r.weight_kg),
    standingReachCm: Number(r.standing_reach_cm),
    baselineVerticalIn: Number(r.baseline_vertical_in),
    currentVerticalIn: Number(r.current_vertical_in),
    rimStatus: r.rim_status || "",
    takeoffStyle: r.takeoff_style || "Two-Foot Jumper",
    injuryNotes: r.injury_notes || "",
    sourceChannel: r.source_channel,
    socialHandle: r.social_handle || "",
    coachId: r.coach_id,
    paymentMethod: r.payment_method,
    baseAmountPhp: Number(r.base_amount_php),
    feeAmountPhp: Number(r.fee_amount_php),
    totalAmountPhp: Number(r.total_amount_php),
    status: r.status,
    completedDrills: Array.isArray(r.completed_drills) ? r.completed_drills : [],
    activePainTrackId: r.active_pain_track || "healthy",
    morningPainScore: Number(r.morning_pain_score || 0),
    paymongoCheckoutId: r.paymongo_checkout_id ?? null,
    paymongoPaymentId: r.paymongo_payment_id ?? null,
    paidAt: r.paid_at ?? null,
    expiresAt: r.expires_at ?? null,
    webhookEventId: r.webhook_event_id ?? null,
    createdAt: r.created_at,
  };
}

export async function getPublicSlotAvailability(
  dateIso: string,
  programId: ProgramId
): Promise<{
  maxCapacity: number;
  slots: Record<string, { booked: number; remaining: number; blockedBy?: string }>;
}> {
  const prog = findCatalogProgram(programId);
  const maxCapacity = prog?.maxCapacity ?? 2;
  const activeBySlot: Record<string, { programId: ProgramId; mode: string }[]> = {};
  for (const s of TIME_SLOTS) activeBySlot[s] = [];

  if (prog?.mode !== "DIGITAL_PROGRAM") {
    const appendSlotRow = (slotTime: string, rowProgId: ProgramId) => {
      if (!(slotTime in activeBySlot)) return;
      const rowProg = findCatalogProgram(rowProgId);
      if (!rowProg || rowProg.mode === "DIGITAL_PROGRAM") return;
      activeBySlot[slotTime]?.push({ programId: rowProgId, mode: rowProg.mode });
    };

    if (getSupabaseConfig()) {
      await syncCatalogProgramsToSupabase().catch(() => {});
      const qs = new URLSearchParams({
        select: "slot_time,program_id,status,created_at",
        slot_date: `eq.${dateIso}`,
        status: "not.in.(CANCELLED,EXPIRED)",
      });
      const rows = await sbFetch<
        { slot_time: string; program_id: ProgramId; status: BookingRecordStatus; created_at: string }[]
      >(`bookings?${qs.toString()}`);
      for (const row of rows) {
        if (row.status === "PENDING_PAYMENT" && isCheckoutHoldExpired(row.created_at)) continue;
        appendSlotRow(row.slot_time, row.program_id);
      }
    } else {
      for (const b of memBookings) {
        if (
          b.date === dateIso &&
          b.status !== "CANCELLED" &&
          b.status !== "EXPIRED" &&
          !isPendingBookingExpired(b)
        ) {
          appendSlotRow(b.time, b.programId);
        }
      }
    }
  }

  // Mutual exclusion on the physical Thunderbird court:
  // 1. Any active COURT_RENTAL blocks all coaching AND other court rentals at that hour.
  // 2. Any active coaching session blocks COURT_RENTAL (and blocks conflicting coaching programs).
  const slots: Record<string, { booked: number; remaining: number; blockedBy?: string }> = {};
  for (const s of TIME_SLOTS) {
    const occupants = activeBySlot[s] ?? [];
    if (prog?.mode === "DIGITAL_PROGRAM") {
      slots[s] = { booked: 0, remaining: maxCapacity };
      continue;
    }

    const hasCourtRental = occupants.some((o) => o.mode === "COURT_RENTAL");
    if (hasCourtRental) {
      slots[s] = { booked: maxCapacity, remaining: 0, blockedBy: "Court rental booked" };
      continue;
    }

    if (prog?.mode === "COURT_RENTAL") {
      if (occupants.length > 0) {
        slots[s] = { booked: maxCapacity, remaining: 0, blockedBy: "Coaching in session" };
      } else {
        slots[s] = { booked: 0, remaining: 1 };
      }
      continue;
    }

    const hasDifferentProgram = occupants.some((o) => o.programId !== programId);
    if (hasDifferentProgram) {
      slots[s] = { booked: maxCapacity, remaining: 0, blockedBy: "Another court session booked" };
      continue;
    }

    const sameBooked = occupants.length;
    const remaining = Math.max(0, maxCapacity - sameBooked);
    slots[s] = {
      booked: sameBooked,
      remaining,
      ...(remaining === 0 ? { blockedBy: "Session full" } : {}),
    };
  }
  return { maxCapacity, slots };
}

function normalizeRefKey(ref: string): string {
  return ref.trim().toLowerCase();
}

function isPlaceholderRef(ref: string): boolean {
  const key = normalizeRefKey(ref);
  return !key || key === "cash_hold_front_desk" || key === "paymongo_pending";
}

function extractRpcFailure(errText: string): { status: number; message: string } | null {
  for (const [marker, status] of [
    ["FAZ_HOLD_LIMIT:", 429],
    ["FAZ_SLOT_CONFLICT:", 409],
    ["FAZ_SLOT_FULL:", 409],
    ["FAZ_DUPLICATE_REF:", 409],
  ] as const) {
    const idx = errText.indexOf(marker);
    if (idx >= 0) {
      const rest = errText.slice(idx + marker.length);
      const quoteEnd = rest.search(/["\n\r]/);
      const cleanMsg = (quoteEnd >= 0 ? rest.slice(0, quoteEnd) : rest).trim();
      return { status, message: cleanMsg || "Booking request conflict." };
    }
  }
  return null;
}

async function seedAccountBaselineProfileFromBooking(
  accountId: string | null | undefined,
  input: Pick<ValidatedBookingInput, "email" | "fullName" | "age" | "heightCm" | "weightKg" | "standingReachCm">,
  options?: { allowVerifiedPaidEmailMatch?: boolean }
): Promise<void> {
  if (input.heightCm <= 0 && input.weightKg <= 0 && input.standingReachCm <= 0) {
    return;
  }
  let row: AthleteAccountRecord | null = null;
  if (accountId) {
    row = await fetchAccountRowById(accountId);
  } else if (options?.allowVerifiedPaidEmailMatch) {
    row = await fetchAccountRowByEmail(input.email);
  }
  if (!row) return;

  const nowIso = new Date().toISOString();
  const existingProfile =
    row.trainingState?.profile && typeof row.trainingState.profile === "object"
      ? (row.trainingState.profile as Record<string, unknown>)
      : {};

  // Only fill baseline fields if absent so verified bookings cannot clobber user-edited measurements
  const mergedProfile = {
    ...existingProfile,
    fullName: existingProfile.fullName || input.fullName || row.fullName,
    age: existingProfile.age || input.age || row.age,
    ...(input.heightCm > 0 && !existingProfile.heightCm ? { heightCm: input.heightCm } : {}),
    ...(input.weightKg > 0 && !existingProfile.weightKg ? { weightKg: input.weightKg } : {}),
    ...(input.standingReachCm > 0 && !existingProfile.standingReachCm ? { standingReachCm: input.standingReachCm } : {}),
    updatedAt: nowIso,
  };
  const nextTraining = { ...row.trainingState, profile: mergedProfile };

  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${row.id}` });
    await sbFetch<SbAthleteAccountRow[]>(`athlete_accounts?${qs.toString()}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        training_state: nextTraining,
        updated_at: nowIso,
      }),
    });
    return;
  }

  row.trainingState = nextTraining;
  row.updatedAt = nowIso;
}

export async function createBookingRecord(
  input: ValidatedBookingInput,
  mode: "manual" | "paymongo" = "manual",
  accountId?: string | null
): Promise<{ ok: true; booking: BookingRecord } | { ok: false; status: number; error: string }> {
  assertDatabaseReady();
  const prog = findCatalogProgram(input.programId);
  if (!prog) {
    return { ok: false, status: 400, error: "Invalid program selected." };
  }

  const fees = computeCatalogFees(input.programId, input.method);
  const bookingNumber = makeBookingNumber(input.date);
  const status: BookingRecordStatus = mode === "paymongo" ? "PENDING_PAYMENT" : "PENDING_VERIFICATION";
  const expiresAtIso =
    status === "PENDING_PAYMENT" ? new Date(Date.now() + CHECKOUT_HOLD_TTL_MS).toISOString() : null;
  const consentAcceptedAt = input.privacyConsent ? new Date().toISOString() : null;
  const slotTime = prog.mode === "DIGITAL_PROGRAM" ? DIGITAL_SLOT_LABEL : input.time;
  const paymentRefValue = input.paymentReference || (status === "PENDING_PAYMENT" ? "PAYMONGO_PENDING" : "");

  if (getSupabaseConfig()) {
    await syncCatalogProgramsToSupabase().catch(() => {});
    const fullPayload: Record<string, unknown> = {
      booking_number: bookingNumber,
      ...(accountId ? { account_id: accountId } : {}),
      payment_reference: paymentRefValue,
      program_id: prog.id,
      program_name: prog.name,
      slot_date: input.date,
      slot_time: slotTime,
      athlete_name: input.fullName,
      age: input.age,
      guardian_consent: input.guardianConsent,
      guardian_name: input.guardianName,
      guardian_phone: input.guardianPhone,
      consent_accepted_at: consentAcceptedAt,
      sport: input.sport,
      phone: input.phone,
      email: input.email,
      height_cm: input.heightCm,
      weight_kg: input.weightKg,
      standing_reach_cm: input.standingReachCm,
      baseline_vertical_in: input.currentVerticalIn,
      current_vertical_in: input.currentVerticalIn,
      rim_status: input.rimStatus,
      takeoff_style: input.takeoffStyle,
      injury_notes: input.injuryNotes,
      source_channel: input.sourceChannel,
      social_handle: input.socialHandle,
      coach_id: input.coachId,
      payment_method: input.method,
      base_amount_php: fees.training,
      fee_amount_php: fees.processing,
      total_amount_php: fees.total,
      status,
      completed_drills: [],
      active_pain_track: "healthy",
      morning_pain_score: 0,
      ...(expiresAtIso ? { expires_at: expiresAtIso } : {}),
    };

    try {
      const rpcRows = await sbFetch<SbBookingRow[]>("rpc/create_booking_atomic", {
        method: "POST",
        body: JSON.stringify({
          p_payload: fullPayload,
          p_max_capacity: prog.maxCapacity,
          p_mode: prog.mode,
        }),
      });
      const rpcRow = rpcRows?.[0];
      if (rpcRow) {
        if (accountId) {
          await seedAccountBaselineProfileFromBooking(accountId, input).catch(() => {});
        }
        return { ok: true, booking: mapSbBooking(rpcRow) };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      const mapped = extractRpcFailure(msg);
      if (mapped) {
        return { ok: false, status: mapped.status, error: mapped.message };
      }
      if (!msg.includes("PGRST202") && !msg.includes("Could not find the function")) {
        throw err;
      }
    }

    // Fallback when migration SQL 20261211_tier0_security_email.sql is not yet applied on Supabase
    const holdQs = new URLSearchParams({
      select: "id,status,created_at,email,phone",
      status: "in.(PENDING_VERIFICATION,PENDING_PAYMENT)",
    });
    const activeHolds = await sbFetch<
      { id: string; status: BookingRecordStatus; created_at: string; email: string; phone: string }[]
    >(`bookings?${holdQs.toString()}`);
    const inputPhoneNorm = normalizePhMobileDigits(input.phone);
    const matchingHolds = (activeHolds ?? []).filter((row) => {
      if (row.status === "PENDING_PAYMENT" && isCheckoutHoldExpired(row.created_at)) return false;
      return (
        row.email.trim().toLowerCase() === input.email.toLowerCase() ||
        normalizePhMobileDigits(row.phone) === inputPhoneNorm
      );
    });
    if (matchingHolds.length >= MAX_UNPAID_ACTIVE_HOLDS) {
      return {
        ok: false,
        status: 429,
        error: "You already have active pending reservations. Wait for coach verification or cancel an older booking first.",
      };
    }

    if (!isPlaceholderRef(paymentRefValue)) {
      const refTrimmed = paymentRefValue.trim();
      const key = normalizeRefKey(refTrimmed);
      const escapedRef = refTrimmed.replace(/[\\%_]/g, "\\$&");
      const refQs = new URLSearchParams({
        select: "id,payment_reference",
        payment_reference: `ilike.${escapedRef}`,
        status: "not.in.(CANCELLED,EXPIRED)",
        limit: "10",
      });
      const refMatches = await sbFetch<{ id: string; payment_reference: string }[]>(`bookings?${refQs.toString()}`);
      if (refMatches.some((r) => normalizeRefKey(r.payment_reference) === key)) {
        return {
          ok: false,
          status: 409,
          error: "This payment reference number is already linked to an active booking. Check your receipt or message our coaches.",
        };
      }
    }

    if (prog.mode !== "DIGITAL_PROGRAM") {
      const avail = await getPublicSlotAvailability(input.date, input.programId);
      const slotInfo = avail.slots[input.time];
      if (!slotInfo || slotInfo.remaining <= 0) {
        return {
          ok: false,
          status: 409,
          error: slotInfo?.blockedBy
            ? `Slot unavailable (${slotInfo.blockedBy}). Pick another hour.`
            : "Selected time slot is full. Pick another time slot.",
        };
      }
    }

    let inserted: SbBookingRow[];
    try {
      inserted = await sbFetch<SbBookingRow[]>("bookings", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(fullPayload),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("23505") && msg.includes("payment_ref")) {
        return {
          ok: false,
          status: 409,
          error: "This payment reference number is already linked to an active booking. Check your receipt or message our coaches.",
        };
      }
      if (!msg.includes("PGRST204")) throw err;
      const legacyPayload = { ...fullPayload };
      delete legacyPayload.account_id;
      delete legacyPayload.guardian_name;
      delete legacyPayload.guardian_phone;
      delete legacyPayload.consent_accepted_at;
      inserted = await sbFetch<SbBookingRow[]>("bookings", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(legacyPayload),
      });
    }
    const row = inserted[0];
    if (!row) throw new Error("Failed to save booking in Supabase.");

    if (input.currentVerticalIn >= 6) {
      await sbFetch("jump_logs", {
        method: "POST",
        body: JSON.stringify({
          booking_number: bookingNumber,
          athlete_name: input.fullName,
          week_label: "W1",
          recorded_date: formatManilaDateShort(),
          standing_reach_cm: input.standingReachCm,
          vertical_inches: input.currentVerticalIn,
          coach_id: input.coachId,
          coach_note: `Self-reported baseline logged with booking (${prog.name}).`,
        }),
      });
    }

    if (accountId) {
      await seedAccountBaselineProfileFromBooking(accountId, input).catch(() => {});
    }
    return { ok: true, booking: mapSbBooking(row) };
  }

  // Local-memory mode: execute hold check, duplicate ref check, availability, and insert synchronously
  const inputPhoneNorm = normalizePhMobileDigits(input.phone);
  const memHolds = memBookings.filter((b) => {
    if (b.status !== "PENDING_VERIFICATION" && b.status !== "PENDING_PAYMENT") return false;
    if (isPendingBookingExpired(b)) return false;
    return (
      b.email.trim().toLowerCase() === input.email.toLowerCase() ||
      normalizePhMobileDigits(b.phone) === inputPhoneNorm
    );
  });
  if (memHolds.length >= MAX_UNPAID_ACTIVE_HOLDS) {
    return {
      ok: false,
      status: 429,
      error: "You already have active pending reservations. Wait for coach verification or cancel an older booking first.",
    };
  }

  if (!isPlaceholderRef(paymentRefValue)) {
    const key = normalizeRefKey(paymentRefValue);
    const dup = memBookings.some(
      (b) =>
        b.status !== "CANCELLED" &&
        b.status !== "EXPIRED" &&
        normalizeRefKey(b.paymentReference) === key
    );
    if (dup) {
      return {
        ok: false,
        status: 409,
        error: "This payment reference number is already linked to an active booking. Check your receipt or message our coaches.",
      };
    }
  }

  if (prog.mode !== "DIGITAL_PROGRAM") {
    const avail = await getPublicSlotAvailability(input.date, input.programId);
    const slotInfo = avail.slots[input.time];
    if (!slotInfo || slotInfo.remaining <= 0) {
      return {
        ok: false,
        status: 409,
        error: slotInfo?.blockedBy
          ? `Slot unavailable (${slotInfo.blockedBy}). Pick another hour.`
          : "Selected time slot is full. Pick another time slot.",
      };
    }
  }

  const record: BookingRecord = {
    id: `bk-${Date.now()}-${randomBytes(2).toString("hex")}`,
    bookingNumber,
    accountId: accountId ?? null,
    paymentReference: paymentRefValue,
    programId: prog.id,
    programName: prog.name,
    date: input.date,
    time: slotTime,
    athleteName: input.fullName,
    age: input.age,
    guardianConsent: input.guardianConsent,
    guardianName: input.guardianName,
    guardianPhone: input.guardianPhone,
    consentAcceptedAt,
    sport: input.sport,
    phone: input.phone,
    email: input.email,
    heightCm: input.heightCm,
    weightKg: input.weightKg,
    standingReachCm: input.standingReachCm,
    baselineVerticalIn: input.currentVerticalIn,
    currentVerticalIn: input.currentVerticalIn,
    rimStatus: input.rimStatus,
    takeoffStyle: input.takeoffStyle,
    injuryNotes: input.injuryNotes,
    sourceChannel: input.sourceChannel,
    socialHandle: input.socialHandle,
    coachId: input.coachId,
    paymentMethod: input.method,
    baseAmountPhp: fees.training,
    feeAmountPhp: fees.processing,
    totalAmountPhp: fees.total,
    status,
    completedDrills: [],
    activePainTrackId: "healthy",
    morningPainScore: 0,
    ...(expiresAtIso ? { expiresAt: expiresAtIso } : {}),
    createdAt: new Date().toISOString(),
  };

  memBookings.unshift(record);
  if (input.currentVerticalIn >= 6) {
    memJumpLogs.push({
      id: `jl-${Date.now()}`,
      bookingNumber,
      athleteName: input.fullName,
      weekLabel: "W1",
      recordedDate: formatManilaDateShort(),
      standingReachCm: input.standingReachCm,
      verticalInches: input.currentVerticalIn,
      coachId: input.coachId,
      coachNote: `Self-reported baseline logged with booking (${prog.name}).`,
      coachVerified: false,
    });
  }

  if (accountId) {
    await seedAccountBaselineProfileFromBooking(accountId, input).catch(() => {});
  }
  return { ok: true, booking: record };
}

export async function createInquiryRecord(input: ValidatedInquiryInput): Promise<InquiryRecord> {
  assertDatabaseReady();
  const consentAcceptedAt = input.privacyConsent ? new Date().toISOString() : null;
  if (getSupabaseConfig()) {
    const fullBody: Record<string, unknown> = {
      name: input.name,
      age: input.age,
      guardian_consent: input.guardianConsent,
      guardian_name: input.guardianName,
      guardian_phone: input.guardianPhone,
      consent_accepted_at: consentAcceptedAt,
      phone: input.phone,
      email: input.email,
      source_channel: input.sourceChannel,
      social_handle: input.socialHandle,
      interest: input.interest,
      message: input.message,
    };
    let inserted: {
      id: string;
      name: string;
      age: string;
      guardian_consent?: boolean;
      guardian_name?: string;
      guardian_phone?: string;
      consent_accepted_at?: string | null;
      phone: string;
      email: string;
      source_channel: SourceChannelId;
      social_handle: string;
      interest: string;
      message: string;
      resolved: boolean;
      created_at: string;
    }[];
    try {
      inserted = await sbFetch("inquiries", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(fullBody),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("PGRST204")) throw err;
      const legacyBody = { ...fullBody };
      delete legacyBody.guardian_consent;
      delete legacyBody.guardian_name;
      delete legacyBody.guardian_phone;
      delete legacyBody.consent_accepted_at;
      inserted = await sbFetch("inquiries", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(legacyBody),
      });
    }
    const row = inserted[0];
    if (!row) throw new Error("Failed to insert inquiry.");
    return {
      id: row.id,
      name: row.name,
      age: row.age,
      guardianConsent: Boolean(row.guardian_consent),
      guardianName: row.guardian_name || "",
      guardianPhone: row.guardian_phone || "",
      consentAcceptedAt: row.consent_accepted_at ?? null,
      phone: row.phone,
      email: row.email,
      sourceChannel: row.source_channel,
      socialHandle: row.social_handle,
      interest: row.interest,
      message: row.message,
      resolved: Boolean(row.resolved),
      createdAt: row.created_at,
    };
  }

  const rec: InquiryRecord = {
    id: `inq-${Date.now()}-${randomBytes(2).toString("hex")}`,
    name: input.name,
    age: input.age,
    guardianConsent: input.guardianConsent,
    guardianName: input.guardianName,
    guardianPhone: input.guardianPhone,
    consentAcceptedAt,
    phone: input.phone,
    email: input.email,
    sourceChannel: input.sourceChannel,
    socialHandle: input.socialHandle,
    interest: input.interest,
    message: input.message,
    createdAt: formatManilaTimestamp(),
    resolved: false,
  };
  memInquiries.unshift(rec);
  return rec;
}

async function fetchBookingRowInternal(bookingNumber: string): Promise<SbBookingRow | BookingRecord | null> {
  assertDatabaseReady();
  const code = bookingNumber.trim().toUpperCase();
  if (!BOOKING_CODE_REGEX.test(code)) return null;
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({
      select: "*",
      booking_number: `eq.${code}`,
      limit: "1",
    });
    const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`);
    return rows[0] ?? null;
  }
  return memBookings.find((b) => b.bookingNumber.toUpperCase() === code) ?? null;
}

export function sanitizeBookingForUnpaidStatus(booking: BookingRecord): BookingRecord {
  return {
    ...booking,
    phone: "",
    email: "",
    guardianName: "",
    guardianPhone: "",
    injuryNotes: "",
    paymentReference: "",
    socialHandle: "",
    heightCm: 0,
    weightKg: 0,
    standingReachCm: 0,
    baselineVerticalIn: 0,
    currentVerticalIn: 0,
    completedDrills: [],
    morningPainScore: 0,
    activePainTrackId: "healthy",
  };
}

async function readPortalAuthState(bookingNumber: string, sbRow: SbBookingRow | null): Promise<PortalAuthState> {
  const mem = memPortalSecurity.get(bookingNumber);
  if (sbRow && (sbRow.portal_otp_hash !== undefined || sbRow.portal_otp_locked_until !== undefined || mem === undefined)) {
    return {
      otpHash: sbRow.portal_otp_hash ?? mem?.otpHash ?? null,
      otpExpiresAtMs: sbRow.portal_otp_expires_at ? Date.parse(sbRow.portal_otp_expires_at) : (mem?.otpExpiresAtMs ?? 0),
      otpSentAtMs: sbRow.portal_otp_sent_at ? Date.parse(sbRow.portal_otp_sent_at) : (mem?.otpSentAtMs ?? 0),
      attempts: Number(sbRow.portal_otp_attempts ?? mem?.attempts ?? 0),
      lockedUntilMs: sbRow.portal_otp_locked_until ? Date.parse(sbRow.portal_otp_locked_until) : (mem?.lockedUntilMs ?? 0),
    };
  }
  return mem ?? { otpHash: null, otpExpiresAtMs: 0, otpSentAtMs: 0, attempts: 0, lockedUntilMs: 0 };
}

async function persistPortalAuthState(bookingNumber: string, state: PortalAuthState): Promise<void> {
  memPortalSecurity.set(bookingNumber, state);
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ booking_number: `eq.${bookingNumber}` });
    try {
      await sbFetch(`bookings?${qs.toString()}`, {
        method: "PATCH",
        body: JSON.stringify({
          portal_otp_hash: state.otpHash,
          portal_otp_expires_at: state.otpExpiresAtMs > 0 ? new Date(state.otpExpiresAtMs).toISOString() : null,
          portal_otp_sent_at: state.otpSentAtMs > 0 ? new Date(state.otpSentAtMs).toISOString() : null,
          portal_otp_attempts: state.attempts,
          portal_otp_locked_until: state.lockedUntilMs > 0 ? new Date(state.lockedUntilMs).toISOString() : null,
        }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("PGRST204")) throw err;
    }
  }
}

export async function requestBookingPortalOtp(
  bookingNumber: string,
  emailInput: string
): Promise<
  | { ok: true; booking: BookingRecord; otpCode: string; expiresMinutes: number }
  | { ok: false; status: number; error: string }
> {
  const code = bookingNumber.trim().toUpperCase();
  const cleanEmail = emailInput.trim().toLowerCase();
  if (!BOOKING_CODE_REGEX.test(code) || !isValidStrictEmail(cleanEmail)) {
    return { ok: false, status: 400, error: "Enter a valid FAZ booking code and registered email address." };
  }

  return withKeyedLock(`portal-auth:${code}`, async () => {
    const rawRow = await fetchBookingRowInternal(code);
    if (!rawRow) {
      return { ok: false, status: 404, error: "Ticket code and registered email did not match a booking." };
    }

    const sbRow = "booking_number" in rawRow ? rawRow : null;
    const booking = sbRow ? mapSbBooking(sbRow) : (rawRow as BookingRecord);
    if (booking.email.trim().toLowerCase() !== cleanEmail) {
      return { ok: false, status: 404, error: "Ticket code and registered email did not match a booking." };
    }

    const state = await readPortalAuthState(booking.bookingNumber, sbRow);
    const now = Date.now();
    if (state.lockedUntilMs > now) {
      const mins = Math.max(1, Math.ceil((state.lockedUntilMs - now) / 60000));
      return { ok: false, status: 429, error: `Too many failed portal attempts. Retry in ${mins} min.` };
    }
    if (state.otpSentAtMs > 0 && now - state.otpSentAtMs < OTP_RESEND_COOLDOWN_MS) {
      const secs = Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - state.otpSentAtMs)) / 1000));
      return { ok: false, status: 429, error: `Verification code recently sent. Wait ${secs}s before requesting another.` };
    }

    const otpCode = generateSixDigitOtp();
    const otpHash = hashPortalOtp(booking.bookingNumber, otpCode);
    if (!otpHash) {
      return { ok: false, status: 503, error: "Portal security secret is not configured." };
    }

    await persistPortalAuthState(booking.bookingNumber, {
      otpHash,
      otpExpiresAtMs: now + OTP_TTL_MS,
      otpSentAtMs: now,
      attempts: 0,
      lockedUntilMs: 0,
    });

    return {
      ok: true,
      booking,
      otpCode,
      expiresMinutes: Math.round(OTP_TTL_MS / 60000),
    };
  });
}

export async function verifyBookingPortalOtp(
  bookingNumber: string,
  emailInput: string,
  otpCode: string
): Promise<{ ok: true; booking: BookingRecord } | { ok: false; status: number; error: string }> {
  const code = bookingNumber.trim().toUpperCase();
  const cleanEmail = emailInput.trim().toLowerCase();
  const cleanOtp = otpCode.trim();
  if (!BOOKING_CODE_REGEX.test(code) || !isValidStrictEmail(cleanEmail) || !/^\d{6}$/.test(cleanOtp)) {
    return { ok: false, status: 400, error: "Enter your booking code and the 6-digit verification code." };
  }

  return withKeyedLock(`portal-auth:${code}`, async () => {
    const rawRow = await fetchBookingRowInternal(code);
    if (!rawRow) {
      return { ok: false, status: 404, error: "Invalid or expired verification code." };
    }
    const sbRow = "booking_number" in rawRow ? rawRow : null;
    const booking = sbRow ? mapSbBooking(sbRow) : (rawRow as BookingRecord);
    if (booking.email.trim().toLowerCase() !== cleanEmail) {
      return { ok: false, status: 404, error: "Invalid or expired verification code." };
    }

    const state = await readPortalAuthState(booking.bookingNumber, sbRow);
    const now = Date.now();
    if (state.lockedUntilMs > now) {
      const mins = Math.max(1, Math.ceil((state.lockedUntilMs - now) / 60000));
      return { ok: false, status: 429, error: `Portal temporarily locked. Retry in ${mins} min.` };
    }
    if (!state.otpHash || state.otpExpiresAtMs < now) {
      return { ok: false, status: 401, error: "Verification code expired. Request a new 6-digit code." };
    }

    if (!verifyPortalOtpHash(booking.bookingNumber, cleanOtp, state.otpHash)) {
      const nextAttempts = state.attempts + 1;
      const locked = nextAttempts >= MAX_PORTAL_FAILED_ATTEMPTS;
      await persistPortalAuthState(booking.bookingNumber, {
        otpHash: locked ? null : state.otpHash,
        otpExpiresAtMs: locked ? 0 : state.otpExpiresAtMs,
        otpSentAtMs: state.otpSentAtMs,
        attempts: nextAttempts,
        lockedUntilMs: locked ? now + PORTAL_LOCKOUT_MS : 0,
      });
      return {
        ok: false,
        status: locked ? 429 : 401,
        error: locked
          ? "Too many incorrect codes. Portal access locked for 15 minutes."
          : "Incorrect verification code. Check your email and try again.",
      };
    }

    await persistPortalAuthState(booking.bookingNumber, {
      otpHash: null,
      otpExpiresAtMs: 0,
      otpSentAtMs: state.otpSentAtMs,
      attempts: 0,
      lockedUntilMs: 0,
    });

    return { ok: true, booking };
  });
}

export async function verifyBookingStrictCredentials(
  bookingNumber: string,
  emailInput: string,
  phoneInput: string
): Promise<{ ok: true; booking: BookingRecord } | { ok: false; status: number; error: string }> {
  const code = bookingNumber.trim().toUpperCase();
  const cleanEmail = emailInput.trim().toLowerCase();
  const cleanPhone = normalizePhMobileDigits(phoneInput);
  if (!BOOKING_CODE_REGEX.test(code) || !isValidStrictEmail(cleanEmail) || cleanPhone.length < 11) {
    return {
      ok: false,
      status: 400,
      error: "Enter your FAZ booking code, full registered email, and full Philippine mobile number.",
    };
  }

  return withKeyedLock(`portal-auth:${code}`, async () => {
    const rawRow = await fetchBookingRowInternal(code);
    if (!rawRow) {
      return { ok: false, status: 404, error: "Booking credentials did not match any record." };
    }
    const sbRow = "booking_number" in rawRow ? rawRow : null;
    const booking = sbRow ? mapSbBooking(sbRow) : (rawRow as BookingRecord);

    const state = await readPortalAuthState(booking.bookingNumber, sbRow);
    const now = Date.now();
    if (state.lockedUntilMs > now) {
      const mins = Math.max(1, Math.ceil((state.lockedUntilMs - now) / 60000));
      return { ok: false, status: 429, error: `Portal temporarily locked. Retry in ${mins} min.` };
    }

    const emailMatches = booking.email.trim().toLowerCase() === cleanEmail;
    const phoneMatches = normalizePhMobileDigits(booking.phone) === cleanPhone;
    if (!emailMatches || !phoneMatches) {
      const nextAttempts = state.attempts + 1;
      const locked = nextAttempts >= MAX_PORTAL_FAILED_ATTEMPTS;
      await persistPortalAuthState(booking.bookingNumber, {
        ...state,
        attempts: nextAttempts,
        lockedUntilMs: locked ? now + PORTAL_LOCKOUT_MS : 0,
      });
      return {
        ok: false,
        status: locked ? 429 : 404,
        error: locked
          ? "Too many failed attempts. Ticket lookup locked for 15 minutes."
          : "Booking credentials did not match any record.",
      };
    }

    if (state.attempts > 0 || state.lockedUntilMs > 0) {
      await persistPortalAuthState(booking.bookingNumber, {
        ...state,
        attempts: 0,
        lockedUntilMs: 0,
      });
    }

    return { ok: true, booking };
  });
}

export async function getPortalDataByBookingNumber(bookingNumber: string) {
  const rawRow = await fetchBookingRowInternal(bookingNumber);
  if (!rawRow) return null;
  const booking = "booking_number" in rawRow ? mapSbBooking(rawRow) : (rawRow as BookingRecord);

  const portalEntitled = isBookingEntitled(booking);
  const portalNotice = portalEntitled
    ? undefined
    : booking.status === "CANCELLED" || booking.status === "EXPIRED"
      ? "This booking is inactive. Submit a new booking to unlock portal features."
      : booking.status === "PENDING_PAYMENT"
        ? "Awaiting online checkout completion."
        : booking.status === "CASH_HOLD"
          ? "Legacy cash reservation held for front desk check-in. Portal tools unlock once marked Paid or Checked In."
          : "Payment verification pending. Coach confirmation of your reference unlocks 8-Week Phases 2-3, jump logs, and video review.";

  if (!portalEntitled) {
    return {
      booking: sanitizeBookingForUnpaidStatus(booking),
      portalEntitled: false,
      portalNotice,
      jumpLogs: [],
      videoSubmissions: [],
    };
  }

  if (getSupabaseConfig()) {
    const logQs = new URLSearchParams({
      select: "*",
      booking_number: `eq.${booking.bookingNumber}`,
      order: "created_at.asc",
      limit: String(MAX_JUMP_LOGS_PER_BOOKING),
    });
    const vidQs = new URLSearchParams({
      select: "*",
      booking_number: `eq.${booking.bookingNumber}`,
      order: "created_at.desc",
      limit: String(MAX_VIDEOS_PER_BOOKING),
    });
    const [logsRaw, vidsRaw] = await Promise.all([
      sbFetch<
        {
          id: string;
          booking_number: string;
          athlete_name: string;
          week_label: string;
          recorded_date: string;
          standing_reach_cm: number;
          vertical_inches: number;
          coach_id: CoachId;
          coach_note: string;
          coach_verified?: boolean | null;
        }[]
      >(`jump_logs?${logQs.toString()}`),
      sbFetch<
        {
          id: string;
          booking_number: string;
          athlete_name: string;
          clip_title: string;
          video_url_or_note: string;
          coach_id: CoachId;
          coach_feedback: string;
          status: "REVIEWED" | "PENDING_REVIEW";
          submitted_at: string;
        }[]
      >(`video_submissions?${vidQs.toString()}`),
    ]);

    return {
      booking,
      portalEntitled: true,
      jumpLogs: logsRaw.map((l) => ({
        id: l.id,
        bookingNumber: l.booking_number,
        athleteName: l.athlete_name,
        weekLabel: l.week_label,
        recordedDate: l.recorded_date,
        standingReachCm: Number(l.standing_reach_cm),
        verticalInches: Number(l.vertical_inches),
        coachId: l.coach_id,
        coachNote: l.coach_note,
        coachVerified: Boolean(l.coach_verified),
      })),
      videoSubmissions: vidsRaw.map((v) => ({
        id: v.id,
        bookingNumber: v.booking_number,
        athleteName: v.athlete_name,
        clipTitle: v.clip_title,
        videoUrlOrNote: v.video_url_or_note,
        coachId: v.coach_id,
        coachFeedback: v.coach_feedback,
        status: v.status,
        submittedAt: v.submitted_at,
      })),
    };
  }

  return {
    booking,
    portalEntitled: true,
    jumpLogs: memJumpLogs.filter((l) => l.bookingNumber === booking.bookingNumber),
    videoSubmissions: memVideos.filter((v) => v.bookingNumber === booking.bookingNumber),
  };
}

export async function findEntitledBookingByNumber(
  bookingNumber: string
): Promise<{ ok: true; booking: BookingRecord } | { ok: false; status: number; error: string }> {
  const rawRow = await fetchBookingRowInternal(bookingNumber);
  if (!rawRow) {
    return { ok: false, status: 404, error: "Unauthorized ticket verification." };
  }
  const booking = "booking_number" in rawRow ? mapSbBooking(rawRow) : (rawRow as BookingRecord);
  if (!isBookingEntitled(booking)) {
    return {
      ok: false,
      status: 403,
      error: "Payment verification required before editing drills, pain scores, jump logs, or video reviews.",
    };
  }
  return { ok: true, booking };
}

export async function updateAthleteDrillOrPain(
  bookingNumber: string,
  patch: {
    toggleDrillId?: string;
    morningPainScore?: number;
    activePainTrackId?: PainTrackId;
  }
) {
  const bookingCheck = await findEntitledBookingByNumber(bookingNumber);
  if (!bookingCheck.ok) return bookingCheck;
  const booking = bookingCheck.booking;

  let nextDrills = [...booking.completedDrills];
  if (patch.toggleDrillId) {
    nextDrills = nextDrills.includes(patch.toggleDrillId)
      ? nextDrills.filter((d) => d !== patch.toggleDrillId)
      : [...nextDrills, patch.toggleDrillId];
  }

  let nextPainScore = booking.morningPainScore;
  let nextTrack = booking.activePainTrackId;

  if (typeof patch.morningPainScore === "number") {
    nextPainScore = Math.min(10, Math.max(0, Math.round(patch.morningPainScore)));
    if (nextPainScore >= 3 && nextTrack === "healthy") {
      nextTrack = "patellar";
    } else if (nextPainScore < 3 && (nextTrack === "patellar" || nextTrack === "achilles")) {
      nextTrack = "healthy";
    }
  }
  if (patch.activePainTrackId) {
    nextTrack = patch.activePainTrackId;
  }

  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ booking_number: `eq.${booking.bookingNumber}` });
    await sbFetch(`bookings?${qs.toString()}`, {
      method: "PATCH",
      body: JSON.stringify({
        completed_drills: nextDrills,
        morning_pain_score: nextPainScore,
        active_pain_track: nextTrack,
      }),
    });
  } else {
    booking.completedDrills = nextDrills;
    booking.morningPainScore = nextPainScore;
    booking.activePainTrackId = nextTrack;
  }

  const refreshed = await getPortalDataByBookingNumber(booking.bookingNumber);
  if (!refreshed) {
    return { ok: false as const, status: 404, error: "Unauthorized ticket verification." };
  }
  return { ok: true as const, data: refreshed };
}

export async function addVerifiedAthleteVideo(
  bookingNumber: string,
  clipTitle: string,
  videoUrlOrNote: string,
  coachId: CoachId
) {
  const bookingCheck = await findEntitledBookingByNumber(bookingNumber);
  if (!bookingCheck.ok) return bookingCheck;
  const booking = bookingCheck.booking;

  if (/^(javascript|vbscript|data):/i.test(videoUrlOrNote.trim())) {
    return { ok: false as const, status: 400, error: "Enter a valid https video link or plain text training note." };
  }

  const feedback = "Queued for technique review. Check back after coach notes update.";
  if (getSupabaseConfig()) {
    const existingQs = new URLSearchParams({
      select: "id",
      booking_number: `eq.${booking.bookingNumber}`,
      limit: String(MAX_VIDEOS_PER_BOOKING + 1),
    });
    const existing = await sbFetch<{ id: string }[]>(`video_submissions?${existingQs.toString()}`);
    if (existing.length >= MAX_VIDEOS_PER_BOOKING) {
      return { ok: false as const, status: 429, error: `Maximum ${MAX_VIDEOS_PER_BOOKING} video submissions reached for this ticket.` };
    }

    await sbFetch("video_submissions", {
      method: "POST",
      body: JSON.stringify({
        booking_number: booking.bookingNumber,
        athlete_name: booking.athleteName,
        clip_title: clipTitle,
        video_url_or_note: videoUrlOrNote,
        coach_id: coachId,
        coach_feedback: feedback,
        status: "PENDING_REVIEW",
        submitted_at: formatManilaDateShort(),
      }),
    });
  } else {
    const existingCount = memVideos.filter((v) => v.bookingNumber === booking.bookingNumber).length;
    if (existingCount >= MAX_VIDEOS_PER_BOOKING) {
      return { ok: false as const, status: 429, error: `Maximum ${MAX_VIDEOS_PER_BOOKING} video submissions reached for this ticket.` };
    }
    memVideos.unshift({
      id: `vid-${Date.now()}`,
      bookingNumber: booking.bookingNumber,
      athleteName: booking.athleteName,
      clipTitle,
      videoUrlOrNote,
      coachId,
      coachFeedback: feedback,
      status: "PENDING_REVIEW",
      submittedAt: formatManilaDateShort(),
    });
  }

  const refreshed = await getPortalDataByBookingNumber(booking.bookingNumber);
  if (!refreshed) {
    return { ok: false as const, status: 404, error: "Unauthorized ticket verification." };
  }
  return { ok: true as const, data: refreshed };
}

export async function addJumpLogForBooking(entry: {
  bookingNumber: string;
  verticalInches: number;
  standingReachCm?: number;
  coachId: CoachId;
  coachNote: string;
  isPortalAthlete?: boolean;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  let target: BookingRecord | null = null;
  if (entry.isPortalAthlete) {
    const check = await findEntitledBookingByNumber(entry.bookingNumber);
    if (!check.ok) return check;
    target = check.booking;
  } else {
    const rawRow = await fetchBookingRowInternal(entry.bookingNumber);
    if (rawRow) {
      target = "booking_number" in rawRow ? mapSbBooking(rawRow) : (rawRow as BookingRecord);
    }
  }

  if (!target) {
    return { ok: false, status: 404, error: "Booking ticket not found." };
  }

  const reachCm = entry.standingReachCm ?? target.standingReachCm;
  const vert = Math.round(entry.verticalInches * 10) / 10;
  const coachVerified = !entry.isPortalAthlete;

  if (getSupabaseConfig()) {
    const existingQs = new URLSearchParams({
      select: "id",
      booking_number: `eq.${target.bookingNumber}`,
      limit: String(MAX_JUMP_LOGS_PER_BOOKING + 1),
    });
    const existing = await sbFetch<{ id: string }[]>(`jump_logs?${existingQs.toString()}`);
    if (existing.length >= MAX_JUMP_LOGS_PER_BOOKING) {
      return { ok: false, status: 429, error: `Maximum ${MAX_JUMP_LOGS_PER_BOOKING} jump log entries reached for this booking.` };
    }
    const nextWeek = `W${existing.length + 1}`;
    const logPayload: Record<string, unknown> = {
      booking_number: target.bookingNumber,
      athlete_name: target.athleteName,
      week_label: nextWeek,
      recorded_date: formatManilaDateShort(),
      standing_reach_cm: reachCm,
      vertical_inches: vert,
      coach_id: entry.coachId,
      coach_note: entry.coachNote,
      coach_verified: coachVerified,
    };
    try {
      await sbFetch("jump_logs", { method: "POST", body: JSON.stringify(logPayload) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("PGRST204")) throw err;
      delete logPayload.coach_verified;
      await sbFetch("jump_logs", { method: "POST", body: JSON.stringify(logPayload) });
    }
    const patchQs = new URLSearchParams({ booking_number: `eq.${target.bookingNumber}` });
    await sbFetch(`bookings?${patchQs.toString()}`, {
      method: "PATCH",
      body: JSON.stringify({
        current_vertical_in: Math.max(target.currentVerticalIn, vert),
        standing_reach_cm: reachCm,
      }),
    });
  } else {
    const existing = memJumpLogs.filter((l) => l.bookingNumber === target.bookingNumber);
    if (existing.length >= MAX_JUMP_LOGS_PER_BOOKING) {
      return { ok: false, status: 429, error: `Maximum ${MAX_JUMP_LOGS_PER_BOOKING} jump log entries reached for this booking.` };
    }
    memJumpLogs.push({
      id: `jl-${Date.now()}`,
      bookingNumber: target.bookingNumber,
      athleteName: target.athleteName,
      weekLabel: `W${existing.length + 1}`,
      recordedDate: formatManilaDateShort(),
      standingReachCm: reachCm,
      verticalInches: vert,
      coachId: entry.coachId,
      coachNote: entry.coachNote,
      coachVerified,
    });
    target.currentVerticalIn = Math.max(target.currentVerticalIn, vert);
    target.standingReachCm = reachCm;
  }

  return { ok: true };
}

export async function getAdminSnapshot(options?: { limit?: number; offset?: number }) {
  assertDatabaseReady();
  const safeLimit = Math.min(500, Math.max(10, Math.floor(options?.limit ?? 250)));
  const safeOffset = Math.max(0, Math.floor(options?.offset ?? 0));

  if (getSupabaseConfig()) {
    const catalogSync = await syncCatalogProgramsToSupabase().catch(
      (err): CatalogSyncSummary => ({
        mode: "supabase",
        status: "error",
        syncedCount: CATALOG_PROGRAMS.length,
        deactivatedIds: [],
        lastSyncedAt: lastCatalogSync?.lastSyncedAt ?? null,
        error: err instanceof Error ? err.message : "Catalog sync failed.",
      })
    );
    const bQs = new URLSearchParams({
      select: "*",
      order: "created_at.desc",
      limit: String(safeLimit + 1),
      offset: String(safeOffset),
    });
    const [bRaw, lRaw, vRaw, iRaw] = await Promise.all([
      sbFetch<SbBookingRow[]>(`bookings?${bQs.toString()}`),
      sbFetch<
        {
          id: string;
          booking_number: string;
          athlete_name: string;
          week_label: string;
          recorded_date: string;
          standing_reach_cm: number;
          vertical_inches: number;
          coach_id: CoachId;
          coach_note: string;
          coach_verified?: boolean | null;
        }[]
      >("jump_logs?select=*&order=created_at.asc&limit=500"),
      sbFetch<
        {
          id: string;
          booking_number: string;
          athlete_name: string;
          clip_title: string;
          video_url_or_note: string;
          coach_id: CoachId;
          coach_feedback: string;
          status: "REVIEWED" | "PENDING_REVIEW";
          submitted_at: string;
        }[]
      >("video_submissions?select=*&order=created_at.desc&limit=250"),
      sbFetch<
        {
          id: string;
          name: string;
          age: string;
          guardian_consent?: boolean;
          guardian_name?: string;
          guardian_phone?: string;
          consent_accepted_at?: string | null;
          phone: string;
          email: string;
          source_channel: SourceChannelId;
          social_handle: string;
          interest: string;
          message: string;
          resolved: boolean;
          created_at: string;
        }[]
      >("inquiries?select=*&order=created_at.desc&limit=250"),
    ]);

    const hasMoreBookings = bRaw.length > safeLimit;
    const trimmedBookings = hasMoreBookings ? bRaw.slice(0, safeLimit) : bRaw;

    return {
      storageMode: "supabase" as const,
      catalogSync,
      hasMoreBookings,
      bookings: trimmedBookings.map(mapSbBooking),
      jumpLogs: lRaw.map((l) => ({
        id: l.id,
        bookingNumber: l.booking_number,
        athleteName: l.athlete_name,
        weekLabel: l.week_label,
        recordedDate: l.recorded_date,
        standingReachCm: Number(l.standing_reach_cm),
        verticalInches: Number(l.vertical_inches),
        coachId: l.coach_id,
        coachNote: l.coach_note,
        coachVerified: Boolean(l.coach_verified),
      })),
      videoSubmissions: vRaw.map((v) => ({
        id: v.id,
        bookingNumber: v.booking_number,
        athleteName: v.athlete_name,
        clipTitle: v.clip_title,
        videoUrlOrNote: v.video_url_or_note,
        coachId: v.coach_id,
        coachFeedback: v.coach_feedback,
        status: v.status,
        submittedAt: v.submitted_at,
      })),
      inquiries: iRaw.map((i) => ({
        id: i.id,
        name: i.name,
        age: i.age,
        guardianConsent: Boolean(i.guardian_consent),
        guardianName: i.guardian_name || "",
        guardianPhone: i.guardian_phone || "",
        consentAcceptedAt: i.consent_accepted_at ?? null,
        phone: i.phone,
        email: i.email,
        sourceChannel: i.source_channel,
        socialHandle: i.social_handle,
        interest: i.interest,
        message: i.message,
        resolved: Boolean(i.resolved),
        createdAt: i.created_at,
      })),
    };
  }

  const sliced = memBookings.slice(safeOffset, safeOffset + safeLimit);
  return {
    storageMode: "local_memory" as const,
    catalogSync: {
      mode: "local_memory" as const,
      status: "skipped_local_memory" as const,
      syncedCount: CATALOG_PROGRAMS.length,
      deactivatedIds: [],
      lastSyncedAt: null,
    },
    hasMoreBookings: memBookings.length > safeOffset + safeLimit,
    bookings: sliced,
    jumpLogs: [...memJumpLogs],
    videoSubmissions: [...memVideos],
    inquiries: [...memInquiries],
  };
}

async function reconcileAccountPaidAccessAfterRevocation(booking: BookingRecord): Promise<void> {
  const cleanEmail = booking.email.trim().toLowerCase();
  const validEmail = isValidStrictEmail(cleanEmail);
  const nowIso = new Date().toISOString();

  if (getSupabaseConfig()) {
    const filter: Record<string, string> | null =
      booking.accountId && validEmail
        ? { or: `(id.eq.${booking.accountId},email.eq."${cleanEmail}")` }
        : booking.accountId
          ? { id: `eq.${booking.accountId}` }
          : validEmail
            ? { email: `eq.${cleanEmail}` }
            : null;
    if (!filter) return;
    const accQs = new URLSearchParams({ select: "*", ...filter });
    const matchedAccounts = await sbFetch<SbAthleteAccountRow[]>(`athlete_accounts?${accQs.toString()}`).catch(() => []);
    for (const accRow of matchedAccounts) {
      const bookings = await fetchBookingsForAccountIdentity(accRow.id, accRow.email);
      const activePaid = bookings.find((b) => isBookingEntitled(b));
      const nextPatch = activePaid
        ? {
            has_paid_access: true,
            paid_program_id: activePaid.programId,
            paid_at: activePaid.paidAt ?? nowIso,
            updated_at: nowIso,
          }
        : {
            has_paid_access: false,
            paid_program_id: null,
            paid_at: null,
            updated_at: nowIso,
          };
      const patchQs = new URLSearchParams({ id: `eq.${accRow.id}` });
      await sbFetch(`athlete_accounts?${patchQs.toString()}`, {
        method: "PATCH",
        body: JSON.stringify(nextPatch),
      }).catch(() => {});
    }
    return;
  }

  for (const acc of memAccounts) {
    if (acc.id === booking.accountId || (validEmail && acc.email.trim().toLowerCase() === cleanEmail)) {
      const accLower = acc.email.trim().toLowerCase();
      const activePaid = memBookings.find(
        (b) => (b.accountId === acc.id || b.email.trim().toLowerCase() === accLower) && isBookingEntitled(b)
      );
      if (activePaid) {
        acc.hasPaidAccess = true;
        acc.paidProgramId = activePaid.programId;
        acc.paidAt = activePaid.paidAt ?? nowIso;
      } else {
        acc.hasPaidAccess = false;
        acc.paidProgramId = null;
        acc.paidAt = null;
      }
      acc.updatedAt = nowIso;
    }
  }
}

export async function adminUpdateBookingStatus(
  id: string,
  status: BookingRecordStatus
): Promise<{ updated: boolean; booking?: BookingRecord; transitionedToPaid?: boolean }> {
  assertDatabaseReady();
  if (getSupabaseConfig()) {
    const checkQs = new URLSearchParams({ select: "id,status", id: `eq.${id}`, limit: "1" });
    const existing = await sbFetch<{ id: string; status: BookingRecordStatus }[]>(`bookings?${checkQs.toString()}`);
    if (!existing[0]) return { updated: false };
    const wasPaid = existing[0].status === "PAID_CONFIRMED" || existing[0].status === "CHECKED_IN";

    const patchBody: Record<string, unknown> = { status };
    if (status === "PAID_CONFIRMED" || status === "CHECKED_IN") {
      patchBody.paid_at = new Date().toISOString();
    } else if (wasPaid) {
      patchBody.paid_at = null;
    }

    const qs = new URLSearchParams({ id: `eq.${id}` });
    const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(patchBody),
    });
    if (!rows[0]) return { updated: false };
    const mapped = mapSbBooking(rows[0]);
    if (isBookingEntitled(mapped)) {
      await grantAccountPaidAccessByBooking(mapped).catch(() => {});
    } else if (wasPaid) {
      await reconcileAccountPaidAccessAfterRevocation(mapped).catch(() => {});
    }
    return {
      updated: true,
      booking: mapped,
      transitionedToPaid: !wasPaid && status === "PAID_CONFIRMED",
    };
  }
  const found = memBookings.find((b) => b.id === id);
  if (!found) return { updated: false };
  const wasPaid = found.status === "PAID_CONFIRMED" || found.status === "CHECKED_IN";
  found.status = status;
  if ((status === "PAID_CONFIRMED" || status === "CHECKED_IN") && !found.paidAt) {
    found.paidAt = new Date().toISOString();
  } else if (wasPaid && !isBookingEntitled(found)) {
    found.paidAt = null;
  }
  if (isBookingEntitled(found)) {
    await grantAccountPaidAccessByBooking(found);
  } else if (wasPaid) {
    await reconcileAccountPaidAccessAfterRevocation(found);
  }
  return {
    updated: true,
    booking: found,
    transitionedToPaid: !wasPaid && status === "PAID_CONFIRMED",
  };
}

export async function adminToggleInquiryResolved(id: string, resolved: boolean) {
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${id}` });
    const rows = await sbFetch<{ id: string }[]>(`inquiries?${qs.toString()}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ resolved }),
    });
    return rows.length > 0;
  }
  const found = memInquiries.find((i) => i.id === id);
  if (!found) return false;
  found.resolved = resolved;
  return true;
}

export async function adminReviewVideo(id: string, coachFeedback: string) {
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${id}` });
    const rows = await sbFetch<{ id: string }[]>(`video_submissions?${qs.toString()}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ coach_feedback: coachFeedback, status: "REVIEWED" }),
    });
    return rows.length > 0;
  }
  const found = memVideos.find((v) => v.id === id);
  if (!found) return false;
  found.coachFeedback = coachFeedback;
  found.status = "REVIEWED";
  return true;
}

export async function attachPaymongoCheckout(bookingNumber: string, checkoutSessionId: string): Promise<void> {
  const cleanNum = bookingNumber.trim().toUpperCase();
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ booking_number: `eq.${cleanNum}` });
    await sbFetch(`bookings?${qs.toString()}`, {
      method: "PATCH",
      body: JSON.stringify({ paymongo_checkout_id: checkoutSessionId }),
    });
    return;
  }
  const found = memBookings.find((b) => b.bookingNumber.toUpperCase() === cleanNum);
  if (found) {
    found.paymongoCheckoutId = checkoutSessionId;
  }
}

export async function findBookingByNumberOrCheckout(
  bookingNumber: string | null,
  checkoutSessionId: string | null
): Promise<BookingRecord | null> {
  const cleanNum = bookingNumber?.trim().toUpperCase() || null;
  const cleanCheckout = checkoutSessionId?.trim() || null;
  if (!cleanNum && !cleanCheckout) return null;

  if (getSupabaseConfig()) {
    if (cleanNum) {
      const qs = new URLSearchParams({ select: "*", booking_number: `eq.${cleanNum}`, limit: "1" });
      const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`);
      if (rows[0]) return mapSbBooking(rows[0]);
    }
    if (cleanCheckout) {
      const qs = new URLSearchParams({ select: "*", paymongo_checkout_id: `eq.${cleanCheckout}`, limit: "1" });
      const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`);
      if (rows[0]) return mapSbBooking(rows[0]);
    }
    return null;
  }

  return (
    memBookings.find(
      (b) =>
        (cleanNum && b.bookingNumber.toUpperCase() === cleanNum) ||
        (cleanCheckout && b.paymongoCheckoutId === cleanCheckout)
    ) ?? null
  );
}

export async function markBookingPaidFromGateway(input: {
  bookingNumber: string | null;
  checkoutSessionId: string | null;
  paymentId: string | null;
  eventId: string | null;
  paidAmountCentavos: number | null;
}): Promise<
  { ok: true; booking: BookingRecord; alreadyPaid: boolean } | { ok: false; status: number; error: string }
> {
  const found = await findBookingByNumberOrCheckout(input.bookingNumber, input.checkoutSessionId);
  if (!found) {
    return { ok: false, status: 404, error: "Matching booking was not found." };
  }

  if (found.paymongoCheckoutId && input.checkoutSessionId && found.paymongoCheckoutId !== input.checkoutSessionId) {
    return { ok: false, status: 409, error: "Checkout session ID mismatch." };
  }

  // Fail closed when gateway did not report a concrete settled payment amount
  if (input.paidAmountCentavos === null || !Number.isFinite(input.paidAmountCentavos)) {
    return { ok: false, status: 400, error: "Missing verified settled payment amount from gateway." };
  }

  const expectedCentavos = Math.round(found.totalAmountPhp * 100);
  if (input.paidAmountCentavos < expectedCentavos) {
    return { ok: false, status: 400, error: "Paid amount is lower than the booking total." };
  }

  if (isBookingEntitled(found) || (input.eventId && found.webhookEventId === input.eventId)) {
    return { ok: true, booking: found, alreadyPaid: true };
  }

  // Prevent late payments on expired/cancelled bookings from silently double-booking rebooked slots
  if (found.status !== "PENDING_PAYMENT") {
    return {
      ok: false,
      status: 409,
      error: "Booking hold expired or cancelled before gateway settlement. Review manually for slot availability or refund.",
    };
  }

  const paidAtIso = new Date().toISOString();
  const nextRef = input.paymentId || found.paymentReference || input.checkoutSessionId || "PAYMONGO_PAID";

  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${found.id}`, status: "eq.PENDING_PAYMENT" });
    const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        status: "PAID_CONFIRMED",
        payment_reference: nextRef,
        ...(input.checkoutSessionId ? { paymongo_checkout_id: input.checkoutSessionId } : {}),
        ...(input.paymentId ? { paymongo_payment_id: input.paymentId } : {}),
        ...(input.eventId ? { webhook_event_id: input.eventId } : {}),
        paid_at: paidAtIso,
      }),
    });
    if (!rows[0]) {
      return {
        ok: false,
        status: 409,
        error: "Booking status changed concurrently before gateway settlement.",
      };
    }
    const mapped = mapSbBooking(rows[0]);
    await grantAccountPaidAccessByBooking(mapped).catch(() => {});
    return {
      ok: true,
      booking: mapped,
      alreadyPaid: false,
    };
  }

  found.status = "PAID_CONFIRMED";
  found.paymentReference = nextRef;
  if (input.checkoutSessionId) found.paymongoCheckoutId = input.checkoutSessionId;
  if (input.paymentId) found.paymongoPaymentId = input.paymentId;
  if (input.eventId) found.webhookEventId = input.eventId;
  found.paidAt = paidAtIso;
  await grantAccountPaidAccessByBooking(found);
  return { ok: true, booking: found, alreadyPaid: false };
}

export async function markBookingExpiredOrCancelled(
  bookingNumber: string | null,
  checkoutSessionId: string | null,
  nextStatus: "EXPIRED" | "CANCELLED" = "EXPIRED"
): Promise<BookingRecord | null> {
  const found = await findBookingByNumberOrCheckout(bookingNumber, checkoutSessionId);
  if (!found) return null;
  if (isBookingEntitled(found)) return found;
  if (nextStatus === "EXPIRED" && found.status !== "PENDING_PAYMENT") return found;
  if (found.status === nextStatus) return found;

  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${found.id}` });
    const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: nextStatus }),
    });
    return rows[0] ? mapSbBooking(rows[0]) : { ...found, status: nextStatus };
  }

  found.status = nextStatus;
  return found;
}

interface SbAthleteAccountRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  age: number;
  phone: string;
  guardian_consent: boolean;
  guardian_name: string;
  guardian_phone: string;
  consent_accepted_at: string | null;
  has_paid_access: boolean;
  paid_program_id: string | null;
  paid_at: string | null;
  reset_otp_hash: string | null;
  reset_otp_expires_at: string | null;
  reset_otp_attempts: number;
  reset_otp_locked_until: string | null;
  reset_otp_sent_at: string | null;
  training_state: Record<string, unknown> | null;
  recovery_state: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

function asPlainObject(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

function mapSbAccount(r: SbAthleteAccountRow): AthleteAccountRecord {
  return {
    id: r.id,
    email: r.email.trim().toLowerCase(),
    passwordHash: r.password_hash,
    fullName: r.full_name,
    age: Number(r.age),
    phone: r.phone || "",
    guardianConsent: Boolean(r.guardian_consent),
    guardianName: r.guardian_name || "",
    guardianPhone: r.guardian_phone || "",
    consentAcceptedAt: r.consent_accepted_at ?? null,
    hasPaidAccess: Boolean(r.has_paid_access),
    paidProgramId: r.paid_program_id ?? null,
    paidAt: r.paid_at ?? null,
    resetOtpHash: r.reset_otp_hash ?? null,
    resetOtpExpiresAt: r.reset_otp_expires_at ?? null,
    resetOtpAttempts: Number(r.reset_otp_attempts ?? 0),
    resetOtpLockedUntil: r.reset_otp_locked_until ?? null,
    resetOtpSentAt: r.reset_otp_sent_at ?? null,
    trainingState: asPlainObject(r.training_state),
    recoveryState: asPlainObject(r.recovery_state),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function toPublicAccount(
  acc: AthleteAccountRecord,
  pending?: { bookingNumber: string; paymentReference: string; paymentMethod: PayMethodId } | null
): PublicAthleteAccount {
  return {
    id: acc.id,
    email: acc.email,
    fullName: acc.fullName,
    age: acc.age,
    phone: acc.phone,
    guardianConsent: acc.guardianConsent,
    guardianName: acc.guardianName,
    guardianPhone: acc.guardianPhone,
    consentAcceptedAt: acc.consentAcceptedAt,
    hasPaidAccess: acc.hasPaidAccess,
    paidProgramId: acc.paidProgramId,
    paidAt: acc.paidAt,
    pendingBookingNumber: pending?.bookingNumber ?? null,
    pendingPaymentRef: pending?.paymentReference ?? null,
    pendingPaymentMethod: pending?.paymentMethod ?? null,
    trainingState: acc.trainingState,
    recoveryState: acc.recoveryState,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  };
}

async function fetchBookingsForAccountIdentity(accountId: string, email: string): Promise<BookingRecord[]> {
  assertDatabaseReady();
  const cleanEmail = email.trim().toLowerCase();
  const validEmail = isValidStrictEmail(cleanEmail);
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams(
      validEmail
        ? {
            select: "*",
            or: `(account_id.eq.${accountId},email.eq."${cleanEmail}")`,
            order: "created_at.desc",
            limit: "25",
          }
        : {
            select: "*",
            account_id: `eq.${accountId}`,
            order: "created_at.desc",
            limit: "25",
          }
    );
    const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`).catch(async () => {
      if (!validEmail) return [];
      const fallbackQs = new URLSearchParams({
        select: "*",
        email: `eq.${cleanEmail}`,
        order: "created_at.desc",
        limit: "25",
      });
      return sbFetch<SbBookingRow[]>(`bookings?${fallbackQs.toString()}`);
    });
    return (rows ?? []).map(mapSbBooking);
  }
  return memBookings
    .filter((b) => b.accountId === accountId || (validEmail && b.email.trim().toLowerCase() === cleanEmail))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

async function syncAndSerializeAccount(acc: AthleteAccountRecord): Promise<PublicAthleteAccount> {
  const bookings = await fetchBookingsForAccountIdentity(acc.id, acc.email);
  const paidBooking = bookings.find((b) => isBookingEntitled(b));

  if (!acc.hasPaidAccess && paidBooking) {
    const nowIso = new Date().toISOString();
    acc.hasPaidAccess = true;
    acc.paidProgramId = paidBooking.programId;
    acc.paidAt = paidBooking.paidAt ?? nowIso;
    acc.updatedAt = nowIso;
    if (getSupabaseConfig()) {
      const qs = new URLSearchParams({ id: `eq.${acc.id}` });
      await sbFetch(`athlete_accounts?${qs.toString()}`, {
        method: "PATCH",
        body: JSON.stringify({
          has_paid_access: true,
          paid_program_id: acc.paidProgramId,
          paid_at: acc.paidAt,
          updated_at: nowIso,
        }),
      }).catch(() => {});
    }
  }

  const pendingBooking =
    !acc.hasPaidAccess
      ? bookings.find(
          (b) =>
            (b.status === "PENDING_VERIFICATION" || b.status === "PENDING_PAYMENT") &&
            !isPendingBookingExpired(b)
        ) ?? null
      : null;

  return toPublicAccount(
    acc,
    pendingBooking
      ? {
          bookingNumber: pendingBooking.bookingNumber,
          paymentReference: pendingBooking.paymentReference,
          paymentMethod: pendingBooking.paymentMethod,
        }
      : null
  );
}

async function fetchAccountRowByEmail(email: string): Promise<AthleteAccountRecord | null> {
  assertDatabaseReady();
  const cleanEmail = email.trim().toLowerCase();
  if (!isValidStrictEmail(cleanEmail)) return null;
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ select: "*", email: `eq.${cleanEmail}`, limit: "1" });
    const rows = await sbFetch<SbAthleteAccountRow[]>(`athlete_accounts?${qs.toString()}`);
    return rows[0] ? mapSbAccount(rows[0]) : null;
  }
  return memAccounts.find((a) => a.email.trim().toLowerCase() === cleanEmail) ?? null;
}

async function fetchAccountRowById(id: string): Promise<AthleteAccountRecord | null> {
  assertDatabaseReady();
  const cleanId = id.trim();
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(cleanId)) return null;
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ select: "*", id: `eq.${cleanId}`, limit: "1" });
    const rows = await sbFetch<SbAthleteAccountRow[]>(`athlete_accounts?${qs.toString()}`);
    return rows[0] ? mapSbAccount(rows[0]) : null;
  }
  return memAccounts.find((a) => a.id === cleanId) ?? null;
}

export async function createAthleteAccount(
  input: ValidatedRegisterInput & { passwordHash: string }
): Promise<
  | { ok: true; account: PublicAthleteAccount; pwEpoch: string }
  | { ok: false; status: number; error: string }
> {
  assertDatabaseReady();
  const cleanEmail = input.email.trim().toLowerCase();
  if (!isValidStrictEmail(cleanEmail)) {
    return { ok: false, status: 400, error: "Enter a valid email address for your FA Zone account." };
  }

  return withKeyedLock(`acc-reg:${cleanEmail}`, async () => {
    const existing = await fetchAccountRowByEmail(cleanEmail);
    if (existing) {
      return {
        ok: false,
        status: 409,
        error: "An account with this email already exists. Sign in instead.",
      };
    }

    const nowIso = new Date().toISOString();
    const consentIso = input.privacyConsent ? nowIso : null;

    let created: AthleteAccountRecord;
    if (getSupabaseConfig()) {
      let rows: SbAthleteAccountRow[];
      try {
        rows = await sbFetch<SbAthleteAccountRow[]>("athlete_accounts", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({
            email: cleanEmail,
            password_hash: input.passwordHash,
            full_name: input.fullName,
            age: input.age,
            phone: input.phone,
            guardian_consent: input.guardianConsent,
            guardian_name: input.guardianName,
            guardian_phone: input.guardianPhone,
            consent_accepted_at: consentIso,
            has_paid_access: false,
            training_state: {},
            recovery_state: {},
          }),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("23505") || msg.includes("409") || msg.toLowerCase().includes("duplicate")) {
          return {
            ok: false,
            status: 409,
            error: "An account with this email already exists. Sign in instead.",
          };
        }
        throw err;
      }
      if (!rows[0]) {
        throw new Error("Could not create athlete account.");
      }
      created = mapSbAccount(rows[0]);
    } else {
      created = {
        id: `acc-${Date.now()}-${randomBytes(4).toString("hex")}`,
        email: cleanEmail,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        age: input.age,
        phone: input.phone,
        guardianConsent: input.guardianConsent,
        guardianName: input.guardianName,
        guardianPhone: input.guardianPhone,
        consentAcceptedAt: consentIso,
        hasPaidAccess: false,
        paidProgramId: null,
        paidAt: null,
        resetOtpHash: null,
        resetOtpExpiresAt: null,
        resetOtpAttempts: 0,
        resetOtpLockedUntil: null,
        resetOtpSentAt: null,
        trainingState: {},
        recoveryState: {},
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      memAccounts.unshift(created);
    }

    const synced = await syncAndSerializeAccount(created);
    return { ok: true, account: synced, pwEpoch: computeAccountPasswordEpoch(created.passwordHash) };
  });
}

export async function authenticateAthleteAccount(
  email: string,
  password: string
): Promise<
  | { ok: true; account: PublicAthleteAccount; pwEpoch: string }
  | { ok: false; status: number; error: string }
> {
  assertDatabaseReady();
  const row = await fetchAccountRowByEmail(email);
  if (!row || !verifyPasswordScrypt(password, row.passwordHash)) {
    return {
      ok: false,
      status: 401,
      error: "Invalid email or password.",
    };
  }
  const account = await syncAndSerializeAccount(row);
  return { ok: true, account, pwEpoch: computeAccountPasswordEpoch(row.passwordHash) };
}

export async function getAthleteAccountById(accountId: string): Promise<PublicAthleteAccount | null> {
  assertDatabaseReady();
  const row = await fetchAccountRowById(accountId);
  if (!row) return null;
  return syncAndSerializeAccount(row);
}

export async function verifyAccountSessionAgainstStore(
  accountId: string,
  pwEpoch: string
): Promise<PublicAthleteAccount | null> {
  assertDatabaseReady();
  const row = await fetchAccountRowById(accountId);
  if (!row || !isPasswordEpochValid(row.passwordHash, pwEpoch)) {
    return null;
  }
  return syncAndSerializeAccount(row);
}

export async function requestAccountPasswordReset(
  email: string
): Promise<
  | { ok: true; fullName: string; email: string; otpCode: string; expiresMinutes: number }
  | { ok: false; status: number; error: string }
> {
  assertDatabaseReady();
  const cleanEmail = email.trim().toLowerCase();
  if (!isValidStrictEmail(cleanEmail)) {
    return { ok: false, status: 400, error: "Enter a valid account email address." };
  }

  return withKeyedLock(`acc-reset:${cleanEmail}`, async () => {
    const row = await fetchAccountRowByEmail(cleanEmail);
    if (!row) {
      return { ok: false, status: 404, error: "No matching account." };
    }
    const nowMs = Date.now();
    const lockedUntilMs = row.resetOtpLockedUntil ? Date.parse(row.resetOtpLockedUntil) : 0;
    if (lockedUntilMs > nowMs) {
      const mins = Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 60000));
      return { ok: false, status: 429, error: `Password reset temporarily locked. Try again in ${mins} min.` };
    }
    const sentAtMs = row.resetOtpSentAt ? Date.parse(row.resetOtpSentAt) : 0;
    if (sentAtMs > 0 && nowMs - sentAtMs < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - (nowMs - sentAtMs)) / 1000));
      return { ok: false, status: 429, error: `Wait ${waitSec}s before requesting another reset code.` };
    }

    const otpCode = generateSixDigitOtp();
    const otpHash = hashAccountResetOtp(row.email, otpCode);
    if (!otpHash) {
      return { ok: false, status: 500, error: "Reset code generation failed." };
    }
    const expiresAtIso = new Date(nowMs + 15 * 60 * 1000).toISOString();
    const sentIso = new Date(nowMs).toISOString();

    if (getSupabaseConfig()) {
      const qs = new URLSearchParams({ id: `eq.${row.id}` });
      await sbFetch(`athlete_accounts?${qs.toString()}`, {
        method: "PATCH",
        body: JSON.stringify({
          reset_otp_hash: otpHash,
          reset_otp_expires_at: expiresAtIso,
          reset_otp_sent_at: sentIso,
          reset_otp_attempts: 0,
          reset_otp_locked_until: null,
        }),
      });
    } else {
      row.resetOtpHash = otpHash;
      row.resetOtpExpiresAt = expiresAtIso;
      row.resetOtpSentAt = sentIso;
      row.resetOtpAttempts = 0;
      row.resetOtpLockedUntil = null;
    }

    return {
      ok: true,
      fullName: row.fullName,
      email: row.email,
      otpCode,
      expiresMinutes: 15,
    };
  });
}

export async function verifyAndResetAccountPassword(
  email: string,
  otpCode: string,
  nextPasswordHash: string
): Promise<
  | { ok: true; account: PublicAthleteAccount; pwEpoch: string }
  | { ok: false; status: number; error: string }
> {
  assertDatabaseReady();
  const cleanEmail = email.trim().toLowerCase();
  if (!isValidStrictEmail(cleanEmail)) {
    return { ok: false, status: 400, error: "Enter a valid account email address." };
  }

  return withKeyedLock(`acc-reset:${cleanEmail}`, async () => {
    const row = await fetchAccountRowByEmail(cleanEmail);
    if (!row) {
      return { ok: false, status: 401, error: "Invalid email or verification code." };
    }

    const nowMs = Date.now();
    const lockedUntilMs = row.resetOtpLockedUntil ? Date.parse(row.resetOtpLockedUntil) : 0;
    if (lockedUntilMs > nowMs) {
      const mins = Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 60000));
      return { ok: false, status: 429, error: `Too many failed codes. Try again in ${mins} min.` };
    }

    const expMs = row.resetOtpExpiresAt ? Date.parse(row.resetOtpExpiresAt) : 0;
    if (!row.resetOtpHash || expMs < nowMs) {
      return { ok: false, status: 401, error: "Reset code expired or missing. Request a new code." };
    }

    if (!verifyAccountResetOtpHash(row.email, otpCode, row.resetOtpHash)) {
      const attempts = row.resetOtpAttempts + 1;
      const locked = attempts >= MAX_PORTAL_FAILED_ATTEMPTS;
      const lockedIso = locked ? new Date(nowMs + PORTAL_LOCKOUT_MS).toISOString() : null;
      if (getSupabaseConfig()) {
        const qs = new URLSearchParams({
          id: `eq.${row.id}`,
          reset_otp_attempts: `eq.${row.resetOtpAttempts}`,
        });
        await sbFetch<SbAthleteAccountRow[]>(`athlete_accounts?${qs.toString()}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({
            reset_otp_attempts: attempts,
            reset_otp_locked_until: lockedIso,
          }),
        }).catch(() => []);
      } else {
        row.resetOtpAttempts = attempts;
        row.resetOtpLockedUntil = lockedIso;
      }
      return {
        ok: false,
        status: locked ? 429 : 401,
        error: locked
          ? "Too many failed codes. Password reset locked for 15 minutes."
          : "Invalid or expired reset verification code.",
      };
    }

    const nowIso = new Date(nowMs).toISOString();
    if (getSupabaseConfig()) {
      const qs = new URLSearchParams({
        id: `eq.${row.id}`,
        reset_otp_hash: `eq.${row.resetOtpHash}`,
      });
      const updated = await sbFetch<SbAthleteAccountRow[]>(`athlete_accounts?${qs.toString()}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          password_hash: nextPasswordHash,
          reset_otp_hash: null,
          reset_otp_expires_at: null,
          reset_otp_attempts: 0,
          reset_otp_locked_until: null,
          updated_at: nowIso,
        }),
      });
      if (!updated[0]) {
        return { ok: false, status: 401, error: "Reset code already consumed or expired." };
      }
      row.passwordHash = nextPasswordHash;
    } else {
      row.passwordHash = nextPasswordHash;
      row.resetOtpHash = null;
      row.resetOtpExpiresAt = null;
      row.resetOtpAttempts = 0;
      row.resetOtpLockedUntil = null;
      row.updatedAt = nowIso;
    }

    return {
      ok: true,
      account: await syncAndSerializeAccount(row),
      pwEpoch: computeAccountPasswordEpoch(nextPasswordHash),
    };
  });
}

export async function grantAccountPaidAccessByBooking(booking: BookingRecord): Promise<void> {
  if (!isBookingEntitled(booking)) return;
  const paidIso = booking.paidAt || new Date().toISOString();
  const cleanEmail = booking.email.trim().toLowerCase();
  const validEmail = isValidStrictEmail(cleanEmail);

  if (getSupabaseConfig()) {
    const qs =
      booking.accountId && validEmail
        ? new URLSearchParams({ or: `(id.eq.${booking.accountId},email.eq."${cleanEmail}")` })
        : booking.accountId
          ? new URLSearchParams({ id: `eq.${booking.accountId}` })
          : validEmail
            ? new URLSearchParams({ email: `eq.${cleanEmail}` })
            : null;
    if (qs) {
      await sbFetch(`athlete_accounts?${qs.toString()}`, {
        method: "PATCH",
        body: JSON.stringify({
          has_paid_access: true,
          paid_program_id: booking.programId,
          paid_at: paidIso,
          updated_at: new Date().toISOString(),
        }),
      }).catch(() => {});
    }
  } else {
    for (const acc of memAccounts) {
      if (acc.id === booking.accountId || (validEmail && acc.email.trim().toLowerCase() === cleanEmail)) {
        acc.hasPaidAccess = true;
        acc.paidProgramId = booking.programId;
        acc.paidAt = paidIso;
        acc.updatedAt = new Date().toISOString();
      }
    }
  }

  // Only backfill baseline body measurements after booking payment clears
  await seedAccountBaselineProfileFromBooking(
    booking.accountId,
    {
      email: booking.email,
      fullName: booking.athleteName,
      age: booking.age,
      heightCm: booking.heightCm,
      weightKg: booking.weightKg,
      standingReachCm: booking.standingReachCm,
    },
    { allowVerifiedPaidEmailMatch: true }
  ).catch(() => {});
}

export async function getAccountAppData(accountId: string): Promise<
  | {
      ok: true;
      account: PublicAthleteAccount;
      booking: BookingRecord | null;
      jumpLogs: JumpLogRecord[];
      videoSubmissions: VideoSubmissionRecord[];
    }
  | { ok: false; status: number; error: string; account?: PublicAthleteAccount }
> {
  assertDatabaseReady();
  const row = await fetchAccountRowById(accountId);
  if (!row) {
    return { ok: false, status: 401, error: "Account session expired. Sign in again." };
  }
  const account = await syncAndSerializeAccount(row);
  if (!account.hasPaidAccess) {
    return {
      ok: false,
      status: 403,
      error: "One-time payment required to access the training program.",
      account,
    };
  }

  const bookings = await fetchBookingsForAccountIdentity(row.id, row.email);
  const primaryBooking = bookings.find((b) => isBookingEntitled(b)) ?? bookings[0] ?? null;
  if (!primaryBooking) {
    return {
      ok: true,
      account,
      booking: null,
      jumpLogs: [],
      videoSubmissions: [],
    };
  }

  const portalData = await getPortalDataByBookingNumber(primaryBooking.bookingNumber);
  return {
    ok: true,
    account,
    booking: portalData?.booking ?? primaryBooking,
    jumpLogs: portalData?.jumpLogs ?? [],
    videoSubmissions: portalData?.videoSubmissions ?? [],
  };
}

function mergeSyncRecordArray<T extends Record<string, unknown>>(
  existingRaw: unknown,
  incomingRaw: unknown,
  keyField: string,
  maxItems: number,
  sortMode: "desc_completed" | "asc_created" | "asc_date"
): T[] {
  const map = new Map<string, T>();
  const addList = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const rec = item as T;
      const k = rec[keyField];
      if (typeof k === "string" && k.trim()) {
        map.set(k, rec);
      }
    }
  };
  addList(existingRaw);
  addList(incomingRaw);
  const combined = Array.from(map.values());
  if (sortMode === "desc_completed") {
    combined.sort((a, b) => Date.parse(String(b.completedAt ?? "")) - Date.parse(String(a.completedAt ?? "")));
    return combined.slice(0, maxItems);
  }
  if (sortMode === "asc_created") {
    combined.sort((a, b) => Date.parse(String(a.createdAt ?? "")) - Date.parse(String(b.createdAt ?? "")));
    return combined.slice(-maxItems);
  }
  combined.sort((a, b) => String(a.manilaDate ?? "").localeCompare(String(b.manilaDate ?? "")));
  return combined.slice(-maxItems);
}

export async function syncAccountOfflineState(
  accountId: string,
  patch: {
    trainingState?: Record<string, unknown>;
    recoveryState?: Record<string, unknown>;
  }
): Promise<
  | { ok: true; account: PublicAthleteAccount }
  | { ok: false; status: number; error: string }
> {
  assertDatabaseReady();
  const row = await fetchAccountRowById(accountId);
  if (!row) {
    return { ok: false, status: 401, error: "Sign in before syncing workouts." };
  }
  const checked = await syncAndSerializeAccount(row);
  if (!checked.hasPaidAccess) {
    return {
      ok: false,
      status: 403,
      error: "One-time payment required to access the training program.",
    };
  }

  const nextTraining: Record<string, unknown> = patch.trainingState
    ? {
        ...row.trainingState,
        ...patch.trainingState,
        workouts: mergeSyncRecordArray(
          row.trainingState?.workouts,
          patch.trainingState.workouts,
          "id",
          40,
          "desc_completed"
        ),
        jumps: mergeSyncRecordArray(
          row.trainingState?.jumps,
          patch.trainingState.jumps,
          "id",
          60,
          "asc_created"
        ),
      }
    : row.trainingState;

  const nextRecovery: Record<string, unknown> = patch.recoveryState
    ? {
        ...row.recoveryState,
        ...patch.recoveryState,
        checkins: mergeSyncRecordArray(
          row.recoveryState?.checkins,
          patch.recoveryState.checkins,
          "manilaDate",
          45,
          "asc_date"
        ),
      }
    : row.recoveryState;

  const nowIso = new Date().toISOString();

  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${row.id}` });
    const updatedRows = await sbFetch<SbAthleteAccountRow[]>(`athlete_accounts?${qs.toString()}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        training_state: nextTraining,
        recovery_state: nextRecovery,
        updated_at: nowIso,
      }),
    });
    const finalRow = updatedRows[0]
      ? mapSbAccount(updatedRows[0])
      : { ...row, trainingState: nextTraining, recoveryState: nextRecovery, updatedAt: nowIso };
    return { ok: true, account: await syncAndSerializeAccount(finalRow) };
  }

  row.trainingState = nextTraining;
  row.recoveryState = nextRecovery;
  row.updatedAt = nowIso;
  return { ok: true, account: await syncAndSerializeAccount(row) };
}

