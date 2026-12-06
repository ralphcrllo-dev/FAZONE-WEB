import { CATALOG_PROGRAMS } from "../shared/catalog.js";
import { sendJson, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import { getPaymentGatewayConfig } from "./_lib/paymongo.js";
import { isTurnstileRequired } from "./_lib/security.js";
import { getStorageMode } from "./_lib/store.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }
  const pg = getPaymentGatewayConfig();
  return sendJson(res, 200, {
    ok: true,
    storageMode: getStorageMode(),
    turnstileEnabled: isTurnstileRequired(),
    catalogProgramsCount: CATALOG_PROGRAMS.length,
    paymentMode: pg.activeMode,
    paymongoRequested: pg.requestedMode === "paymongo",
    paymongoConfigured: pg.configured,
    paymongoTestMode: pg.isTestMode,
    paymongoWebhookConfigured: pg.webhookConfigured,
  });
}
