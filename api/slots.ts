import { VALID_PROGRAM_IDS } from "../shared/catalog.js";
import { getClientIp, getQueryMap, sendJson, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import { checkRateLimit, isClosedDateIso, isValidIsoDate, pickEnum } from "./_lib/security.js";
import { getPublicSlotAvailability } from "./_lib/store.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }
  const rl = checkRateLimit("slots", getClientIp(req), 90, 60 * 1000);
  if (!rl.allowed) {
    return sendJson(res, 429, { error: "Too many slot requests. Wait a moment." });
  }

  const query = getQueryMap(req);
  const date = query.get("date") || "";
  const programId = pickEnum(query.get("programId"), VALID_PROGRAM_IDS);
  if (!isValidIsoDate(date) || !programId) {
    return sendJson(res, 400, { error: "Provide a valid date and programId." });
  }
  if (isClosedDateIso(date)) {
    return sendJson(res, 200, { maxCapacity: 0, closed: true, slots: {} });
  }

  try {
    const availability = await getPublicSlotAvailability(date, programId);
    return sendJson(res, 200, { closed: false, ...availability });
  } catch {
    return sendJson(res, 500, { error: "Unable to load facility schedule right now." });
  }
}
