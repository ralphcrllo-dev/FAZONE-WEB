import { createHmac, timingSafeEqual } from "node:crypto";
import type { PayMethodId } from "../../shared/catalog.js";

export type PaymentGatewayMode = "manual" | "paymongo";

export interface PaymentGatewayConfig {
  requestedMode: PaymentGatewayMode;
  activeMode: PaymentGatewayMode;
  configured: boolean;
  isTestMode: boolean;
  webhookConfigured: boolean;
  secretKey: string;
  webhookSecret: string;
}

export function getPaymentGatewayConfig(): PaymentGatewayConfig {
  const rawMode = process.env.PAYMENT_MODE?.trim().toLowerCase();
  const secretKey = process.env.PAYMONGO_SECRET_KEY?.trim() || "";
  const webhookSecret = process.env.PAYMONGO_WEBHOOK_SECRET?.trim() || "";
  const requestedMode: PaymentGatewayMode = rawMode === "paymongo" ? "paymongo" : "manual";
  const configured = secretKey.startsWith("sk_test_") || secretKey.startsWith("sk_live_");
  const activeMode: PaymentGatewayMode = requestedMode === "paymongo" && configured ? "paymongo" : "manual";

  return {
    requestedMode,
    activeMode,
    configured,
    isTestMode: secretKey.startsWith("sk_test_"),
    webhookConfigured: webhookSecret.length >= 12,
    secretKey,
    webhookSecret,
  };
}

export type PaymongoMethod = Exclude<PayMethodId, "cash">;

const RAIL_MAP: Record<PaymongoMethod, string[]> = {
  qrph: ["qrph"],
  gcash: ["gcash"],
  maya: ["paymaya"],
  dob: ["dob"],
  card: ["card"],
};

export interface CreateCheckoutSessionInput {
  bookingNumber: string;
  programId: string;
  programName: string;
  baseAmountCentavos: number;
  feeAmountCentavos: number;
  paymentMethod: PaymongoMethod;
  athleteName: string;
  athleteEmail: string;
  athletePhone: string;
  sourceChannel: string;
  coachId: string;
  successUrl: string;
  cancelUrl: string;
}

export async function createPaymongoV2CheckoutSession(
  input: CreateCheckoutSessionInput,
  secretKey: string
): Promise<{ checkoutSessionId: string; checkoutUrl: string }> {
  const lineItems = [
    {
      currency: "PHP",
      amount: input.baseAmountCentavos,
      name: `FA Zone: ${input.programName}`,
      quantity: 1,
    },
  ];

  if (input.feeAmountCentavos > 0) {
    lineItems.push({
      currency: "PHP",
      amount: input.feeAmountCentavos,
      name: "Card Processing Fee (0% fee on QR Ph, GCash, Maya & DOB)",
      quantity: 1,
    });
  }

  const resp = await fetch("https://api.paymongo.com/v2/checkout_sessions", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
    },
    body: JSON.stringify({
      data: {
        attributes: {
          billing: {
            name: input.athleteName,
            email: input.athleteEmail,
            phone: input.athletePhone,
          },
          send_email_receipt: true,
          show_description: true,
          show_line_items: true,
          description: `FA Zone Booking ${input.bookingNumber} (${input.programName})`,
          reference_number: input.bookingNumber,
          line_items: lineItems,
          payment_method_types: RAIL_MAP[input.paymentMethod] ?? ["qrph"],
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          metadata: {
            booking_number: input.bookingNumber,
            program_id: input.programId,
            source_channel: input.sourceChannel,
            coach_id: input.coachId,
          },
        },
      },
    }),
  });

  if (!resp.ok) {
    const errBody = await resp.text();
    throw new Error(`PayMongo Checkout error (${resp.status}): ${errBody.slice(0, 220)}`);
  }

  const json = (await resp.json()) as {
    data?: {
      id?: string;
      attributes?: {
        checkout_url?: string;
      };
    };
  };

  const checkoutSessionId = json.data?.id || "";
  const checkoutUrl = json.data?.attributes?.checkout_url || "";
  if (!checkoutSessionId || !checkoutUrl) {
    throw new Error("PayMongo Checkout response was missing checkout_url.");
  }
  try {
    const parsedUrl = new URL(checkoutUrl);
    if (parsedUrl.protocol !== "https:" || (!parsedUrl.hostname.endsWith(".paymongo.com") && parsedUrl.hostname !== "paymongo.com")) {
      throw new Error("Unexpected PayMongo checkout domain.");
    }
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : "Invalid PayMongo checkout_url.");
  }

  return { checkoutSessionId, checkoutUrl };
}

export interface PaymongoSessionStatus {
  id: string;
  paid: boolean;
  expired: boolean;
  paymentId: string | null;
  paidAmountCentavos: number | null;
}

export async function fetchPaymongoCheckoutSession(
  checkoutSessionId: string,
  secretKey: string
): Promise<PaymongoSessionStatus | null> {
  const headers = {
    Accept: "application/json",
    Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
  };

  let resp = await fetch(`https://api.paymongo.com/v2/checkout_sessions/${encodeURIComponent(checkoutSessionId)}`, {
    headers,
  });
  if (resp.status === 404) {
    resp = await fetch(`https://api.paymongo.com/v1/checkout_sessions/${encodeURIComponent(checkoutSessionId)}`, {
      headers,
    });
  }
  if (!resp.ok) return null;

  const json = (await resp.json()) as {
    data?: {
      id?: string;
      attributes?: {
        status?: string;
        payments?: {
          id?: string;
          attributes?: {
            status?: string;
            amount?: number;
          };
        }[];
        payment_intent?: {
          attributes?: {
            status?: string;
          };
        };
      };
    };
  };

  const attrs = json.data?.attributes;
  if (!attrs) return null;
  const payments = Array.isArray(attrs.payments) ? attrs.payments : [];
  const paidPayment = payments.find((p) => p.attributes?.status === "paid");
  const intentSucceeded = attrs.payment_intent?.attributes?.status === "succeeded";
  const paid = Boolean(paidPayment || (intentSucceeded && attrs.status === "paid"));

  return {
    id: json.data?.id || checkoutSessionId,
    paid,
    expired: attrs.status === "expired",
    paymentId: paidPayment?.id ?? null,
    paidAmountCentavos:
      typeof paidPayment?.attributes?.amount === "number" ? paidPayment.attributes.amount : null,
  };
}

