import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import {
  CASH_HOLD_ENABLED,
  DIGITAL_SLOT_LABEL,
  findCatalogProgram,
  MAX_ATHLETE_AGE,
  MIN_ATHLETE_AGE,
  ONLINE_MANUAL_PAY_METHODS,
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
export const PORTAL_COOKIE_NAME = "fa_zone_portal_session";
export const ACCOUNT_COOKIE_NAME = "fa_zone_account_session";
const ADMIN_SESSION_TTL_SEC = 8 * 60 * 60;
const PORTAL_SESSION_TTL_SEC = 8 * 60 * 60;
const ACCOUNT_SESSION_TTL_SEC = 30 * 24 * 60 * 60;
const MAX_BOOKING_HORIZON_DAYS = 90;

interface RateBucketEntry {
  ts: number[];
  expiresAt: number;
}

// Sliding-window IP rate limiter with per-entry expiry tracking (fixes cross-bucket eviction)
const rateBuckets = new Map<string, RateBucketEntry>();

export function checkRateLimit(
  bucket: string,
  ip: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  const existing = rateBuckets.get(key);
  const recent = (existing?.ts ?? []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateBuckets.set(key, { ts: recent, expiresAt: Math.max(existing?.expiresAt ?? 0, now + windowMs) });
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  rateBuckets.set(key, { ts: recent, expiresAt: Math.max(existing?.expiresAt ?? 0, now + windowMs) });
  if (rateBuckets.size > 4000) {
    for (const [k, entry] of rateBuckets.entries()) {
      if (entry.expiresAt <= now) rateBuckets.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function isValidStrictEmail(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 5 || trimmed.length > 120) return false;
  if (trimmed.includes("..")) return false;
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0 || trimmed.indexOf("@", atIdx + 1) >= 0) return false;
  const domain = trimmed.slice(atIdx + 1);
  const tld = domain.split(".").pop() ?? "";
  if (!/^[a-z]{2,24}$/i.test(tld)) return false;
  return /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
    trimmed
  );
}

export function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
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
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 10) / 10;
}

export function pickEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (typeof value !== "string") return null;
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

export function normalizePhMobileDigits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith("9") && digits.length === 10) return `0${digits}`;
  return digits;
}

export function isValidPhMobile(rawPhone: string): boolean {
  const clean = rawPhone.replace(/[\s-]/g, "");
  return /^(\+?63|0)?9\d{9}$/.test(clean);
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

export function isBeyondMaxHorizonManila(iso: string): boolean {
  const manila = getManilaNowParts();
  const todayMs = Date.parse(`${manila.dateIso}T00:00:00Z`);
  const targetMs = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(todayMs) || !Number.isFinite(targetMs)) return true;
  const diffDays = Math.round((targetMs - todayMs) / (24 * 60 * 60 * 1000));
  return diffDays > MAX_BOOKING_HORIZON_DAYS;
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
  return new Date(y, m - 1, d).getDay() === 0;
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

// Random per-process fallback secret for unconfigured local dev only
const DEV_EPHEMERAL_SECRET = randomBytes(32).toString("hex");

function isProductionRuntime(): boolean {
  return process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
}

export function getSigningSecret(): string | null {
  const envSecret = process.env.SESSION_SIGNING_SECRET?.trim();
  if (envSecret && envSecret.length >= 24) return envSecret;
  if (isProductionRuntime()) return null;
  return DEV_EPHEMERAL_SECRET;
}

function deriveScopedKey(scope: "admin" | "portal" | "account" | "ticket" | "otp"): Buffer | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  return createHmac("sha256", secret).update(`fa-zone-scope:${scope}`).digest();
}

