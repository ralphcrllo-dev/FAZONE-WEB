import {
  getClientIp,
  getQueryMap,
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from "./_lib/http.js";
import { fetchPaymongoCheckoutSession, getPaymentGatewayConfig } from "./_lib/paymongo.js";
import {
  checkRateLimit,
  createTicketViewToken,
  validateBookingBody,
  verifyBotGuard,
  verifyTicketViewToken,
} from "./_lib/security.js";
import {
  createBookingRecord,
  findBookingByNumberOrCheckout,
  isBookingEntitled,
  isPendingBookingExpired,
  markBookingExpiredOrCancelled,
  markBookingPaidFromGateway,
  type BookingRecord,
} from "./_lib/store.js";

function toBookingPassSummary(booking: BookingRecord) {
  return {
    bookingNumber: booking.bookingNumber,
    programId: booking.programId,
    programName: booking.programName,
    date: booking.date,
    time: booking.time,
    coachId: booking.coachId,
    paymentMethod: booking.paymentMethod,
    paymentReference: booking.paymentReference,
    totalAmountPhp: booking.totalAmountPhp,
    status: booking.status,
    athleteName: booking.athleteName,
    age: booking.age,
    sport: booking.sport,
    takeoffStyle: booking.takeoffStyle,
    sourceChannel: booking.sourceChannel,
    socialHandle: booking.socialHandle,
    portalEntitled: isBookingEntitled(booking),
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === "GET") {
    const ip = getClientIp(req);
    const rl = checkRateLimit("ticket-status", ip, 60, 5 * 60 * 1000);
    if (!rl.allowed) {
      return sendJson(res, 429, { error: `Too many status checks. Try again in ${rl.retryAfterSec}s.` });
    }

    const query = getQueryMap(req);
    const bookingNumber = (query.get("bookingNumber") || "").trim().toUpperCase();
    const token = (query.get("token") || "").trim();
    if (!bookingNumber || !token || !verifyTicketViewToken(bookingNumber, token)) {
      return sendJson(res, 401, { error: "Missing or invalid booking verification token." });
    }

    try {
      let booking = await findBookingByNumberOrCheckout(bookingNumber, null);
      if (!booking) {
        return sendJson(res, 404, { error: "Booking ticket not found." });
      }

      if (booking.status === "PENDING_PAYMENT") {
        const gw = getPaymentGatewayConfig();
        if (gw.configured && booking.paymongoCheckoutId) {
          const session = await fetchPaymongoCheckoutSession(booking.paymongoCheckoutId, gw.secretKey).catch(
            () => null
          );
          if (session?.paid) {
            const paidRes = await markBookingPaidFromGateway({
              bookingNumber: booking.bookingNumber,
              checkoutSessionId: session.id,
              paymentId: session.paymentId,
              eventId: null,
              paidAmountCentavos: session.paidAmountCentavos,
            });
            if (paidRes.ok) booking = paidRes.booking;
          } else if (session?.expired || isPendingBookingExpired(booking)) {
            const expired = await markBookingExpiredOrCancelled(
              booking.bookingNumber,
              booking.paymongoCheckoutId,
              "EXPIRED"
            );
            if (expired) booking = expired;
          }
        } else if (isPendingBookingExpired(booking)) {
          const expired = await markBookingExpiredOrCancelled(
            booking.bookingNumber,
            booking.paymongoCheckoutId ?? null,
            "EXPIRED"
          );
          if (expired) booking = expired;
        }
      }

      return sendJson(res, 200, { pass: toBookingPassSummary(booking) });
    } catch {
      return sendJson(res, 500, { error: "Could not load booking pass status." });
    }
  }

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
    const created = await createBookingRecord(validated.value, "manual");
    if (!created.ok) {
      return sendJson(res, created.status, { error: created.error });
    }
    return sendJson(res, 201, {
      booking: created.booking,
      ticketToken: createTicketViewToken(created.booking.bookingNumber),
    });
  } catch {
    return sendJson(res, 500, { error: "Booking service failed without charging. Try again." });
  }
}
