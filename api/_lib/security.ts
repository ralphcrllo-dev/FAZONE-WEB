import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  DIGITAL_SLOT_LABEL,
  findCatalogProgram,
  TIME_SLOTS,
  VALID_COACH_IDS,
  VALID_PAIN_TRACKS,
  VALID_PAY_METHODS,
  VALID_PROGRAM_IDS,
  VALID_SOURCE_CHANNELS,
  type CoachId,
  type PainTrackId,
  type PayMethodId,
  type ProgramId,
  type SourceChannelId,
} from "../../shared/catalog.js";
import { buildCookieHeader, getClientIp, parseCookies, type ApiRequest } from "./http.js";

export const ADMIN_COOKIE_NAME = "fa_zone_admin_session";
const ADMIN_SESSION_TTL_SEC = 8 * 60 * 60;

// Sliding-window IP rate limiter (per cold-start/process; keeps bot bursts blocked)
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(bucket: string, ip: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  const recent = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateBuckets.set(key, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 4000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) rateBuckets.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  // Strip control bytes and bidirectional overrides while keeping printable UTF-8
  return value
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function parseStrictInt(value: unknown, min: number, max: number): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= min && value <= max ? value : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

export function parseStrictNumber(value: unknown, min: number, max: number): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value.trim()) : Number.NaN;
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 10) / 10;
}

export function pickEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (typeof value !== "string") return null;
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

export function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const parts = iso.split("-").map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function getManilaNowParts(): { dateIso: string; minutesOfDay: number; dayOfWeek: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const read = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const y = Number(read("year"));
  const m = Number(read("month"));
  const d = Number(read("day"));
  const hr = Number(read("hour"));
  const min = Number(read("minute"));
  const dateIso = `${read("year")}-${read("month")}-${read("day")}`;
  const dayOfWeek = new Date(y, m - 1, d).getDay();
  return { dateIso, minutesOfDay: hr * 60 + min, dayOfWeek };
}

export function parseSlotMinutes(slot: string): number | null {
  const match = /^(\d{1,2}):(\d{2})\s(AM|PM)$/.exec(slot.trim());
  if (!match) return null;
  const hRaw = Number(match[1]);
  const mRaw = Number(match[2]);
  const period = match[3];
  if (!Number.isFinite(hRaw) || !Number.isFinite(mRaw)) return null;
  let hr24 = hRaw % 12;
  if (period === "PM") hr24 += 12;
  return hr24 * 60 + mRaw;
}

export function isClosedDateIso(iso: string): boolean {
  if (!isValidIsoDate(iso)) return true;
  const parts = iso.split("-").map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d) return true;
  return new Date(y, m - 1, d).getDay() === 0; // Sunday closed
}

export function isPastDateOrSlotManila(iso: string, slot: string): boolean {
  const manila = getManilaNowParts();
  if (iso < manila.dateIso) return true;
  if (iso > manila.dateIso) return false;
  if (slot === DIGITAL_SLOT_LABEL) return false;
  const slotMins = parseSlotMinutes(slot);
  if (slotMins === null) return true;
  return slotMins <= manila.minutesOfDay + 15;
}

function sha256Equal(a: string, b: string): boolean {
  const da = createHash("sha256").update(a, "utf8").digest();
  const db = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(da, db);
}

const DEV_FALLBACK_SECRET = createHash("sha256")
  .update(`fa-zone-dev-secret-${process.cwd()}`)
  .digest("hex");

function isProductionRuntime(): boolean {
  return process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
}

export function getSigningSecret(): string | null {
  const envSecret = process.env.SESSION_SIGNING_SECRET?.trim();
  if (envSecret && envSecret.length >= 24) return envSecret;
  if (isProductionRuntime()) return null;
  return DEV_FALLBACK_SECRET;
}

const TICKET_TOKEN_TTL_SEC = 24 * 60 * 60;