export function hashPasswordScrypt(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const hexKey = parts[2];
  if (!salt || !hexKey || !/^[0-9a-f]+$/i.test(hexKey)) return false;
  try {
    const expected = Buffer.from(hexKey, "hex");
    const actual = scryptSync(password, salt, expected.length);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function hashAccountResetOtp(email: string, otpCode: string): string | null {
  const key = deriveScopedKey("otp");
  if (!key) return null;
  const cleanEmail = email.trim().toLowerCase();
  return createHmac("sha256", key).update(`reset:${cleanEmail}:${otpCode.trim()}`).digest("hex");
}

export function verifyAccountResetOtpHash(
  email: string,
  otpCode: string,
  expectedHash: string | null | undefined
): boolean {
  if (!expectedHash) return false;
  const actual = hashAccountResetOtp(email, otpCode);
  if (!actual) return false;
  return sha256Equal(actual, expectedHash);
}

function getPasswordEpoch(): string {
  const configured = process.env.COACH_ADMIN_PASSWORD?.trim() || "dev";
  return createHash("sha256").update(`pwd-epoch:${configured}`).digest("hex").slice(0, 8);
}

const TICKET_TOKEN_TTL_SEC = 24 * 60 * 60;

export function createTicketViewToken(bookingNumber: string): string | null {
  const key = deriveScopedKey("ticket");
  if (!key) return null;
  const code = bookingNumber.trim().toUpperCase();
  const exp = Math.floor(Date.now() / 1000) + TICKET_TOKEN_TTL_SEC;
  const payload = `ticket.${code}.${exp}`;
  const sig = createHmac("sha256", key).update(payload).digest("hex");
  return `${exp}.${sig}`;
}

export function verifyTicketViewToken(bookingNumber: string, token: string): boolean {
  const key = deriveScopedKey("ticket");
  if (!key || !token) return false;
  const code = bookingNumber.trim().toUpperCase();
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac("sha256", key).update(`ticket.${code}.${expStr}`).digest("hex");
  return sha256Equal(sig, expected);
}

export function generateSixDigitOtp(): string {
  return String(randomInt(100000, 1000000));
}

export function hashPortalOtp(bookingNumber: string, otpCode: string): string | null {
  const key = deriveScopedKey("otp");
  if (!key) return null;
  const code = bookingNumber.trim().toUpperCase();
  return createHmac("sha256", key).update(`otp:${code}:${otpCode.trim()}`).digest("hex");
}

export function verifyPortalOtpHash(bookingNumber: string, otpCode: string, expectedHash: string | null | undefined): boolean {
  if (!expectedHash) return false;
  const actual = hashPortalOtp(bookingNumber, otpCode);
  if (!actual) return false;
  return sha256Equal(actual, expectedHash);
}

function shouldUseSecureCookie(req?: ApiRequest): boolean {
  if (process.env.VERCEL === "1") return true;
  if (req) {
    const proto = req.headers["x-forwarded-proto"];
    if (typeof proto === "string" && proto.toLowerCase().includes("https")) return true;
    const host = typeof req.headers.host === "string" ? req.headers.host : "";
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return false;
  }
  return isProductionRuntime();
}

function getCookieName(base: string, req?: ApiRequest): string {
  return shouldUseSecureCookie(req) ? `__Host-${base}` : base;
}

export function createPortalSessionCookie(bookingNumber: string, req?: ApiRequest): string | null {
  const key = deriveScopedKey("portal");
  if (!key) return null;
  const code = bookingNumber.trim().toUpperCase();
  const exp = Math.floor(Date.now() / 1000) + PORTAL_SESSION_TTL_SEC;
  const payload = `portal.${code}.${exp}`;
  const sig = createHmac("sha256", key).update(payload).digest("hex");
  const secure = shouldUseSecureCookie(req);
  return buildCookieHeader(getCookieName(PORTAL_COOKIE_NAME, req), `${payload}.${sig}`, PORTAL_SESSION_TTL_SEC, secure);
}

export function clearPortalSessionCookie(req?: ApiRequest): string {
  const secure = shouldUseSecureCookie(req);
  return buildCookieHeader(getCookieName(PORTAL_COOKIE_NAME, req), "", 0, secure);
}

export function verifyPortalSessionCookie(req: ApiRequest): string | null {
  const key = deriveScopedKey("portal");
  if (!key) return null;
  const cookies = parseCookies(req);
  const raw = cookies[getCookieName(PORTAL_COOKIE_NAME, req)] || cookies[`__Host-${PORTAL_COOKIE_NAME}`] || cookies[PORTAL_COOKIE_NAME];
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [role, code, expStr, sig] = parts;
  if (role !== "portal" || !code || !expStr || !sig) return null;
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const expectedSig = createHmac("sha256", key).update(`${role}.${code}.${expStr}`).digest("hex");
  return sha256Equal(sig, expectedSig) ? code.toUpperCase() : null;
}

export function computeAccountPasswordEpoch(passwordHash: string): string {
  return createHash("sha256").update(`acc-pw-epoch:${passwordHash}`).digest("hex").slice(0, 12);
}

export function isPasswordEpochValid(expectedHash: string, tokenEpoch: string): boolean {
  if (!/^[0-9a-f]{12}$/i.test(tokenEpoch)) return false;
  return sha256Equal(computeAccountPasswordEpoch(expectedHash), tokenEpoch.toLowerCase());
}

export function createAccountSessionCookieFromEpoch(
  accountId: string,
  pwEpoch: string,
  req?: ApiRequest
): string | null {
  const key = deriveScopedKey("account");
  const cleanId = accountId.trim();
  const cleanEpoch = pwEpoch.trim().toLowerCase();
  if (!key || !/^[a-zA-Z0-9_-]{6,64}$/.test(cleanId) || !/^[0-9a-f]{12}$/.test(cleanEpoch)) {
    return null;
  }
  const exp = Math.floor(Date.now() / 1000) + ACCOUNT_SESSION_TTL_SEC;
  const payload = `account.${cleanId}.${cleanEpoch}.${exp}`;
  const sig = createHmac("sha256", key).update(payload).digest("hex");
  const secure = shouldUseSecureCookie(req);
  return buildCookieHeader(getCookieName(ACCOUNT_COOKIE_NAME, req), `${payload}.${sig}`, ACCOUNT_SESSION_TTL_SEC, secure);
}

export function createAccountSessionCookie(
  accountId: string,
  passwordHash: string,
  req?: ApiRequest
): string | null {
  return createAccountSessionCookieFromEpoch(accountId, computeAccountPasswordEpoch(passwordHash), req);
}

export function clearAccountSessionCookie(req?: ApiRequest): string {
  const secure = shouldUseSecureCookie(req);
  return buildCookieHeader(getCookieName(ACCOUNT_COOKIE_NAME, req), "", 0, secure);
}

export function verifyAccountSessionClaims(
  req: ApiRequest
): { accountId: string; pwEpoch: string } | null {
  const key = deriveScopedKey("account");
  if (!key) return null;
  const cookies = parseCookies(req);
  const raw = cookies[getCookieName(ACCOUNT_COOKIE_NAME, req)] || cookies[`__Host-${ACCOUNT_COOKIE_NAME}`] || cookies[ACCOUNT_COOKIE_NAME];
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 5) return null;
  const [role, accountId, pwEpoch, expStr, sig] = parts;
  if (role !== "account" || !accountId || !pwEpoch || !expStr || !sig) return null;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(accountId) || !/^[0-9a-f]{12}$/i.test(pwEpoch)) return null;
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const expectedSig = createHmac("sha256", key)
    .update(`${role}.${accountId}.${pwEpoch}.${expStr}`)
    .digest("hex");
  return sha256Equal(sig, expectedSig) ? { accountId, pwEpoch: pwEpoch.toLowerCase() } : null;
}

