import { readRawBody, sendJson, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import {
  getPaymentGatewayConfig,
  parsePaymongoWebhookEvent,
  verifyPaymongoWebhookSignature,
} from "./_lib/paymongo.js";
import { markBookingExpiredOrCancelled, markBookingPaidFromGateway } from "./_lib/store.js";

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const gw = getPaymentGatewayConfig();
  if (!gw.webhookConfigured) {
    return sendJson(res, 503, { error: "PAYMONGO_WEBHOOK_SECRET is not configured." });
  }

  const rawRes = await readRawBody(req, 128 * 1024);
  if (!rawRes.ok) {
    return sendJson(res, 400, { error: rawRes.error });
  }

  const sigCheck = verifyPaymongoWebhookSignature(
    rawRes.raw,
    req.headers["paymongo-signature"],
    gw.webhookSecret,
    gw.secretKey
  );
  if (!sigCheck.valid) {
    return sendJson(res, 401, { error: sigCheck.reason || "Invalid webhook signature." });
  }

  const event = parsePaymongoWebhookEvent(rawRes.raw);
  if (!event) {
    return sendJson(res, 400, { error: "Malformed PayMongo webhook payload." });
  }

  try {
    if (event.outcome === "paid") {
      const updated = await markBookingPaidFromGateway({
        bookingNumber: event.bookingNumber,
        checkoutSessionId: event.checkoutSessionId,
        paymentId: event.paymentId,
        eventId: event.eventId,
        paidAmountCentavos: event.paidAmountCentavos,
      });
      if (!updated.ok) {
        if (updated.status === 404) {
          return sendJson(res, 200, { received: true, unmatched: true, eventType: event.eventType });
        }
        return sendJson(res, updated.status, { error: updated.error });
      }
      return sendJson(res, 200, {
        received: true,
        outcome: "paid",
        bookingNumber: updated.booking.bookingNumber,
        alreadyPaid: updated.alreadyPaid,
      });
    }

    if (event.outcome === "expired") {
      const expired = await markBookingExpiredOrCancelled(
        event.bookingNumber,
        event.checkoutSessionId,
        "EXPIRED"
      );
      return sendJson(res, 200, {
        received: true,
        outcome: "expired",
        bookingNumber: expired?.bookingNumber ?? event.bookingNumber,
      });
    }

    return sendJson(res, 200, { received: true, outcome: "ignored", eventType: event.eventType });
  } catch {
    return sendJson(res, 500, { error: "Webhook state update failed." });
  }
}
