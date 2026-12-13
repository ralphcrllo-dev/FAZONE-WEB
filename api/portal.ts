import { BOOKING_CODE_REGEX } from "../shared/catalog.js";
import { getEmailDeliveryConfig, sendPortalOtpEmail } from "./_lib/email.js";
import {
  getClientIp,
  readJsonBody,
  sendJson,
  verifySameOriginRequest,
  type ApiRequest,
  type ApiResponse,
} from "./_lib/http.js";
import {
  checkRateLimit,
  cleanText,
  clearAccountSessionCookie,
  clearPortalSessionCookie,
  createPortalSessionCookie,
  isValidPhMobile,
  isValidStrictEmail,
  parseStrictInt,
  parseStrictNumber,
  pickCoachId,
  pickPainTrackId,
  verifyAccountSessionClaims,
  verifyBotGuard,
  verifyPortalSessionCookie,
} from "./_lib/security.js";
import {
  addJumpLogForBooking,
  addVerifiedAthleteVideo,
  DatabaseConfigurationError,
  getAccountAppData,
  getPortalDataByBookingNumber,
  requestBookingPortalOtp,
  syncAccountOfflineState,
  updateAthleteDrillOrPain,
  verifyAccountSessionAgainstStore,
  verifyBookingPortalOtp,
  verifyBookingStrictCredentials,
} from "./_lib/store.js";

