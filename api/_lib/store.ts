import { randomBytes } from "node:crypto";
import {
  CATALOG_PROGRAMS,
  computeCatalogFees,
  DIGITAL_SLOT_LABEL,
  findCatalogProgram,
  TIME_SLOTS,
  type CoachId,
  type PainTrackId,
  type PayMethodId,
  type ProgramId,
  type SourceChannelId,
} from "../../shared/catalog.js";
import { normalizePhoneLast4, type ValidatedBookingInput, type ValidatedInquiryInput } from "./security.js";

export type BookingRecordStatus =
  | "PENDING_VERIFICATION"
  | "PENDING_PAYMENT"
  | "PAID_CONFIRMED"
  | "CASH_HOLD"
  | "CHECKED_IN"
  | "CANCELLED"
  | "EXPIRED";

export const CHECKOUT_HOLD_TTL_MS = 25 * 60 * 1000;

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
  paymentReference: string;
  programId: ProgramId;
  programName: string;
  date: string;
  time: string;
  athleteName: string;
  age: number;
  guardianConsent: boolean;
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
  phone: string;
  email: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  interest: string;
  message: string;
  createdAt: string;
  resolved: boolean;
}

// Local-dev memory store (starts empty of sample client PII for strict privacy).
// When SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY exist, PostgREST REST API backs every call.
const memBookings: BookingRecord[] = [];
const memJumpLogs: JumpLogRecord[] = [];
const memVideos: VideoSubmissionRecord[] = [];
const memInquiries: InquiryRecord[] = [];

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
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
  const rand = randomBytes(2).toString("hex").toUpperCase();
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
  payment_reference: string;
  program_id: ProgramId;
  program_name: string;
  slot_date: string;
  slot_time: string;
  athlete_name: string;
  age: number;
  guardian_consent: boolean;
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
  created_at: string;
}

