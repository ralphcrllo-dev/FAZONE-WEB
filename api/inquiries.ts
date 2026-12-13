import { sendInquiryAlertEmail } from "./_lib/email.js";
import { getClientIp, readJsonBody, sendJson, verifySameOriginRequest, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import { checkRateLimit, validateInquiryBody, verifyBotGuard } from "./_lib/security.js";
import { createInquiryRecord, DatabaseConfigurationError } from "./_lib/store.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return sendJson(res, 403, { error: originCheck.error });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit("inquiries", ip, 8, 10 * 60 * 1000);
  if (!rl.allowed) {
    return sendJson(res, 429, { error: `Too many inquiries sent. Wait ${rl.retryAfterSec}s.` });
  }

  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return sendJson(res, 400, { error: parsed.error });
  }

  const botCheck = await verifyBotGuard(parsed.data, req);
  if (!botCheck.ok) {
    return sendJson(res, 403, { error: botCheck.error });
  }

  const validated = validateInquiryBody(parsed.data);
  if (!validated.ok) {
    return sendJson(res, 400, { error: validated.error });
  }

  try {
    const inquiry = await createInquiryRecord(validated.value);
    await sendInquiryAlertEmail(inquiry).catch(() => {});
    return sendJson(res, 201, {
      inquiry: {
        id: inquiry.id,
        name: inquiry.name,
        sourceChannel: inquiry.sourceChannel,
        interest: inquiry.interest,
        createdAt: inquiry.createdAt,
      },
    });
  } catch (err) {
    if (err instanceof DatabaseConfigurationError) {
      return sendJson(res, 503, { error: err.message });
    }
    return sendJson(res, 500, { error: "Could not submit your inquiry right now." });
  }
}