export function verifyAccountSessionCookie(req: ApiRequest): string | null {
  return verifyAccountSessionClaims(req)?.accountId ?? null;
}

export function isTurnstileRequired(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim() && process.env.VITE_TURNSTILE_SITE_KEY?.trim());
}

export function verifyCoachPassword(candidate: string): { ok: true } | { ok: false; status: number; error: string } {
  const configured = process.env.COACH_ADMIN_PASSWORD?.trim();
  if (!configured) {
    if (isProductionRuntime() || Boolean(process.env.SUPABASE_URL?.trim())) {
      return {
        ok: false,
        status: 503,
        error: "COACH_ADMIN_PASSWORD must be configured before Coach Admin access is enabled.",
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

export function createAdminSessionCookie(req?: ApiRequest): string | null {
  const key = deriveScopedKey("admin");
  if (!key) return null;
  const exp = Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL_SEC;
  const epoch = getPasswordEpoch();
  const payload = `admin.${epoch}.${exp}`;
  const sig = createHmac("sha256", key).update(payload).digest("hex");
  const secure = shouldUseSecureCookie(req);
  return buildCookieHeader(getCookieName(ADMIN_COOKIE_NAME, req), `${payload}.${sig}`, ADMIN_SESSION_TTL_SEC, secure);
}

export function clearAdminSessionCookie(req?: ApiRequest): string {
  const secure = shouldUseSecureCookie(req);
  return buildCookieHeader(getCookieName(ADMIN_COOKIE_NAME, req), "", 0, secure);
}

export function verifyAdminSession(req: ApiRequest): boolean {
  const key = deriveScopedKey("admin");
  if (!key) return false;
  const cookies = parseCookies(req);
  const raw = cookies[getCookieName(ADMIN_COOKIE_NAME, req)] || cookies[`__Host-${ADMIN_COOKIE_NAME}`] || cookies[ADMIN_COOKIE_NAME];
  if (!raw) return false;
  const parts = raw.split(".");
  if (parts.length !== 4) return false;
  const [role, epoch, expStr, sig] = parts;
  if (role !== "admin" || !epoch || !expStr || !sig) return false;
  if (!sha256Equal(epoch, getPasswordEpoch())) return false;
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expectedSig = createHmac("sha256", key).update(`${role}.${epoch}.${expStr}`).digest("hex");
  return sha256Equal(sig, expectedSig);
}

export async function verifyBotGuard(
  body: Record<string, unknown>,
  req: ApiRequest
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (typeof body._hp === "string" && body._hp.trim().length > 0) {
    return { ok: false, error: "Automated submission rejected." };
  }

  if (typeof body._startedAt !== "number" || !Number.isFinite(body._startedAt)) {
    return { ok: false, error: "Missing submission timing verification. Reload the page and retry." };
  }

  const elapsedMs = Date.now() - body._startedAt;
  if (elapsedMs < 900) {
    return { ok: false, error: "Submission happened too quickly. Retry once." };
  }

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
      return { ok: false, error: "Could not verify anti-bot check. Retry in a moment." };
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
  guardianName: string;
  guardianPhone: string;
  privacyConsent: boolean;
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
  options?: { skipPaymentReference?: boolean; allowCard?: boolean }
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

  if (!CASH_HOLD_ENABLED && method === "cash") {
    return {
      ok: false,
      error: "Cash hold is disabled. Complete online payment via QR Ph, GCash, Maya, or InstaPay bank transfer.",
    };
  }

  if (!options?.allowCard && method === "card") {
    return {
      ok: false,
      error: "Credit or debit card checkout is inactive. Choose QR Ph, GCash, Maya, or InstaPay bank transfer.",
    };
  }

  if (!options?.allowCard && !(ONLINE_MANUAL_PAY_METHODS as readonly string[]).includes(method)) {
    return { ok: false, error: "Select QR Ph, GCash, Maya, or InstaPay bank transfer." };
  }

  const paymentReference = cleanText(body.paymentReference, 80);
  if (!options?.skipPaymentReference && paymentReference.length < 6) {
    return {
      ok: false,
      error: "Enter your GCash, Maya, QR Ph, or bank transfer reference number (at least 6 characters).",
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
    if (isBeyondMaxHorizonManila(date)) {
      return { ok: false, error: `Bookings can be scheduled up to ${MAX_BOOKING_HORIZON_DAYS} days in advance.` };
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
    return { ok: false, error: "Enter the participant's full name." };
  }

  const age = parseStrictInt(body.age, MIN_ATHLETE_AGE, MAX_ATHLETE_AGE);
  if (age === null) {
    return { ok: false, error: `Enter a valid age between ${MIN_ATHLETE_AGE} and ${MAX_ATHLETE_AGE}.` };
  }

  const guardianConsent = body.guardianConsent === true;
  const guardianName = age < 18 ? cleanText(body.guardianName, 80) : "";
  const guardianPhone = age < 18 ? cleanText(body.guardianPhone, 24) : "";

  if (age < 18) {
    if (!guardianConsent) {
      return { ok: false, error: "Participants under 18 require parent or legal guardian consent." };
    }
    if (guardianName.length < 2) {
      return { ok: false, error: "Enter Parent or Legal Guardian full name for athletes under 18." };
    }
    if (!isValidPhMobile(guardianPhone)) {
      return { ok: false, error: "Enter a valid Philippine mobile number for Parent or Legal Guardian." };
    }
  }

  const privacyConsent = body.privacyConsent === true;
  if (!privacyConsent) {
    return {
      ok: false,
      error: "Confirm RA 10173 privacy consent and physical waiver agreement before continuing.",
    };
  }

  const isCourtRental = program.mode === "COURT_RENTAL";
  const isDigitalProgram = program.mode === "DIGITAL_PROGRAM";

  let sport = cleanText(body.sport, 80);
  if (isCourtRental || isDigitalProgram) {
    sport = sport || (isCourtRental ? program.name : "Jump Performance Athlete");
  } else if (sport.length < 3) {
    return { ok: false, error: "Select a primary sport and position." };
  }

  const rawPhone = cleanText(body.phone, 24);
  if (!isValidPhMobile(rawPhone)) {
    return { ok: false, error: "Enter a valid Philippine mobile number (for example 0917 482 1190)." };
  }

  const email = cleanText(body.email, 120).toLowerCase();
  if (!isValidStrictEmail(email)) {
    return { ok: false, error: "Enter a valid email address for your booking ticket." };
  }

  let heightCm = 0;
  let weightKg = 0;
  let standingReachCm = 0;
  let currentVerticalIn = 0;
  let rimStatus = "Court Rental";
  let takeoffStyle = "Facility Reservation";

  if (!isCourtRental) {
    const parsedHeight = parseStrictNumber(body.heightCm, 100, 240);
    if (parsedHeight === null) {
      return { ok: false, error: "Enter height in cm between 100 and 240." };
    }
    const parsedWeight = parseStrictNumber(body.weightKg, 15, 200);
    if (parsedWeight === null) {
      return { ok: false, error: "Enter weight in kg between 15 and 200." };
    }
    heightCm = parsedHeight;
    weightKg = parsedWeight;
    const rawReach = body.standingReachCm;
    const hasStandingReach =
      rawReach !== undefined &&
      rawReach !== null &&
      String(rawReach).trim() !== "" &&
      rawReach !== 0 &&
      rawReach !== "0";
    if (hasStandingReach) {
      const parsedReach = parseStrictNumber(rawReach, 120, 320);
      if (parsedReach === null) {
        return { ok: false, error: "Enter standing reach in cm between 120 and 320, or leave blank." };
      }
      standingReachCm = parsedReach;
    } else {
      standingReachCm = Math.max(120, Math.min(320, Math.round(heightCm * 1.31)));
    }
    const rawVert = body.currentVerticalIn;
    const hasCurrentVert =
      rawVert !== undefined &&
      rawVert !== null &&
      String(rawVert).trim() !== "" &&
      rawVert !== 0 &&
      rawVert !== "0";
    if (hasCurrentVert) {
      const parsedVert = parseStrictNumber(rawVert, 6, 55);
      if (parsedVert === null) {
        return { ok: false, error: "Enter current vertical jump in inches between 6 and 55, or leave blank." };
      }
      currentVerticalIn = parsedVert;
    } else {
      currentVerticalIn = 0;
    }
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
      paymentReference,
      fullName,
      age,
      guardianConsent,
      guardianName,
      guardianPhone,
      privacyConsent,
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
  guardianConsent: boolean;
  guardianName: string;
  guardianPhone: string;
  privacyConsent: boolean;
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

  const age = parseStrictInt(body.age, MIN_ATHLETE_AGE, MAX_ATHLETE_AGE);
  if (age === null) return { ok: false, error: `Enter a valid age between ${MIN_ATHLETE_AGE} and ${MAX_ATHLETE_AGE}.` };

  const guardianConsent = body.guardianConsent === true;
  const guardianName = age < 18 ? cleanText(body.guardianName, 80) : "";
  const guardianPhone = age < 18 ? cleanText(body.guardianPhone, 24) : "";

  if (age < 18) {
    if (!guardianConsent) {
      return { ok: false, error: "Inquiries for athletes under 18 require parent or legal guardian consent." };
    }
    if (guardianName.length < 2) {
      return { ok: false, error: "Enter Parent or Legal Guardian full name for inquiries under 18." };
    }
    if (!isValidPhMobile(guardianPhone)) {
      return { ok: false, error: "Enter a valid Philippine mobile number for Parent or Legal Guardian." };
    }
  }

  if (body.privacyConsent !== true) {
    return { ok: false, error: "Confirm Philippine Data Privacy Act (RA 10173) consent before sending." };
  }

  const phone = cleanText(body.phone, 24);
  if (phone && !isValidPhMobile(phone)) {
    return { ok: false, error: "Enter a valid Philippine mobile number or leave it blank." };
  }

  const email = cleanText(body.email, 120).toLowerCase();
  if (!isValidStrictEmail(email)) {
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
      guardianConsent,
      guardianName,
      guardianPhone,
      privacyConsent: true,
      phone,
      email,
      sourceChannel,
      socialHandle,
      interest,
      message,
    },
  };
}

export function pickCoachId(val: unknown): CoachId | null {
  return pickEnum(val, VALID_COACH_IDS);
}

export function pickPainTrackId(val: unknown): PainTrackId | null {
  return pickEnum(val, VALID_PAIN_TRACKS);
}

export interface ValidatedRegisterInput {
  email: string;
  password: string;
  fullName: string;
  age: number;
  phone: string;
  guardianConsent: boolean;
  guardianName: string;
  guardianPhone: string;
  privacyConsent: boolean;
}

export function validateRegisterBody(body: Record<string, unknown>):
  | { ok: true; value: ValidatedRegisterInput }
  | { ok: false; error: string } {
  const email = cleanText(body.email, 120).toLowerCase();
  if (!isValidStrictEmail(email)) {
    return { ok: false, error: "Enter a valid email address for your FA Zone account." };
  }

  const rawPassword = typeof body.password === "string" ? body.password : "";
  if (rawPassword.length < 8 || rawPassword.length > 128) {
    return { ok: false, error: "Password must be 8 to 128 characters long." };
  }

  const fullName = cleanText(body.fullName, 80);
  if (fullName.length < 2) {
    return { ok: false, error: "Enter your full name." };
  }

  const age = parseStrictInt(body.age, MIN_ATHLETE_AGE, MAX_ATHLETE_AGE);
  if (age === null) {
    return { ok: false, error: `Enter a valid age between ${MIN_ATHLETE_AGE} and ${MAX_ATHLETE_AGE}.` };
  }

  const phone = cleanText(body.phone, 24);
  if (phone && !isValidPhMobile(phone)) {
    return { ok: false, error: "Enter a valid Philippine mobile number or leave it blank." };
  }

  const guardianConsent = body.guardianConsent === true;
  const guardianName = age < 18 ? cleanText(body.guardianName, 80) : "";
  const guardianPhone = age < 18 ? cleanText(body.guardianPhone, 24) : "";

  if (age < 18) {
    if (!guardianConsent) {
      return { ok: false, error: "Athletes under 18 require parent or legal guardian consent." };
    }
    if (guardianName.length < 2) {
      return { ok: false, error: "Enter Parent or Legal Guardian full name for athletes under 18." };
    }
    if (!isValidPhMobile(guardianPhone)) {
      return { ok: false, error: "Enter a valid Philippine mobile number for Parent or Legal Guardian." };
    }
  }

  if (body.privacyConsent !== true) {
    return {
      ok: false,
      error: "Confirm RA 10173 privacy consent and physical waiver agreement before creating an account.",
    };
  }

  return {
    ok: true,
    value: {
      email,
      password: rawPassword,
      fullName,
      age,
      phone,
      guardianConsent,
      guardianName,
      guardianPhone,
      privacyConsent: true,
    },
  };
}
