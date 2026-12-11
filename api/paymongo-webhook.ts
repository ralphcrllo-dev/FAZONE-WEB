import { sendBookingPaidEmail } from "./_lib/email.js";
import {
  getPaymentGatewayConfig,
  parsePaymongoWebhookEvent,
  verifyPaymongoWebhookSignature,
} from "./_lib/paymongo.js";
import { markBookingExpiredOrCancelled, markBookingPaidFromGateway } from "./_lib/store.js";

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  const gw = getPaymentGatewayConfig();
  if (gw.activeMode !== "paymongo" || !gw.webhookConfigured) {
    return jsonResponse(503, { error: "PayMongo webhook endpoint is inactive." });
  }

  const contentLenRaw = request.headers.get("content-length");
  if (contentLenRaw) {
    const len = Number(contentLenRaw);
    if (Number.isFinite(len) && len > 128 * 1024) {
      return jsonResponse(413, { error: "Webhook payload exceeded 128 KB limit." });
    }
  }

  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse(400, { error: "Unable to read webhook request body." });
  }

  if (Buffer.byteLength(rawBody, "utf8") > 128 * 1024) {
    return jsonResponse(413, { error: "Webhook payload exceeded 128 KB limit." });
  }

  const sigCheck = verifyPaymongoWebhookSignature(
    rawBody,
    request.headers.get("paymongo-signature") ?? undefined,
    gw.webhookSecret,
    gw.secretKey
  );
  if (!sigCheck.valid) {
    return jsonResponse(401, { error: sigCheck.reason || "Invalid webhook signature." });
  }

  const event = parsePaymongoWebhookEvent(rawBody);
  if (!event) {
    return jsonResponse(400, { error: "Malformed PayMongo webhook payload." });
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
          return jsonResponse(200, { received: true, unmatched: true, eventType: event.eventType });
        }
        return jsonResponse(updated.status, { error: updated.error });
      }
      if (!updated.alreadyPaid) {
        await sendBookingPaidEmail(updated.booking).catch(() => {});
      }
      return jsonResponse(200, {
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
      return jsonResponse(200, {
        received: true,
        outcome: "expired",
        bookingNumber: expired?.bookingNumber ?? event.bookingNumber,
      });
    }

    return jsonResponse(200, { received: true, outcome: "ignored", eventType: event.eventType });
  } catch {
    return jsonResponse(500, { error: "Webhook state update failed." });
  }
}

export async function GET(): Promise<Response> {
  return jsonResponse(405, { error: "Method not allowed." });
}