function sanitizeSyncStateObject(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const serialized = JSON.stringify(raw);
  if (serialized.length > 24 * 1024) {
    throw new Error("Offline sync payload exceeded size limit.");
  }
  return raw as Record<string, unknown>;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return sendJson(res, 403, { error: originCheck.error });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit("portal", ip, 50, 60 * 1000);
  if (!rl.allowed) {
    return sendJson(res, 429, { error: "Too many portal requests. Wait a minute." });
  }

  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return sendJson(res, 400, { error: parsed.error });
  }

  const body = parsed.data;
  const action = cleanText(body.action, 40) || "session";
  const emailCfg = getEmailDeliveryConfig();
  const authMode: "otp" | "credentials" = emailCfg.canDeliverToCustomers ? "otp" : "credentials";

  try {
    if (action === "logout") {
      res.setHeader("Set-Cookie", [clearPortalSessionCookie(req), clearAccountSessionCookie(req)]);
      return sendJson(res, 200, { ok: true, authMode });
    }

    const accountClaims = verifyAccountSessionClaims(req);
    const verifiedAccount = accountClaims
      ? await verifyAccountSessionAgainstStore(accountClaims.accountId, accountClaims.pwEpoch)
      : null;
    if (accountClaims && !verifiedAccount) {
      res.setHeader("Set-Cookie", clearAccountSessionCookie(req));
      if (action === "get_app_state" || action === "sync_offline_state" || action === "session") {
        return sendJson(res, 401, {
          authenticated: false,
          portalEntitled: false,
          error: "Your session expired after a password update. Sign in again.",
        });
      }
    }
    const sessionAccountId = verifiedAccount?.id ?? null;

    if (action === "get_app_state" || (action === "session" && sessionAccountId)) {
      if (!sessionAccountId) {
        return sendJson(res, 401, { authenticated: false, error: "Sign in with your FA Zone account." });
      }
      const appData = await getAccountAppData(sessionAccountId);
      if (!appData.ok) {
        if (appData.status === 401) {
          res.setHeader("Set-Cookie", clearAccountSessionCookie(req));
        }
        return sendJson(res, appData.status, {
          authenticated: appData.status === 403,
          portalEntitled: false,
          error: appData.error,
          ...(appData.account ? { account: appData.account } : {}),
        });
      }
      return sendJson(res, 200, {
        authenticated: true,
        portalEntitled: true,
        authMode: "account",
        ...appData,
      });
    }

    if (action === "sync_offline_state") {
      if (!sessionAccountId) {
        return sendJson(res, 401, { error: "Sign in to sync workouts and recovery check-ins." });
      }
      let trainingState: Record<string, unknown> | undefined;
      let recoveryState: Record<string, unknown> | undefined;
      try {
        trainingState = sanitizeSyncStateObject(body.trainingState);
        recoveryState = sanitizeSyncStateObject(body.recoveryState);
      } catch (err) {
        return sendJson(res, 413, {
          error: err instanceof Error ? err.message : "Sync payload is too large.",
        });
      }
      const synced = await syncAccountOfflineState(sessionAccountId, {
        trainingState,
        recoveryState,
      });
      if (!synced.ok) {
        return sendJson(res, synced.status, { error: synced.error });
      }
      return sendJson(res, 200, {
        ok: true,
        authenticated: true,
        portalEntitled: true,
        account: synced.account,
      });
    }

    if (action === "session") {
      const sessionBookingNumber = verifyPortalSessionCookie(req);
      if (!sessionBookingNumber) {
        return sendJson(res, 200, { authenticated: false, authMode });
      }
      const data = await getPortalDataByBookingNumber(sessionBookingNumber);
      if (!data) {
        res.setHeader("Set-Cookie", clearPortalSessionCookie(req));
        return sendJson(res, 200, { authenticated: false, authMode });
      }
      return sendJson(res, 200, { authenticated: true, ...data, authMode });
    }

    if (action === "request_otp") {
      if (!emailCfg.canDeliverToCustomers) {
        return sendJson(res, 400, {
          error: "Email OTP delivery is inactive. Use account login or booking credentials.",
        });
      }
      const botCheck = await verifyBotGuard(body, req);
      if (!botCheck.ok) {
        return sendJson(res, 403, { error: botCheck.error });
      }
      const bookingNumber = cleanText(body.bookingNumber, 32).toUpperCase();
      const email = cleanText(body.email, 120).toLowerCase();
      if (!BOOKING_CODE_REGEX.test(bookingNumber) || !isValidStrictEmail(email)) {
        return sendJson(res, 400, {
          error: "Enter a valid FAZ ticket code and the email address used at checkout.",
        });
      }
      const otpIpRl = checkRateLimit("portal-otp-ip", ip, 8, 10 * 60 * 1000);
      if (!otpIpRl.allowed) {
        return sendJson(res, 429, { error: `Too many OTP requests. Try again in ${otpIpRl.retryAfterSec}s.` });
      }
      const otpTicketRl = checkRateLimit("portal-otp-ticket", bookingNumber, 3, 10 * 60 * 1000);
      if (!otpTicketRl.allowed) {
        return sendJson(res, 429, {
          error: `Wait ${otpTicketRl.retryAfterSec}s before requesting another sign-in code for this pass.`,
        });
      }

      const issued = await requestBookingPortalOtp(bookingNumber, email);
      if (!issued.ok) {
        if (issued.status === 429) {
          return sendJson(res, 429, { error: issued.error });
        }
        return sendJson(res, 200, {
          ok: true,
          authMode,
          message: "If that ticket code and email match a booking, we sent a 6-digit verification code.",
        });
      }

      const sent = await sendPortalOtpEmail({
        bookingNumber: issued.booking.bookingNumber,
        athleteName: issued.booking.athleteName || "Athlete",
        toEmail: issued.booking.email,
        otpCode: issued.otpCode,
        expiresMinutes: issued.expiresMinutes,
      });
      if (!sent.delivered) {
        return sendJson(res, 502, {
          error: "Could not deliver the sign-in code right now. Try again in a moment.",
        });
      }

      return sendJson(res, 200, {
        ok: true,
        authMode,
        message: "If that ticket code and email match a booking, we sent a 6-digit verification code.",
      });
    }

    if (action === "verify_otp") {
      if (!emailCfg.canDeliverToCustomers) {
        return sendJson(res, 400, { error: "Email OTP sign-in is not active on this environment." });
      }
      const bookingNumber = cleanText(body.bookingNumber, 32).toUpperCase();
      const email = cleanText(body.email, 120).toLowerCase();
      const otpCode = cleanText(body.otpCode, 12).replace(/\D/g, "");
      if (!BOOKING_CODE_REGEX.test(bookingNumber) || !isValidStrictEmail(email) || otpCode.length !== 6) {
        return sendJson(res, 400, { error: "Enter your ticket code, registered email, and 6-digit code." });
      }
      const verified = await verifyBookingPortalOtp(bookingNumber, email, otpCode);
      if (!verified.ok) {
        return sendJson(res, verified.status, { error: verified.error });
      }
      const data = await getPortalDataByBookingNumber(bookingNumber);
      if (!data) {
        return sendJson(res, 404, { error: "Booking ticket not found." });
      }
      const sessionCookie = createPortalSessionCookie(bookingNumber, req);
      if (!sessionCookie) {
        return sendJson(res, 500, { error: "Portal session signing is not configured." });
      }
      res.setHeader("Set-Cookie", sessionCookie);
      return sendJson(res, 200, { ...data, authMode });
    }

    if (action === "lookup") {
      if (emailCfg.canDeliverToCustomers) {
        return sendJson(res, 400, {
          error: "Use the 6-digit Email OTP flow to sign in to the Athlete Portal.",
        });
      }
      const botCheck = await verifyBotGuard(body, req);
      if (!botCheck.ok) {
        return sendJson(res, 403, { error: botCheck.error });
      }
      const bookingNumber = cleanText(body.bookingNumber, 32).toUpperCase();
      const email = cleanText(body.email, 120).toLowerCase();
      const fullPhone = cleanText(body.fullPhone ?? body.contactVerify, 32);
      if (
        !BOOKING_CODE_REGEX.test(bookingNumber) ||
        !isValidStrictEmail(email) ||
        !isValidPhMobile(fullPhone)
      ) {
        return sendJson(res, 400, {
          error: "Enter your ticket code, registered email, and full 11-digit Philippine mobile number.",
        });
      }
      const verified = await verifyBookingStrictCredentials(bookingNumber, email, fullPhone);
      if (!verified.ok) {
        return sendJson(res, verified.status, { error: verified.error });
      }
      const data = await getPortalDataByBookingNumber(bookingNumber);
      if (!data) {
        return sendJson(res, 404, { error: "Booking ticket not found." });
      }
      const sessionCookie = createPortalSessionCookie(bookingNumber, req);
      if (!sessionCookie) {
        return sendJson(res, 500, { error: "Portal session signing is not configured." });
      }
      res.setHeader("Set-Cookie", sessionCookie);
      return sendJson(res, 200, { ...data, authMode });
    }

    let sessionBookingNumber = verifyPortalSessionCookie(req);
    if (!sessionBookingNumber && sessionAccountId) {
      const accountApp = await getAccountAppData(sessionAccountId);
      if (!accountApp.ok) {
        return sendJson(res, accountApp.status, { error: accountApp.error });
      }
      sessionBookingNumber = accountApp.booking?.bookingNumber ?? null;
    }

    if (!sessionBookingNumber) {
      return sendJson(res, 401, { error: "Sign in to an active paid account before updating training data." });
    }

    if (action === "toggle_drill") {
      const drillId = cleanText(body.drillId, 24);
      if (!/^p[1-3]-d[1-4]$/.test(drillId)) {
        return sendJson(res, 400, { error: "Invalid drill identifier." });
      }
      const result = await updateAthleteDrillOrPain(sessionBookingNumber, { toggleDrillId: drillId });
      if (!result.ok) return sendJson(res, result.status, { error: result.error });
      return sendJson(res, 200, { ...result.data, authMode });
    }

    if (action === "set_pain") {
      const score = body.score !== undefined ? parseStrictInt(body.score, 0, 10) : undefined;
      const trackId = body.trackId !== undefined ? pickPainTrackId(body.trackId) : undefined;
      if (body.score !== undefined && score === null) {
        return sendJson(res, 400, { error: "Pain score must be an integer from 0 to 10." });
      }
      if (body.trackId !== undefined && trackId === null) {
        return sendJson(res, 400, { error: "Invalid tendon track." });
      }
      const result = await updateAthleteDrillOrPain(sessionBookingNumber, {
        ...(score !== undefined && score !== null ? { morningPainScore: score } : {}),
        ...(trackId !== undefined && trackId !== null ? { activePainTrackId: trackId } : {}),
      });
      if (!result.ok) return sendJson(res, result.status, { error: result.error });
      return sendJson(res, 200, { ...result.data, authMode });
    }

    if (action === "add_jump_log") {
      const vertIn = parseStrictNumber(body.verticalInches, 6, 55);
      const reachCm = body.standingReachCm !== undefined ? parseStrictNumber(body.standingReachCm, 120, 310) : undefined;
      const coachId = pickCoachId(body.coachId) ?? "flight";
      const note = cleanText(body.coachNote, 300);
      if (vertIn === null) {
        return sendJson(res, 400, { error: "Enter vertical jump between 6 and 55 inches." });
      }
      if (body.standingReachCm !== undefined && reachCm === null) {
        return sendJson(res, 400, { error: "Standing reach must be between 120 and 310 cm." });
      }
      const jumpRes = await addJumpLogForBooking({
        bookingNumber: sessionBookingNumber,
        verticalInches: vertIn,
        ...(reachCm !== undefined && reachCm !== null ? { standingReachCm: reachCm } : {}),
        coachId,
        coachNote: note || "Athlete vertical jump check logged.",
        isPortalAthlete: true,
      });
      if (!jumpRes.ok) return sendJson(res, jumpRes.status, { error: jumpRes.error });
      const data = await getPortalDataByBookingNumber(sessionBookingNumber);
      if (!data) return sendJson(res, 404, { error: "Booking ticket not found." });
      return sendJson(res, 200, { ...data, authMode });
    }

    if (action === "submit_video") {
      const clipTitle = cleanText(body.clipTitle, 100);
      const videoUrlOrNote = cleanText(body.videoUrlOrNote, 300);
      const coachId = pickCoachId(body.coachId) ?? "ralph";
      if (clipTitle.length < 3 || videoUrlOrNote.length < 5) {
        return sendJson(res, 400, { error: "Provide both a clip title and a valid link or note." });
      }
      const vidRes = await addVerifiedAthleteVideo(sessionBookingNumber, clipTitle, videoUrlOrNote, coachId);
      if (!vidRes.ok) return sendJson(res, vidRes.status, { error: vidRes.error });
      return sendJson(res, 200, { ...vidRes.data, authMode });
    }

    return sendJson(res, 400, { error: "Unsupported portal action." });
  } catch (err) {
    if (err instanceof DatabaseConfigurationError) {
      return sendJson(res, 503, { error: err.message });
    }
    return sendJson(res, 500, { error: "Portal request failed. Try again in a moment." });
  }
}