function mapSbBooking(r: SbBookingRow): BookingRecord {
  return {
    id: r.id,
    bookingNumber: r.booking_number,
    paymentReference: r.payment_reference || "",
    programId: r.program_id,
    programName: r.program_name,
    date: r.slot_date,
    time: r.slot_time,
    athleteName: r.athlete_name,
    age: Number(r.age),
    guardianConsent: Boolean(r.guardian_consent),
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

export async function createBookingRecord(
  input: ValidatedBookingInput,
  mode: "manual" | "paymongo" = "manual"
): Promise<{ ok: true; booking: BookingRecord } | { ok: false; status: number; error: string }> {
  const prog = findCatalogProgram(input.programId);
  if (!prog) {
    return { ok: false, status: 400, error: "Invalid program selected." };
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

  const fees = computeCatalogFees(input.programId, input.method);
  const bookingNumber = makeBookingNumber(input.date);
  const status: BookingRecordStatus =
    mode === "paymongo" && input.method !== "cash"
      ? "PENDING_PAYMENT"
      : input.method === "cash"
        ? "CASH_HOLD"
        : "PENDING_VERIFICATION";
  const expiresAtIso =
    status === "PENDING_PAYMENT" ? new Date(Date.now() + CHECKOUT_HOLD_TTL_MS).toISOString() : null;

  if (getSupabaseConfig()) {
    await syncCatalogProgramsToSupabase().catch(() => {});
    const payload: Record<string, unknown> = {
      booking_number: bookingNumber,
      payment_reference: input.paymentReference || (status === "PENDING_PAYMENT" ? "PAYMONGO_PENDING" : ""),
      program_id: prog.id,
      program_name: prog.name,
      slot_date: input.date,
      slot_time: prog.mode === "DIGITAL_PROGRAM" ? DIGITAL_SLOT_LABEL : input.time,
      athlete_name: input.fullName,
      age: input.age,
      guardian_consent: input.guardianConsent,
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

    const inserted = await sbFetch<SbBookingRow[]>("bookings", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(payload),
    });
    const row = inserted[0];
    if (!row) throw new Error("Failed to save booking in Supabase.");

    if (input.currentVerticalIn > 0) {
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

    return { ok: true, booking: mapSbBooking(row) };
  }

  const record: BookingRecord = {
    id: `bk-${Date.now()}-${randomBytes(2).toString("hex")}`,
    bookingNumber,
    paymentReference: input.paymentReference || (status === "PENDING_PAYMENT" ? "PAYMONGO_PENDING" : ""),
    programId: prog.id,
    programName: prog.name,
    date: input.date,
    time: prog.mode === "DIGITAL_PROGRAM" ? DIGITAL_SLOT_LABEL : input.time,
    athleteName: input.fullName,
    age: input.age,
    guardianConsent: input.guardianConsent,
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
  if (input.currentVerticalIn > 0) {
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
    });
  }

  return { ok: true, booking: record };
}

export async function createInquiryRecord(input: ValidatedInquiryInput): Promise<InquiryRecord> {
  if (getSupabaseConfig()) {
    const inserted = await sbFetch<
      {
        id: string;
        name: string;
        age: string;
        phone: string;
        email: string;
        source_channel: SourceChannelId;
        social_handle: string;
        interest: string;
        message: string;
        resolved: boolean;
        created_at: string;
      }[]
    >("inquiries", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        name: input.name,
        age: input.age,
        phone: input.phone,
        email: input.email,
        source_channel: input.sourceChannel,
        social_handle: input.socialHandle,
        interest: input.interest,
        message: input.message,
      }),
    });
    const row = inserted[0];
    if (!row) throw new Error("Failed to insert inquiry.");
    return {
      id: row.id,
      name: row.name,
      age: row.age,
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
    ...input,
    createdAt: formatManilaTimestamp(),
    resolved: false,
  };
  memInquiries.unshift(rec);
  return rec;
}

async function findVerifiedBooking(
  bookingNumber: string,
  contactVerify: string
): Promise<BookingRecord | null> {
  const code = bookingNumber.trim().toUpperCase();
  const verifier = contactVerify.trim().toLowerCase();
  if (!/^FAZ-\d{6}-[A-Z0-9]{4}$/.test(code) || verifier.length < 4) {
    return null;
  }

  let booking: BookingRecord | null = null;
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({
      select: "*",
      booking_number: `eq.${code}`,
      limit: "1",
    });
    const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`);
    if (rows[0]) booking = mapSbBooking(rows[0]);
  } else {
    booking = memBookings.find((b) => b.bookingNumber.toUpperCase() === code) ?? null;
  }

  if (!booking) return null;
  const emailMatch = booking.email.toLowerCase() === verifier;
  const phoneLast4 = normalizePhoneLast4(booking.phone);
  const phoneMatch = verifier.replace(/\D/g, "").slice(-4) === phoneLast4 && phoneLast4.length === 4;
  return emailMatch || phoneMatch ? booking : null;
}

export async function lookupAthletePortalData(bookingNumber: string, contactVerify: string) {
  const booking = await findVerifiedBooking(bookingNumber, contactVerify);
  if (!booking) return null;

  const portalEntitled = isBookingEntitled(booking);
  const portalNotice = portalEntitled
    ? undefined
    : booking.status === "CANCELLED" || booking.status === "EXPIRED"
      ? "This booking is inactive. Submit a new booking to unlock portal features."
      : booking.status === "PENDING_PAYMENT"
        ? "Awaiting online checkout completion. Complete PayMongo checkout to activate your portal."
        : booking.status === "CASH_HOLD"
          ? "Court slot held for cash payment at check-in. Full digital portal tools unlock once marked Paid or Checked In."
          : "Payment verification pending. Coach confirmation (or PayMongo settlement) unlocks 8-Week drills, jump logs, and video review.";

  if (!portalEntitled) {
    return {
      booking,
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
    });
    const vidQs = new URLSearchParams({
      select: "*",
      booking_number: `eq.${booking.bookingNumber}`,
      order: "created_at.desc",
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

export async function findEntitledBooking(
  bookingNumber: string,
  contactVerify: string
): Promise<{ ok: true; booking: BookingRecord } | { ok: false; status: number; error: string }> {
  const booking = await findVerifiedBooking(bookingNumber, contactVerify);
  if (!booking) {
    return { ok: false, status: 404, error: "Unauthorized ticket verification." };
  }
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
  contactVerify: string,
  patch: {
    toggleDrillId?: string;
    morningPainScore?: number;
    activePainTrackId?: PainTrackId;
  }
) {
  const bookingCheck = await findEntitledBooking(bookingNumber, contactVerify);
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

  const refreshed = await lookupAthletePortalData(bookingNumber, contactVerify);
  if (!refreshed) {
    return { ok: false as const, status: 404, error: "Unauthorized ticket verification." };
  }
  return { ok: true as const, data: refreshed };
}

export async function addVerifiedAthleteVideo(
  bookingNumber: string,
  contactVerify: string,
  clipTitle: string,
  videoUrlOrNote: string,
  coachId: CoachId
) {
  const bookingCheck = await findEntitledBooking(bookingNumber, contactVerify);
  if (!bookingCheck.ok) return bookingCheck;
  const booking = bookingCheck.booking;

  const feedback = "Queued for technique review. Check back after coach notes update.";
  if (getSupabaseConfig()) {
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

  const refreshed = await lookupAthletePortalData(bookingNumber, contactVerify);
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
  verifiedByContact?: string;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  let target: BookingRecord | null = null;
  if (entry.verifiedByContact !== undefined) {
    const check = await findEntitledBooking(entry.bookingNumber, entry.verifiedByContact);
    if (!check.ok) return check;
    target = check.booking;
  } else if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ select: "*", booking_number: `eq.${entry.bookingNumber}`, limit: "1" });
    const rows = await sbFetch<SbBookingRow[]>(`bookings?${qs.toString()}`);
    if (rows[0]) target = mapSbBooking(rows[0]);
  } else {
    target = memBookings.find((b) => b.bookingNumber === entry.bookingNumber) ?? null;
  }

  if (!target) {
    return { ok: false, status: 404, error: "Booking ticket not found." };
  }

  const reachCm = entry.standingReachCm ?? target.standingReachCm;
  const vert = Math.round(entry.verticalInches * 10) / 10;

  if (getSupabaseConfig()) {
    const existingQs = new URLSearchParams({
      select: "id",
      booking_number: `eq.${target.bookingNumber}`,
    });
    const existing = await sbFetch<{ id: string }[]>(`jump_logs?${existingQs.toString()}`);
    const nextWeek = `W${existing.length + 1}`;
    await sbFetch("jump_logs", {
      method: "POST",
      body: JSON.stringify({
        booking_number: target.bookingNumber,
        athlete_name: target.athleteName,
        week_label: nextWeek,
        recorded_date: formatManilaDateShort(),
        standing_reach_cm: reachCm,
        vertical_inches: vert,
        coach_id: entry.coachId,
        coach_note: entry.coachNote,
      }),
    });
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
    });
    target.currentVerticalIn = Math.max(target.currentVerticalIn, vert);
    target.standingReachCm = reachCm;
  }

  return { ok: true };
}

export async function getAdminSnapshot() {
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
    const [bRaw, lRaw, vRaw, iRaw] = await Promise.all([
      sbFetch<SbBookingRow[]>("bookings?select=*&order=created_at.desc"),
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
        }[]
      >("jump_logs?select=*&order=created_at.asc"),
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
      >("video_submissions?select=*&order=created_at.desc"),
      sbFetch<
        {
          id: string;
          name: string;
          age: string;
          phone: string;
          email: string;
          source_channel: SourceChannelId;
          social_handle: string;
          interest: string;
          message: string;
          resolved: boolean;
          created_at: string;
        }[]
      >("inquiries?select=*&order=created_at.desc"),
    ]);

    return {
      storageMode: "supabase" as const,
      catalogSync,
      bookings: bRaw.map(mapSbBooking),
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

  return {
    storageMode: "local_memory" as const,
    catalogSync: {
      mode: "local_memory" as const,
      status: "skipped_local_memory" as const,
      syncedCount: CATALOG_PROGRAMS.length,
      deactivatedIds: [],
      lastSyncedAt: null,
    },
    bookings: [...memBookings],
    jumpLogs: [...memJumpLogs],
    videoSubmissions: [...memVideos],
    inquiries: [...memInquiries],
  };
}

export async function adminUpdateBookingStatus(id: string, status: BookingRecordStatus) {
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${id}` });
    await sbFetch(`bookings?${qs.toString()}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    return true;
  }
  const found = memBookings.find((b) => b.id === id);
  if (!found) return false;
  found.status = status;
  return true;
}

export async function adminToggleInquiryResolved(id: string, resolved: boolean) {
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${id}` });
    await sbFetch(`inquiries?${qs.toString()}`, {
      method: "PATCH",
      body: JSON.stringify({ resolved }),
    });
    return true;
  }
  const found = memInquiries.find((i) => i.id === id);
  if (!found) return false;
  found.resolved = resolved;
  return true;
}

