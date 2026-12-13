import { getFlagshipProgram } from "../shared/catalog.js";
import { getEmailDeliveryConfig } from "./_lib/email.js";
import { sendJson, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import { getPaymentGatewayConfig } from "./_lib/paymongo.js";
import { isTurnstileRequired } from "./_lib/security.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }
  const pg = getPaymentGatewayConfig();
  const email = getEmailDeliveryConfig();
  const flagship = getFlagshipProgram();
  return sendJson(res, 200, {
    ok: true,
    turnstileEnabled: isTurnstileRequired(),
    paymentMode: pg.activeMode,
    emailConfigured: email.configured,
    portalAuthMode: email.canDeliverToCustomers ? "otp" : "credentials",
    programId: flagship.id,
    programPricePhp: flagship.pricePhp,
  });
}
