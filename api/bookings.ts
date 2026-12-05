import { getClientIp, readJsonBody, sendJson, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import { checkRateLimit, validateBookingBody, verifyBotGuard } from "./_lib/security.js";
import { createBookingRecord } from "./_lib/store.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit("bookings", ip, 10, 10 * 60 * 1000);
  if (!rl.allowed) {
    return sendJson(res, 429, { error: `Too many booking attempts. Try again in ${rl.retryAfterSec}s.` });
  }

  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return sendJson(res, 400, { error: parsed.error });
  }

  const botCheck = await verifyBotGuard(parsed.data, req);
  if (!botCheck.ok) {
    return sendJson(res, 403, { error: botCheck.error });
  }

  const validated = validateBookingBody(parsed.data);
  if (!validated.ok) {
    return sendJson(res, 400, { error: validated.error });
  }

  try {
    const created = await createBookingRecord(validated.value);
    if (!created.ok) {
      return sendJson(res, created.status, { error: created.error });
    }
    return sendJson(res, 201, { booking: created.booking });
  } catch {
    return sendJson(res, 500, { error: "Booking service failed without charging. Try again." });
  }
}
