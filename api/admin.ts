import { sendBookingPaidEmail } from "./_lib/email.js";
import { getClientIp, getQueryMap, readJsonBody, sendJson, verifySameOriginRequest, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import {
  checkRateLimit,
  cleanText,
  clearAdminSessionCookie,
  createAdminSessionCookie,
  parseStrictNumber,
  pickCoachId,
  pickEnum,
  verifyAdminSession,
  verifyCoachPassword,
} from "./_lib/security.js";
import {
  addJumpLogForBooking,
  adminReviewVideo,
  adminToggleInquiryResolved,
  adminUpdateBookingStatus,
  DatabaseConfigurationError,
  getAdminSnapshot,
  syncCatalogProgramsToSupabase,
  type BookingRecordStatus,
} from "./_lib/store.js";

const VALID_STATUSES: readonly BookingRecordStatus[] = [
  "PENDING_VERIFICATION",
  "PENDING_PAYMENT",
  "PAID_CONFIRMED",
  "CASH_HOLD",
  "CHECKED_IN",
  "CANCELLED",
  "EXPIRED",
] as const;

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === "GET") {
    if (!verifyAdminSession(req)) {
      return sendJson(res, 401, { authenticated: false, error: "Coach sign-in required." });
    }
    try {
      const q = getQueryMap(req);
      const limit = Math.max(1, Math.min(250, Number(q.get("limit")) || 250));
      const offset = Math.max(0, Number(q.get("offset")) || 0);
      const snap = await getAdminSnapshot({ limit, offset });
      return sendJson(res, 200, { authenticated: true, ...snap });
    } catch (err) {
      if (err instanceof DatabaseConfigurationError) {
        return sendJson(res, 503, { error: err.message });
      }
      return sendJson(res, 500, { error: "Failed to load admin snapshot." });
    }
  }

  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return sendJson(res, 403, { error: originCheck.error });
  }

  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return sendJson(res, 400, { error: parsed.error });
  }

  const body = parsed.data;
  const action = cleanText(body.action, 40);
  const ip = getClientIp(req);

  if (action === "login") {
    const rl = checkRateLimit("admin_login", ip, 8, 15 * 60 * 1000);
    if (!rl.allowed) {
      return sendJson(res, 429, { error: `Too many login attempts. Wait ${rl.retryAfterSec}s.` });
    }
    const password = typeof body.password === "string" ? body.password : "";
    const check = verifyCoachPassword(password);
    if (!check.ok) {
      return sendJson(res, check.status, { error: check.error });
    }
    const cookie = createAdminSessionCookie(req);
    if (!cookie) {
      return sendJson(res, 503, { error: "SESSION_SIGNING_SECRET missing in server environment." });
    }
    const snap = await getAdminSnapshot();
    return sendJson(res, 200, { authenticated: true, ...snap }, { "Set-Cookie": cookie });
  }

  if (action === "logout") {
    return sendJson(res, 200, { authenticated: false }, { "Set-Cookie": clearAdminSessionCookie(req) });
  }

  // Every state-changing admin action requires a valid signed HTTP-only cookie
  if (!verifyAdminSession(req)) {
    return sendJson(res, 401, { error: "Unauthorized coach session. Sign in again." });
  }

  try {
    if (action === "sync_catalog") {
      await syncCatalogProgramsToSupabase(true);
      return sendJson(res, 200, { authenticated: true, ...(await getAdminSnapshot()) });
    }

    if (action === "update_status") {
      const id = cleanText(body.id, 64);
      const status = pickEnum(body.status, VALID_STATUSES);
      if (!id || !status) return sendJson(res, 400, { error: "Invalid booking status payload." });
      const result = await adminUpdateBookingStatus(id, status);
      if (!result.updated) {
        return sendJson(res, 404, { error: "Booking record not found." });
      }
      if (result.transitionedToPaid && result.booking) {
        await sendBookingPaidEmail(result.booking).catch(() => {});
      }
      return sendJson(res, 200, { authenticated: true, ...(await getAdminSnapshot()) });
    }

    if (action === "resolve_inquiry") {
      const id = cleanText(body.id, 64);
      if (!id || typeof body.resolved !== "boolean") {
        return sendJson(res, 400, { error: "Missing inquiry ID or valid resolved boolean." });
      }
      const ok = await adminToggleInquiryResolved(id, body.resolved);
      if (!ok) {
        return sendJson(res, 404, { error: "Inquiry record not found." });
      }
      return sendJson(res, 200, { authenticated: true, ...(await getAdminSnapshot()) });
    }

    if (action === "log_jump") {
      const bookingNumber = cleanText(body.bookingNumber, 32).toUpperCase();
      const verticalInches = parseStrictNumber(body.verticalInches, 12, 55);
      const standingReachCm = parseStrictNumber(body.standingReachCm, 130, 310);
      const coachId = pickCoachId(body.coachId) ?? "flight";
      const coachNote = cleanText(body.coachNote, 300);
      if (!bookingNumber || verticalInches === null) {
        return sendJson(res, 400, { error: "Select an athlete booking and enter vertical inches (12-55)." });
      }
      const jumpRes = await addJumpLogForBooking({
        bookingNumber,
        verticalInches,
        ...(standingReachCm !== null ? { standingReachCm } : {}),
        coachId,
        coachNote: coachNote || "Verified Vertec facility re-test logged by coaching staff.",
      });
      if (!jumpRes.ok) {
        return sendJson(res, jumpRes.status, { error: jumpRes.error });
      }
      return sendJson(res, 200, { authenticated: true, ...(await getAdminSnapshot()) });
    }

    if (action === "review_video") {
      const id = cleanText(body.id, 64);
      const feedback = cleanText(body.coachFeedback, 500);
      if (!id || feedback.length < 3) {
        return sendJson(res, 400, { error: "Enter coach feedback before saving review." });
      }
      const ok = await adminReviewVideo(id, feedback);
      if (!ok) {
        return sendJson(res, 404, { error: "Video submission not found." });
      }
      return sendJson(res, 200, { authenticated: true, ...(await getAdminSnapshot()) });
    }

    return sendJson(res, 400, { error: "Unknown admin action." });
  } catch (err) {
    if (err instanceof DatabaseConfigurationError) {
      return sendJson(res, 503, { error: err.message });
    }
    return sendJson(res, 500, { error: "Coach admin operation failed." });
  }
}