export interface WebhookSignatureCheck {
  valid: boolean;
  reason?: string;
  timestampSec?: number;
  mode?: "live" | "test";
}

export function verifyPaymongoWebhookSignature(
  rawBody: string,
  signatureHeader: string | string[] | undefined,
  webhookSecret: string,
  secretKey = "",
  nowSec = Math.floor(Date.now() / 1000)
): WebhookSignatureCheck {
  const header = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  if (!header || !webhookSecret) {
    return { valid: false, reason: "Missing signature header or webhook secret." };
  }

  const parsed: Record<string, string> = {};
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k && v) parsed[k] = v;
  }

  const timestampStr = parsed.t;
  const liveSig = parsed.li || "";
  const testSig = parsed.te || "";
  if (!timestampStr || !/^\d+$/.test(timestampStr)) {
    return { valid: false, reason: "Invalid Paymongo-Signature timestamp." };
  }

  const timestampSec = Number(timestampStr);
  if (Math.abs(nowSec - timestampSec) > 300) {
    return { valid: false, reason: "Stale webhook timestamp outside replay window." };
  }

  const isLiveKey = secretKey.startsWith("sk_live_");
  const isTestKey = secretKey.startsWith("sk_test_");
  if (!isLiveKey && !isTestKey) {
    return { valid: false, reason: "PayMongo secret key mode is not configured." };
  }

  const expectedHex = createHmac("sha256", webhookSecret)
    .update(`${timestampStr}.${rawBody}`, "utf8")
    .digest("hex");

  const compareHex = (candidate: string): boolean => {
    if (!candidate || candidate.length !== expectedHex.length) return false;
    try {
      const a = Buffer.from(candidate, "hex");
      const b = Buffer.from(expectedHex, "hex");
      return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
    } catch {
      return false;
    }
  };

  if (isLiveKey) {
    return compareHex(liveSig)
      ? { valid: true, timestampSec, mode: "live" }
      : { valid: false, reason: "Live webhook signature mismatch." };
  }

  if (isTestKey) {
    return compareHex(testSig)
      ? { valid: true, timestampSec, mode: "test" }
      : { valid: false, reason: "Test webhook signature mismatch." };
  }

  if (compareHex(liveSig)) return { valid: true, timestampSec, mode: "live" };
  if (compareHex(testSig)) return { valid: true, timestampSec, mode: "test" };
  return { valid: false, reason: "Webhook signature mismatch." };
}

export interface ParsedPaymongoWebhook {
  eventId: string;
  eventType: string;
  bookingNumber: string | null;
  checkoutSessionId: string | null;
  paymentId: string | null;
  paidAmountCentavos: number | null;
  outcome: "paid" | "expired" | "ignored";
}

export function parsePaymongoWebhookEvent(rawBody: string): ParsedPaymongoWebhook | null {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }

  if (!json || typeof json !== "object") return null;
  const root = json as {
    data?: {
      id?: string;
      type?: string;
      attributes?: {
        type?: string;
        data?: {
          id?: string;
          type?: string;
          attributes?: {
            amount?: number;
            reference_number?: string;
            metadata?: Record<string, unknown>;
            payments?: {
              id?: string;
              attributes?: { amount?: number; status?: string };
            }[];
            line_items?: { amount?: number; quantity?: number }[];
          };
        };
      };
    };
  };

  const eventId = root.data?.id || "";
  const eventType = root.data?.attributes?.type || "";
  const inner = root.data?.attributes?.data;
  const attrs = inner?.attributes;
  if (!eventId || !eventType || !inner || !attrs) return null;

  const metaBooking =
    typeof attrs.metadata?.booking_number === "string" ? attrs.metadata.booking_number : null;
  const bookingNumber = (attrs.reference_number || metaBooking || "").trim().toUpperCase() || null;

  const isCheckoutResource = inner.type === "checkout_session" || (inner.id || "").startsWith("cs_");
  const payments = Array.isArray(attrs.payments) ? attrs.payments : [];
  const firstPaid = payments.find((p) => p.attributes?.status === "paid");

  const checkoutSessionId = isCheckoutResource ? inner.id ?? null : null;
  const paymentId = isCheckoutResource ? firstPaid?.id ?? null : inner.id ?? null;

  let paidAmountCentavos: number | null = null;
  if (typeof firstPaid?.attributes?.amount === "number") {
    paidAmountCentavos = firstPaid.attributes.amount;
  } else if (!isCheckoutResource && typeof attrs.amount === "number") {
    paidAmountCentavos = attrs.amount;
  }

  const outcome =
    eventType === "checkout_session.payment.paid" || eventType === "payment.paid"
      ? "paid"
      : eventType === "checkout_session.expired" || eventType === "payment.failed"
        ? "expired"
        : "ignored";

  return {
    eventId,
    eventType,
    bookingNumber,
    checkoutSessionId,
    paymentId,
    paidAmountCentavos,
    outcome,
  };
}
