import {
  getClientIp,
  readJsonBody,
  sendJson,
  verifySameOriginRequest,
  type ApiRequest,
  type ApiResponse,
} from "./_lib/http.js";
import {
  createPaymongoV2CheckoutSession,
  getPaymentGatewayConfig,
  type PaymongoMethod,
} from "./_lib/paymongo.js";
import {
  checkRateLimit,
  clearAccountSessionCookie,
  createTicketViewToken,
  validateBookingBody,
  verifyAccountSessionClaims,
  verifyBotGuard,
} from "./_lib/security.js";
import {
  attachPaymongoCheckout,
  createBookingRecord,
  DatabaseConfigurationError,
  isBookingEntitled,
  markBookingExpiredOrCancelled,
  verifyAccountSessionAgainstStore,
  type BookingRecord,
} from "./_lib/store.js";

function toBookingPassSummary(booking: BookingRecord, checkoutSessionId: string) {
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
    paymongoCheckoutId: checkoutSessionId,
    portalEntitled: isBookingEntitled(booking),
  };
}

function resolveAppBaseUrl(req: ApiRequest): { ok: true; url: string } | { ok: false; error: string } {
  const configured = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  if (configured) {
    if (!/^https?:\/\/[^/]+$/i.test(configured)) {
      return { ok: false, error: "APP_BASE_URL is invalid." };
    }
    if (process.env.VERCEL === "1" && !configured.startsWith("https://")) {
      return { ok: false, error: "APP_BASE_URL must use https:// in production." };
    }
    return { ok: true, url: configured };
  }

  const rawHost = typeof req.headers.host === "string" ? req.headers.host.trim() : "";
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost);
  if (isLocal) {
    return { ok: true, url: `http://${rawHost}` };
  }
  if (/^[a-zA-Z0-9-]+\.vercel\.app$/i.test(rawHost)) {
    return { ok: true, url: `https://${rawHost}` };
  }
  return {
    ok: false,
    error: "APP_BASE_URL must be configured before starting PayMongo checkout.",
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return sendJson(res, 403, { error: originCheck.error });
  }

  const gw = getPaymentGatewayConfig();
  if (gw.activeMode !== "paymongo") {
    return sendJson(res, 503, {
      error: "PayMongo online checkout is inactive. Use QR Ph, GCash, Maya, or Bank Transfer.",
    });
  }

  const baseUrlRes = resolveAppBaseUrl(req);
  if (!baseUrlRes.ok) {
    return sendJson(res, 500, { error: baseUrlRes.error });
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

  const validated = validateBookingBody(parsed.data, { skipPaymentReference: true, allowCard: true });
  if (!validated.ok) {
    return sendJson(res, 400, { error: validated.error });
  }

  let createdBookingNumber: string | null = null;
  try {
    const accountClaims = verifyAccountSessionClaims(req);
    let accountId: string | null = null;
    if (accountClaims) {
      const signedInAccount = await verifyAccountSessionAgainstStore(accountClaims.accountId, accountClaims.pwEpoch);
      if (!signedInAccount) {
        res.setHeader("Set-Cookie", clearAccountSessionCookie(req));
        return sendJson(res, 401, { error: "Your account session expired. Sign in again before starting checkout." });
      }
      if (signedInAccount.email.trim().toLowerCase() !== validated.value.email.trim().toLowerCase()) {
        return sendJson(res, 403, {
          error: `Checkout email must match your signed-in FA Zone account (${signedInAccount.email}).`,
        });
      }
      accountId = signedInAccount.id;
    }

    const created = await createBookingRecord(validated.value, "paymongo", accountId);
    if (!created.ok) {
      return sendJson(res, created.status, { error: created.error });
    }

    const booking = created.booking;
    createdBookingNumber = booking.bookingNumber;

    const ticketToken = createTicketViewToken(booking.bookingNumber);
    const baseUrl = baseUrlRes.url;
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
      booking: toBookingPassSummary(booking, session.checkoutSessionId),
      ticketToken,
      checkoutSessionId: session.checkoutSessionId,
      checkoutUrl: session.checkoutUrl,
    });
  } catch (err) {
    if (createdBookingNumber) {
      await markBookingExpiredOrCancelled(createdBookingNumber, null, "EXPIRED").catch(() => {});
    }
    if (err instanceof DatabaseConfigurationError) {
      return sendJson(res, 503, { error: err.message });
    }
    const msg = err instanceof Error ? err.message : "Could not initialize PayMongo Checkout.";
    return sendJson(res, 502, {
      error: msg.includes("PayMongo Checkout error")
        ? msg
        : "Could not start PayMongo checkout session without charging. Try again.",
    });
  }
}
