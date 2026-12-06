// Supabase Edge Function Reference: paymongo-webhook
// Active production HMAC-SHA256 webhook verification (`t,te,li`) runs in `api/paymongo-webhook.ts` + `api/_lib/paymongo.ts`.
// Marks bookings PAID_CONFIRMED (or EXPIRED) using raw request payload + Paymongo-Signature verification.

export interface PaymongoWebhookEvent {
  data: {
    id: string;
    attributes: {
      type: "checkout_session.payment.paid" | "checkout_session.expired" | "payment.paid" | "payment.failed";
      data: {
        id: string;
        attributes: {
          reference_number?: string;
          payment_method_used?: string;
          metadata?: {
            booking_number?: string;
            program_id?: string;
            source_channel?: string;
            coach_id?: string;
          };
        };
      };
    };
  };
}

export function extractWebhookBookingMetadata(event: PaymongoWebhookEvent) {
  const eventType = event.data.attributes.type;
  const inner = event.data.attributes.data;
  const metadata = inner.attributes.metadata ?? {};
  return {
    eventType,
    checkoutSessionId: inner.id,
    bookingNumber: inner.attributes.reference_number ?? metadata.booking_number ?? null,
    programId: metadata.program_id ?? null,
    sourceChannel: metadata.source_channel ?? "web",
    coachId: metadata.coach_id ?? "flight",
    isPaid: eventType === "checkout_session.payment.paid" || eventType === "payment.paid",
    isExpired: eventType === "checkout_session.expired" || eventType === "payment.failed",
  };
}