export function createTicketViewToken(bookingNumber: string): string | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  const code = bookingNumber.trim().toUpperCase();
  const exp = Math.floor(Date.now() / 1000) + TICKET_TOKEN_TTL_SEC;
  const payload = `ticket.${code}.${exp}`;
  const sig = createHmac("sha256", secret).update(payload).digest("hex");
  return `${exp}.${sig}`;
}

export function verifyTicketViewToken(bookingNumber: string, token: string): boolean {
  const secret = getSigningSecret();
  if (!secret || !token) return false;
  const code = bookingNumber.trim().toUpperCase();
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac("sha256", secret).update(`ticket.${code}.${expStr}`).digest("hex");
  return sha256Equal(sig, expected);
}

export function isTurnstileRequired(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim() && process.env.VITE_TURNSTILE_SITE_KEY?.trim());
}

export function verifyCoachPassword(candidate: string): { ok: true } | { ok: false; status: number; error: string } {
  const configured = process.env.COACH_ADMIN_PASSWORD?.trim();
  if (!configured) {
    if (isProductionRuntime()) {
      return {
        ok: false,
        status: 503,
        error: "COACH_ADMIN_PASSWORD is not set in Vercel environment variables.",
      };
    }
    if (sha256Equal(candidate, "fazone-dev-admin")) {
      return { ok: true };
    }
    return { ok: false, status: 401, error: "Invalid coach admin password." };
  }
  if (!sha256Equal(candidate, configured)) {
    return { ok: false, status: 401, error: "Invalid coach admin password." };
  }
  return { ok: true };
}

export function createAdminSessionCookie(): string | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  const exp = Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL_SEC;
  const payload = `admin.${exp}`;
  const sig = createHmac("sha256", secret).update(payload).digest("hex");
  const token = `${payload}.${sig}`;
  return buildCookieHeader(ADMIN_COOKIE_NAME, token, ADMIN_SESSION_TTL_SEC, isProductionRuntime());
}

export function clearAdminSessionCookie(): string {
  return buildCookieHeader(ADMIN_COOKIE_NAME, "", 0, isProductionRuntime());
}

