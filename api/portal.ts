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
  clearPortalSessionCookie,
  createPortalSessionCookie,
  isValidPhMobile,
  parseStrictInt,
  parseStrictNumber,
  pickCoachId,
  pickPainTrackId,
  verifyBotGuard,
  verifyPortalSessionCookie,
} from "./_lib/security.js";
import {
  addJumpLogForBooking,
  addVerifiedAthleteVideo,
  getPortalDataByBookingNumber,
  requestBookingPortalOtp,
  updateAthleteDrillOrPain,
  verifyBookingPortalOtp,
  verifyBookingStrictCredentials,
} from "./_lib/store.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return sendJson(res, 403, { error: originCheck.error });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit("portal", ip, 40, 60 * 1000);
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
      res.setHeader("Set-Cookie", clearPortalSessionCookie());
      return sendJson(res, 200, { ok: true, authMode });
    }

    if (action === "session") {
      const sessionBookingNumber = verifyPortalSessionCookie(req);
      if (!sessionBookingNumber) {
        return sendJson(res, 200, { authenticated: false, authMode });
      }
      const data = await getPortalDataByBookingNumber(sessionBookingNumber);
      if (!data) {
        res.setHeader("Set-Cookie", clearPortalSessionCookie());
        return sendJson(res, 200, { authenticated: false, authMode });
      }
      return sendJson(res, 200, { authenticated: true, ...data, authMode });
    }

    if (action === "request_otp") {
      if (!emailCfg.canDeliverToCustomers) {
        return sendJson(res, 400, {
          error: "Email OTP delivery is inactive. Use ticket code, email, and full mobile number to sign in.",
        });
      }
      const botCheck = await verifyBotGuard(body, req);
      if (!botCheck.ok) {
        return sendJson(res, 403, { error: botCheck.error });
      }
      const bookingNumber = cleanText(body.bookingNumber, 32).toUpperCase();
      const email = cleanText(body.email, 120).toLowerCase();
      if (!BOOKING_CODE_REGEX.test(bookingNumber) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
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
        // Uniform response on non-matching ticket/email to prevent enumeration.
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
      if (!BOOKING_CODE_REGEX.test(bookingNumber) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || otpCode.length !== 6) {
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
      const sessionCookie = createPortalSessionCookie(bookingNumber);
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
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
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
      const sessionCookie = createPortalSessionCookie(bookingNumber);
      if (!sessionCookie) {
        return sendJson(res, 500, { error: "Portal session signing is not configured." });
      }
      res.setHeader("Set-Cookie", sessionCookie);
      return sendJson(res, 200, { ...data, authMode });
    }

    // All progress mutations require a verified signed HttpOnly Portal session cookie.
    const sessionBookingNumber = verifyPortalSessionCookie(req);
    if (!sessionBookingNumber) {
      return sendJson(res, 401, { error: "Sign in to the Athlete Portal before updating training data." });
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
      const vertIn = parseStrictNumber(body.verticalInches, 12, 55);
      const reachCm = body.standingReachCm !== undefined ? parseStrictNumber(body.standingReachCm, 130, 310) : undefined;
      const coachId = pickCoachId(body.coachId) ?? "flight";
      const note = cleanText(body.coachNote, 300);
      if (vertIn === null) {
        return sendJson(res, 400, { error: "Enter vertical jump between 12 and 55 inches." });
      }
      if (body.standingReachCm !== undefined && reachCm === null) {
        return sendJson(res, 400, { error: "Standing reach must be between 130 and 310 cm." });
      }
      const jumpRes = await addJumpLogForBooking({
        bookingNumber: sessionBookingNumber,
        verticalInches: vertIn,
        ...(reachCm !== undefined && reachCm !== null ? { standingReachCm: reachCm } : {}),
        coachId,
        coachNote: note || "Athlete portal vertical jump check logged.",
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
  } catch {
    return sendJson(res, 500, { error: "Portal request failed. Try again in a moment." });
  }
}