export async function adminReviewVideo(id: string, coachFeedback: string) {
  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${id}` });
    await sbFetch(`video_submissions?${qs.toString()}`, {
      method: "PATCH",
      body: JSON.stringify({ coach_feedback: coachFeedback, status: "REVIEWED" }),
    });
    return true;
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

  const expectedCentavos = Math.round(found.totalAmountPhp * 100);
  if (input.paidAmountCentavos !== null && input.paidAmountCentavos < expectedCentavos) {
    return { ok: false, status: 400, error: "Paid amount is lower than the booking total." };
  }

  if (isBookingEntitled(found) || (input.eventId && found.webhookEventId === input.eventId)) {
    return { ok: true, booking: found, alreadyPaid: true };
  }

  const paidAtIso = new Date().toISOString();
  const nextRef = input.paymentId || found.paymentReference || input.checkoutSessionId || "PAYMONGO_PAID";

  if (getSupabaseConfig()) {
    const qs = new URLSearchParams({ id: `eq.${found.id}` });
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
    return {
      ok: true,
      booking: rows[0]
        ? mapSbBooking(rows[0])
        : {
            ...found,
            status: "PAID_CONFIRMED",
            paymentReference: nextRef,
            paymongoCheckoutId: input.checkoutSessionId ?? found.paymongoCheckoutId ?? null,
            paymongoPaymentId: input.paymentId ?? found.paymongoPaymentId ?? null,
            webhookEventId: input.eventId ?? found.webhookEventId ?? null,
            paidAt: paidAtIso,
          },
      alreadyPaid: false,
    };
  }

  found.status = "PAID_CONFIRMED";
  found.paymentReference = nextRef;
  if (input.checkoutSessionId) found.paymongoCheckoutId = input.checkoutSessionId;
  if (input.paymentId) found.paymongoPaymentId = input.paymentId;
  if (input.eventId) found.webhookEventId = input.eventId;
  found.paidAt = paidAtIso;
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
