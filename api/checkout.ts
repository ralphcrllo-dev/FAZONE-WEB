import { getClientIp, readJsonBody, sendJson, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import {
  createPaymongoV2CheckoutSession,
  getPaymentGatewayConfig,
  type PaymongoMethod,
} from "./_lib/paymongo.js";
import {
  checkRateLimit,
  createTicketViewToken,
  validateBookingBody,
  verifyBotGuard,
} from "./_lib/security.js";
import {
  attachPaymongoCheckout,
  createBookingRecord,
  markBookingExpiredOrCancelled,
} from "./_lib/store.js";

function resolveAppBaseUrl(req: ApiRequest): string {
  const configured = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\/[^/]+$/i.test(configured)) {
    return configured;
  }

  const rawHost = typeof req.headers.host === "string" ? req.headers.host.trim() : "";
  const safeHost = /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost) ? rawHost : "localhost:8443";
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(safeHost);
  const protoHeader = req.headers["x-forwarded-proto"];
  const rawProto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  const proto = isLocal ? "http" : rawProto === "http" ? "http" : "https";
  return `${proto}://${safeHost}`;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const gw = getPaymentGatewayConfig();
  if (gw.activeMode !== "paymongo") {
    return sendJson(res, 503, {
      error: "PayMongo online checkout is not active. Switch to Manual QR Ph or Cash Hold.",
    });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit("checkout", ip, 10, 10 * 60 * 1000);
  if (!rl.allowed) {
    return sendJson(res, 429, { error: `Too many checkout attempts. Try again in ${rl.retryAfterSec}s.` });
  }

  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return sendJson(res, 400, { error: parsed.error });
  }

  const botCheck = await verifyBotGuard(parsed.data, req);
  if (!botCheck.ok) {
    return sendJson(res, 403, { error: botCheck.error });
  }

  const validated = validateBookingBody(parsed.data, { skipPaymentReference: true });
  if (!validated.ok) {
    return sendJson(res, 400, { error: validated.error });
  }

  if (validated.value.method === "cash") {
    return sendJson(res, 400, {
      error: "Cash Hold uses /api/bookings directly and does not create a PayMongo checkout.",
    });
  }

  let createdBookingNumber: string | null = null;
  try {
    const created = await createBookingRecord(validated.value, "paymongo");
    if (!created.ok) {
      return sendJson(res, created.status, { error: created.error });
    }

    const booking = created.booking;
    createdBookingNumber = booking.bookingNumber;

    const ticketToken = createTicketViewToken(booking.bookingNumber);
    const baseUrl = resolveAppBaseUrl(req);
    const successUrl = `${baseUrl}/#/success?booking=${encodeURIComponent(
      booking.bookingNumber
    )}&gateway=paymongo${ticketToken ? `&token=${encodeURIComponent(ticketToken)}` : ""}`;
    const cancelUrl = `${baseUrl}/#/payment?cancelled=${encodeURIComponent(
      booking.bookingNumber
    )}&program=${encodeURIComponent(booking.programId)}&date=${encodeURIComponent(
      booking.date
    )}&time=${encodeURIComponent(booking.time)}`;

    const session = await createPaymongoV2CheckoutSession(
      {
        bookingNumber: booking.bookingNumber,
        programId: booking.programId,
        programName: booking.programName,
        baseAmountCentavos: Math.round(booking.baseAmountPhp * 100),
        feeAmountCentavos: Math.round(booking.feeAmountPhp * 100),
        paymentMethod: booking.paymentMethod as PaymongoMethod,
        athleteName: booking.athleteName,
        athleteEmail: booking.email,
        athletePhone: booking.phone,
        sourceChannel: booking.sourceChannel,
        coachId: booking.coachId,
        successUrl,
        cancelUrl,
      },
      gw.secretKey
    );

    await attachPaymongoCheckout(booking.bookingNumber, session.checkoutSessionId);

    return sendJson(res, 201, {
      booking: { ...booking, paymongoCheckoutId: session.checkoutSessionId },
      ticketToken,
      checkoutSessionId: session.checkoutSessionId,
      checkoutUrl: session.checkoutUrl,
    });
  } catch (err) {
    if (createdBookingNumber) {
      await markBookingExpiredOrCancelled(createdBookingNumber, null, "EXPIRED").catch(() => {});
    }
    const msg = err instanceof Error ? err.message : "Could not initialize PayMongo Checkout.";
    return sendJson(res, 502, {
      error: msg.includes("PayMongo Checkout error")
        ? msg
        : "Could not start PayMongo checkout session without charging. Try again.",
    });
  }
}