export function verifyAdminSession(req: ApiRequest): boolean {
  const secret = getSigningSecret();
  if (!secret) return false;
  const cookies = parseCookies(req);
  const raw = cookies[ADMIN_COOKIE_NAME];
  if (!raw) return false;
  const parts = raw.split(".");
  if (parts.length !== 3) return false;
  const role = parts[0];
  const expStr = parts[1];
  const sig = parts[2];
  if (role !== "admin" || !expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expectedSig = createHmac("sha256", secret).update(`${role}.${expStr}`).digest("hex");
  return sha256Equal(sig, expectedSig);
}

export async function verifyBotGuard(
  body: Record<string, unknown>,
  req: ApiRequest
): Promise<{ ok: true } | { ok: false; error: string }> {
  // 1. Honeypot trap field (bots auto-fill hidden fields)
  if (typeof body._hp === "string" && body._hp.trim().length > 0) {
    return { ok: false, error: "Automated submission rejected." };
  }

  // 2. Minimum form fill duration (rejects instant automated POST bursts)
  if (typeof body._startedAt === "number" && Number.isFinite(body._startedAt)) {
    const elapsedMs = Date.now() - body._startedAt;
    if (elapsedMs >= 0 && elapsedMs < 900) {
      return { ok: false, error: "Submission happened too quickly. Retry once." };
    }
  }

  // 3. Optional Cloudflare Turnstile server verification when configured in Vercel env
  if (isTurnstileRequired()) {
    const token = typeof body.turnstileToken === "string" ? body.turnstileToken.trim() : "";
    if (!token) {
      return { ok: false, error: "Complete the anti-bot verification challenge first." };
    }
    try {
      const form = new URLSearchParams();
      form.set("secret", process.env.TURNSTILE_SECRET_KEY!.trim());
      form.set("response", token);
      form.set("remoteip", getClientIp(req));
      const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      const json = (await resp.json()) as { success?: boolean };
      if (!resp.ok || !json.success) {
        return { ok: false, error: "Bot verification failed. Reload and try again." };
      }
    } catch {
      return { ok: false, error: "Could not verify anti-bot check. Retry shortly." };
    }
  }

  return { ok: true };
}

export interface ValidatedBookingInput {
  programId: ProgramId;
  date: string;
  time: string;
  coachId: CoachId;
  method: PayMethodId;
  paymentReference: string;
  fullName: string;
  age: number;
  guardianConsent: boolean;
  sport: string;
  phone: string;
  email: string;
  heightCm: number;
  weightKg: number;
  standingReachCm: number;
  currentVerticalIn: number;
  rimStatus: string;
  takeoffStyle: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  injuryNotes: string;
}

export function validateBookingBody(
  body: Record<string, unknown>,
  options?: { skipPaymentReference?: boolean }
):
  | { ok: true; value: ValidatedBookingInput }
  | { ok: false; error: string } {
  const programId = pickEnum(body.programId, VALID_PROGRAM_IDS);
  const program = findCatalogProgram(programId);
  if (!programId || !program) {
    return { ok: false, error: "Select a valid FA Zone training program." };
  }

  const coachId = pickEnum(body.coachId, VALID_COACH_IDS) ?? program.defaultCoachId;
  const method = pickEnum(body.method, VALID_PAY_METHODS);
  if (!method) {
    return { ok: false, error: "Select a valid payment method." };
  }

  if (program.mode === "DIGITAL_PROGRAM" && method === "cash") {
    return { ok: false, error: "Online digital programs require QR Ph, GCash, Maya, or bank transfer." };
  }

  const paymentReference = cleanText(body.paymentReference, 80);
  if (!options?.skipPaymentReference && method !== "cash" && paymentReference.length < 4) {
    return {
      ok: false,
      error: "Enter your GCash, Maya, or QR Ph payment reference number before confirming.",
    };
  }

  const manila = getManilaNowParts();
  let date = cleanText(body.date, 12);
  let time = cleanText(body.time, 40);

  if (program.mode === "DIGITAL_PROGRAM") {
    date = manila.dateIso;
    time = DIGITAL_SLOT_LABEL;
  } else {
    if (!isValidIsoDate(date) || isClosedDateIso(date)) {
      return { ok: false, error: "Choose an open Monday to Saturday facility date." };
    }
    if (!(TIME_SLOTS as readonly string[]).includes(time)) {
      return { ok: false, error: "Select a valid facility session time slot." };
    }
    if (isPastDateOrSlotManila(date, time)) {
      return { ok: false, error: "That session slot has already passed or starts within 15 minutes." };
    }
  }

  const fullName = cleanText(body.fullName, 80);
  if (fullName.length < 2) {
    return { ok: false, error: "Enter the athlete's full name." };
  }

  const age = parseStrictInt(body.age, 5, 85);
  if (age === null) {
    return { ok: false, error: "Enter a valid age between 5 and 85." };
  }

  const guardianConsent = Boolean(body.guardianConsent);
  if (age < 18 && !guardianConsent) {
    return { ok: false, error: "Athletes under 18 require parent or guardian consent confirmation." };
  }

  const isCourtRental = program.mode === "COURT_RENTAL";

  let sport = cleanText(body.sport, 80);
  if (isCourtRental) {
    sport = sport || program.name;
  } else if (sport.length < 3) {
    return { ok: false, error: "Select a primary sport and position." };
  }

  const rawPhone = cleanText(body.phone, 24);
  const digits = rawPhone.replace(/[\s-]/g, "");
  if (!/^(\+?63|0)?9\d{9}$/.test(digits)) {
    return { ok: false, error: "Enter a valid Philippine mobile number (for example 0917 482 1190)." };
  }

  const email = cleanText(body.email, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: "Enter a valid email address for your booking ticket." };
  }

  let heightCm = 0;
  let weightKg = 0;
  let standingReachCm = 0;
  let currentVerticalIn = 0;
  let rimStatus = "Court Rental";
  let takeoffStyle = "Facility Reservation";

  if (!isCourtRental) {
    const parsedHeight = parseStrictNumber(body.heightCm, 120, 230);
    if (parsedHeight === null) {
      return { ok: false, error: "Enter height in cm between 120 and 230." };
    }
    const parsedWeight = parseStrictNumber(body.weightKg, 35, 180);
    if (parsedWeight === null) {
      return { ok: false, error: "Enter weight in kg between 35 and 180." };
    }
    heightCm = parsedHeight;
    weightKg = parsedWeight;
    const standingReachParsed = parseStrictNumber(body.standingReachCm, 130, 310);
    standingReachCm = standingReachParsed ?? Math.round(heightCm * 1.31);
    currentVerticalIn = parseStrictNumber(body.currentVerticalIn, 6, 55) ?? 0;
    rimStatus = cleanText(body.rimStatus, 80) || "Below backboard / net";
    takeoffStyle = cleanText(body.takeoffStyle, 50) || "Two-Foot Jumper";
  }

  const sourceChannel = pickEnum(body.sourceChannel, VALID_SOURCE_CHANNELS) ?? "web";
  const socialHandle = cleanText(body.socialHandle, 60);
  const injuryNotes = cleanText(body.injuryNotes, 300);

  return {
    ok: true,
    value: {
      programId,
      date,
      time,
      coachId,
      method,
      paymentReference: method === "cash" ? "CASH_HOLD_FRONT_DESK" : paymentReference,
      fullName,
      age,
      guardianConsent,
      sport,
      phone: rawPhone,
      email,
      heightCm,
      weightKg,
      standingReachCm,
      currentVerticalIn,
      rimStatus,
      takeoffStyle,
      sourceChannel,
      socialHandle,
      injuryNotes,
    },
  };
}

