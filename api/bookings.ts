import { BOOKING_CODE_REGEX } from "../shared/catalog.js";
import { sendBookingCreatedEmails, sendBookingPaidEmail } from "./_lib/email.js";
import {
  getClientIp,
  getQueryMap,
  readJsonBody,
  sendJson,
  verifySameOriginRequest,
  type ApiRequest,
  type ApiResponse,
} from "./_lib/http.js";
import { fetchPaymongoCheckoutSession, getPaymentGatewayConfig } from "./_lib/paymongo.js";
import {
  checkRateLimit,
  clearAccountSessionCookie,
  createTicketViewToken,
  validateBookingBody,
  verifyAccountSessionClaims,
  verifyBotGuard,
  verifyTicketViewToken,
} from "./_lib/security.js";
import {
  createBookingRecord,
  DatabaseConfigurationError,
  findBookingByNumberOrCheckout,
  isBookingEntitled,
  isPendingBookingExpired,
  markBookingExpiredOrCancelled,
  markBookingPaidFromGateway,
  verifyAccountSessionAgainstStore,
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

function getTicketTokenFromReq(req: ApiRequest): string {
  const headerVal = req.headers["x-ticket-token"];
  const fromHeader = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  if (typeof fromHeader === "string" && fromHeader.trim()) {
    return fromHeader.trim();
  }
  const query = getQueryMap(req);
  return (query.get("token") || "").trim();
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
    const token = getTicketTokenFromReq(req);
    if (
      !bookingNumber ||
      !BOOKING_CODE_REGEX.test(bookingNumber) ||
      !token ||
      !verifyTicketViewToken(bookingNumber, token)
    ) {
      return sendJson(res, 401, { error: "Missing or invalid booking verification token." });
    }

    try {
      let booking = await findBookingByNumberOrCheckout(bookingNumber, null);
      if (!booking) {
        return sendJson(res, 404, { error: "Booking ticket not found." });
      }

      if (booking.status === "PENDING_PAYMENT") {
        const gw = getPaymentGatewayConfig();
        if (gw.activeMode === "paymongo" && gw.configured && booking.paymongoCheckoutId) {
          const pollLimit = checkRateLimit("paymongo-poll", booking.bookingNumber, 1, 15 * 1000);
          if (pollLimit.allowed) {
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
              if (paidRes.ok) {
                booking = paidRes.booking;
                if (!paidRes.alreadyPaid) {
                  await sendBookingPaidEmail(booking).catch(() => {});
                }
              }
            } else if (session?.expired || isPendingBookingExpired(booking)) {
              const expired = await markBookingExpiredOrCancelled(
                booking.bookingNumber,
                booking.paymongoCheckoutId,
                "EXPIRED"
              );
              if (expired) booking = expired;
            }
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
    } catch (err) {
      if (err instanceof DatabaseConfigurationError) {
        return sendJson(res, 503, { error: err.message });
      }
      return sendJson(res, 500, { error: "Could not load booking pass status." });
    }
  }

  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return sendJson(res, 403, { error: originCheck.error });
  }

  const gw = getPaymentGatewayConfig();
  if (gw.activeMode === "paymongo") {
    return sendJson(res, 503, {
      error: "PayMongo checkout mode is active. Use /api/checkout for online payments.",
    });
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

  const validated = validateBookingBody(parsed.data, { allowCard: false });
  if (!validated.ok) {
    return sendJson(res, 400, { error: validated.error });
  }

  try {
    const accountClaims = verifyAccountSessionClaims(req);
    let accountId: string | null = null;
    if (accountClaims) {
      const signedInAccount = await verifyAccountSessionAgainstStore(accountClaims.accountId, accountClaims.pwEpoch);
      if (!signedInAccount) {
        res.setHeader("Set-Cookie", clearAccountSessionCookie(req));
        return sendJson(res, 401, { error: "Your account session expired. Sign in again before submitting payment." });
      }
      if (signedInAccount.email.trim().toLowerCase() !== validated.value.email.trim().toLowerCase()) {
        return sendJson(res, 403, {
          error: `Booking email must match your signed-in FA Zone account (${signedInAccount.email}).`,
        });
      }
      accountId = signedInAccount.id;
    }

    const created = await createBookingRecord(validated.value, "manual", accountId);
    if (!created.ok) {
      return sendJson(res, created.status, { error: created.error });
    }
    await sendBookingCreatedEmails(created.booking).catch(() => {});
    return sendJson(res, 201, {
      booking: toBookingPassSummary(created.booking),
      ticketToken: createTicketViewToken(created.booking.bookingNumber),
    });
  } catch (err) {
    if (err instanceof DatabaseConfigurationError) {
      return sendJson(res, 503, { error: err.message });
    }
    return sendJson(res, 500, { error: "Booking service failed without charging. Try again." });
  }
}
