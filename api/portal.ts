import { getClientIp, readJsonBody, sendJson, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import {
  checkRateLimit,
  cleanText,
  parseStrictInt,
  parseStrictNumber,
  pickCoachId,
  pickPainTrackId,
} from "./_lib/security.js";
import {
  addJumpLogForBooking,
  addVerifiedAthleteVideo,
  lookupAthletePortalData,
  updateAthleteDrillOrPain,
} from "./_lib/store.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit("portal", ip, 30, 60 * 1000);
  if (!rl.allowed) {
    return sendJson(res, 429, { error: "Too many portal requests. Wait a minute." });
  }

  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return sendJson(res, 400, { error: parsed.error });
  }

  const body = parsed.data;
  const bookingNumber = cleanText(body.bookingNumber, 32).toUpperCase();
  const contactVerify = cleanText(body.contactVerify, 120);
  const action = cleanText(body.action, 40) || "lookup";

  if (!/^FAZ-\d{6}-[A-Z0-9]{4}$/.test(bookingNumber) || contactVerify.length < 4) {
    return sendJson(res, 400, {
      error: "Enter your ticket code (for example FAZ-261205-A1B2) and email or last 4 digits of your mobile number.",
    });
  }

  try {
    if (action === "lookup") {
      const data = await lookupAthletePortalData(bookingNumber, contactVerify);
      if (!data) {
        return sendJson(res, 404, { error: "Ticket code and contact details did not match a booking." });
      }
      return sendJson(res, 200, data);
    }

    if (action === "toggle_drill") {
      const drillId = cleanText(body.drillId, 24);
      if (!/^p[1-3]-d[1-4]$/.test(drillId)) {
        return sendJson(res, 400, { error: "Invalid drill identifier." });
      }
      const updated = await updateAthleteDrillOrPain(bookingNumber, contactVerify, { toggleDrillId: drillId });
      if (!updated) return sendJson(res, 404, { error: "Unauthorized ticket verification." });
      return sendJson(res, 200, updated);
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
      const updated = await updateAthleteDrillOrPain(bookingNumber, contactVerify, {
        ...(score !== undefined && score !== null ? { morningPainScore: score } : {}),
        ...(trackId !== undefined && trackId !== null ? { activePainTrackId: trackId } : {}),
      });
      if (!updated) return sendJson(res, 404, { error: "Unauthorized ticket verification." });
      return sendJson(res, 200, updated);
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
      const ok = await addJumpLogForBooking({
        bookingNumber,
        verticalInches: vertIn,
        ...(reachCm !== undefined && reachCm !== null ? { standingReachCm: reachCm } : {}),
        coachId,
        coachNote: note || "Athlete portal vertical jump check logged.",
        verifiedByContact: contactVerify,
      });
      if (!ok) return sendJson(res, 404, { error: "Unauthorized ticket verification." });
      const data = await lookupAthletePortalData(bookingNumber, contactVerify);
      return sendJson(res, 200, data);
    }

    if (action === "submit_video") {
      const clipTitle = cleanText(body.clipTitle, 100);
      const videoUrlOrNote = cleanText(body.videoUrlOrNote, 300);
      const coachId = pickCoachId(body.coachId) ?? "ralph";
      if (clipTitle.length < 3 || videoUrlOrNote.length < 5) {
        return sendJson(res, 400, { error: "Provide both a clip title and a valid link or note." });
      }
      const updated = await addVerifiedAthleteVideo(bookingNumber, contactVerify, clipTitle, videoUrlOrNote, coachId);
      if (!updated) return sendJson(res, 404, { error: "Unauthorized ticket verification." });
      return sendJson(res, 200, updated);
    }

    return sendJson(res, 400, { error: "Unsupported portal action." });
  } catch {
    return sendJson(res, 500, { error: "Portal request failed cleanly." });
  }
}