export interface ValidatedInquiryInput {
  name: string;
  age: string;
  phone: string;
  email: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  interest: string;
  message: string;
}

export function validateInquiryBody(body: Record<string, unknown>):
  | { ok: true; value: ValidatedInquiryInput }
  | { ok: false; error: string } {
  const name = cleanText(body.name, 80);
  if (name.length < 2) return { ok: false, error: "Enter your full name." };

  const age = parseStrictInt(body.age, 5, 85);
  if (age === null) return { ok: false, error: "Enter a valid age between 5 and 85." };

  const phone = cleanText(body.phone, 24);
  if (phone) {
    const digits = phone.replace(/[\s-]/g, "");
    if (!/^(\+?63|0)?9\d{9}$/.test(digits)) {
      return { ok: false, error: "Enter a valid Philippine mobile number or leave it blank." };
    }
  }

  const email = cleanText(body.email, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }

  const sourceChannel = pickEnum(body.sourceChannel, VALID_SOURCE_CHANNELS) ?? "web";
  const socialHandle = cleanText(body.socialHandle, 60);
  const interest = cleanText(body.interest, 100) || "Vertical Jump & Reach Assessment";
  const message = cleanText(body.message, 1000);
  if (message.length < 6) {
    return { ok: false, error: "Write a short question or training note before sending." };
  }

  return {
    ok: true,
    value: {
      name,
      age: String(age),
      phone,
      email,
      sourceChannel,
      socialHandle,
      interest,
      message,
    },
  };
}

export function normalizePhoneLast4(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.slice(-4);
}

export function pickCoachId(val: unknown): CoachId | null {
  return pickEnum(val, VALID_COACH_IDS);
}

export function pickPainTrackId(val: unknown): PainTrackId | null {
  return pickEnum(val, VALID_PAIN_TRACKS);
}
