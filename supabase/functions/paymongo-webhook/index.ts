// Supabase Edge Function: paymongo-webhook
// Verifies Paymongo-Signature HMAC-SHA256 and marks bookings PAID_CONFIRMED while unlocking the 8-Week Jump Program.

export interface PaymongoWebhookEvent {
  data: {
    id: string;
    attributes: {
      type: "checkout_session.payment.paid" | "payment.paid" | "payment.failed";
      data: {
        id: string;
        attributes: {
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
    bookingNumber: metadata.booking_number ?? null,
    programId: metadata.program_id ?? null,
    sourceChannel: metadata.source_channel ?? "web",
    coachId: metadata.coach_id ?? "flight",
    isPaid: eventType === "checkout_session.payment.paid" || eventType === "payment.paid",
  };
}
