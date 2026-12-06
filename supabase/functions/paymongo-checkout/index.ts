// Supabase Edge Function Reference: paymongo-checkout (v2 API)
// Active production endpoints run on Vercel Serverless Functions in `api/checkout.ts` and `api/_lib/paymongo.ts`.
// Supports 0% fee on QR Ph, GCash, Maya, and DOB, plus card gateway fee when enabled.

export interface CheckoutRequestPayload {
  bookingNumber: string;
  programId: string;
  programName: string;
  baseAmountCentavos: number;
  feeAmountCentavos: number;
  paymentMethod: "qrph" | "dob" | "maya" | "gcash" | "card";
  athleteName: string;
  athleteEmail: string;
  athletePhone: string;
  sourceChannel: string;
  coachId: string;
  successUrl: string;
  cancelUrl: string;
}

const RAIL_MAP: Record<CheckoutRequestPayload["paymentMethod"], string[]> = {
  qrph: ["qrph"],
  dob: ["dob"],
  maya: ["paymaya"],
  gcash: ["gcash"],
  card: ["card"],
};

export async function createPaymongoCheckoutSession(
  payload: CheckoutRequestPayload,
  paymongoSecretKey: string
) {
  const lineItems = [
    {
      currency: "PHP",
      amount: payload.baseAmountCentavos,
      name: `FA Zone: ${payload.programName}`,
      quantity: 1,
    },
  ];

  if (payload.feeAmountCentavos > 0) {
    lineItems.push({
      currency: "PHP",
      amount: payload.feeAmountCentavos,
      name: "Card Processing Fee (0% fee on QR Ph, GCash, Maya & DOB)",
      quantity: 1,
    });
  }

  const response = await fetch("https://api.paymongo.com/v2/checkout_sessions", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Basic ${btoa(`${paymongoSecretKey}:`)}`,
    },
    body: JSON.stringify({
      data: {
        attributes: {
          billing: {
            name: payload.athleteName,
            email: payload.athleteEmail,
            phone: payload.athletePhone,
          },
          send_email_receipt: true,
          show_description: true,
          show_line_items: true,
          description: `FA Zone Booking ${payload.bookingNumber} (${payload.programName})`,
          reference_number: payload.bookingNumber,
          line_items: lineItems,
          payment_method_types: RAIL_MAP[payload.paymentMethod] ?? ["qrph"],
          success_url: payload.successUrl,
          cancel_url: payload.cancelUrl,
          metadata: {
            booking_number: payload.bookingNumber,
            program_id: payload.programId,
            source_channel: payload.sourceChannel,
            coach_id: payload.coachId,
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`PayMongo Checkout Error (${response.status}): ${errText}`);
  }

  return response.json();
}
