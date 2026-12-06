import { useEffect, useState } from "react";
import { Icon, type IconName } from "../components/Icons";
import TurnstileWidget from "../components/TurnstileWidget";
import { MESSENGER_URL, QR_CONFIG } from "../config";
import {
  type BookingState,
  DEFAULT_PAY_METHOD,
  DEFAULT_SOURCE_CHANNEL,
  getAssignedCoachName,
  getFees,
  getProgram,
  isCourtRentalMode,
  longDate,
  PAY_METHODS,
  type PayMethodId,
  peso,
  SOURCE_CHANNELS,
} from "../data";
import { createBookingOnServer } from "../lib/api";
import type { Route } from "../router";
import { saveOwnSessionTicket } from "../store";

const METHOD_BADGES: Record<PayMethodId, { text: string; bg: string; fg: string }> = {
  qrph: { text: "QR", bg: "#22c55e", fg: "#05130a" },
  dob: { text: "BANK", bg: "#b91c1c", fg: "#ffffff" },
  maya: { text: "M", bg: "#16a34a", fg: "#ffffff" },
  gcash: { text: "G", bg: "#007dfe", fg: "#ffffff" },
  card: { text: "CC", bg: "#1d4ed8", fg: "#ffffff" },
  cash: { text: "CASH", bg: "#f5f5f4", fg: "#111210" },
};

export default function Payment({
  booking,
  update,
  setStep,
  go,
}: {
  booking: BookingState;
  update: (p: Partial<BookingState>) => void;
  setStep: (s: number) => void;
  go: (r: Route, q?: string) => void;
}) {
  const [formStartedAt] = useState(() => Date.now());
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [processing, setProcessing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [qrImageMissing, setQrImageMissing] = useState(false);

  const program = getProgram(booking.programId);
  const isDigitalOnly = program?.mode === "DIGITAL_PROGRAM";
  const isCourtRental = isCourtRentalMode(program?.mode);

  // Available payment methods: disallow cash holds on Digital-only programs
  const availableMethods = PAY_METHODS.filter((m) => !(isDigitalOnly && m.id === "cash"));
  const activeMethodId: PayMethodId =
    booking.method && availableMethods.some((m) => m.id === booking.method)
      ? booking.method
      : "qrph";

  const method = availableMethods.find((m) => m.id === activeMethodId) ?? availableMethods[0] ?? DEFAULT_PAY_METHOD;
  const fees = getFees(booking.programId, method.id);
  const coachName = getAssignedCoachName(booking.athlete.coachId, booking.programId);
  const sourceChannel =
    SOURCE_CHANNELS.find((c) => c.id === booking.athlete.sourceChannel) ?? DEFAULT_SOURCE_CHANNEL;

  useEffect(() => {
    if (!booking.method || (isDigitalOnly && booking.method === "cash")) {
      update({ method: "qrph" });
    }
  }, [booking.method, isDigitalOnly, update]);

  // Require completed booking & profile before checkout (blocks direct URL bypass)
  const hasCompleteAthlete =
    booking.athlete.fullName.trim().length >= 2 &&
    booking.athlete.email.trim().length >= 5 &&
    booking.athlete.phone.trim().length >= 7 &&
    (isCourtRental || (booking.athlete.height.trim().length > 0 && booking.athlete.weight.trim().length > 0));

  if (!program || !booking.date || !booking.time || !hasCompleteAthlete) {
    return (
      <div className="flow">
        <div className="flow-inner empty-state">
          <h1 className="flow-title" style={{ textTransform: "none", letterSpacing: "-0.025em" }}>
            Complete your reservation details first
          </h1>
          <p className="flow-sub">
            Select your program or court rental and enter contact details before proceeding to checkout.
          </p>
          <button
            type="button"
            className="fa-btn fa-btn--primary"
            onClick={() => {
              setStep(program ? 3 : 0);
              go("book");
            }}
          >
            Return to booking
          </button>
        </div>
      </div>
    );
  }

  const isCash = method.id === "cash";
  const ctaLabel = isCash
    ? `Lock front desk cash hold · ${peso(fees.total)}`
    : `Submit booking & payment reference · ${peso(fees.total)}`;

  const submitCheckout = async () => {
    if (processing) return;
    setSubmitError(null);

    if (!isCash && booking.paymentReference.trim().length < 4) {
      setSubmitError("Enter the payment Reference Number from your QR Ph, GCash, Maya, or bank transfer receipt.");
      return;
    }

    setProcessing(true);
    try {
      const { booking: created } = await createBookingOnServer({
        programId: program.id,
        date: booking.date,
        time: booking.time,
        coachId: isCourtRental ? program.defaultCoachId : booking.athlete.coachId || program.defaultCoachId,
        method: method.id,
        paymentReference: isCash ? "CASH_HOLD_FRONT_DESK" : booking.paymentReference.trim(),
        fullName: booking.athlete.fullName.trim(),
        age: Number(booking.athlete.age),
        guardianConsent: booking.athlete.guardianConsent,
        sport: isCourtRental ? program.name : booking.athlete.sport,
        phone: booking.athlete.phone.trim(),
        email: booking.athlete.email.trim(),
        heightCm: isCourtRental ? 0 : Number(booking.athlete.height),
        weightKg: isCourtRental ? 0 : Number(booking.athlete.weight),
        standingReachCm: isCourtRental
          ? 0
          : booking.athlete.standingReach
            ? Number(booking.athlete.standingReach)
            : Math.round(Number(booking.athlete.height) * 1.31),
        currentVerticalIn: isCourtRental ? 0 : booking.athlete.currentVertical ? Number(booking.athlete.currentVertical) : 0,
        rimStatus: isCourtRental ? "Court Rental" : booking.athlete.rimStatus,
        takeoffStyle: isCourtRental ? "Facility Reservation" : booking.athlete.takeoffStyle,
        sourceChannel: booking.athlete.sourceChannel,
        socialHandle: booking.athlete.socialHandle,
        injuryNotes: booking.athlete.injuryNotes,
        _hp: honeypot,
        _startedAt: formStartedAt,
        turnstileToken,
      });

      saveOwnSessionTicket(created, booking.athlete.email.trim());
      update({ bookingNumber: created.bookingNumber, method: created.paymentMethod });
      go("success", `booking=${encodeURIComponent(created.bookingNumber)}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not complete your booking right now.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="flow">
      <div className="flow-inner">
        <button
          type="button"
          className="back-link"
          onClick={() => {
            setStep(4);
            go("book");
          }}
        >
          <Icon name="back" size={18} />
          Back to booking review
        </button>

        <div className="flow-head">
          <h1
            className="flow-title"
            style={{ textTransform: "none", fontSize: "clamp(1.65rem, 3.2vw, 2.3rem)", letterSpacing: "-0.025em" }}
          >
            Checkout &amp; Payment Verification
          </h1>
          <p className="flow-sub" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
            <Icon name="shield" size={16} />
            Zero gateway surcharge on QR Ph, GCash, Maya, and Philippine bank transfers.
          </p>
        </div>

        <div className="pay-grid">
          <div className="pay-col">
            <div className="pay-methods" role="radiogroup" aria-label="Payment method">
              {availableMethods.map((m) => {
                const badgeStyle = METHOD_BADGES[m.id];
                const isSelected = method.id === m.id;
                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    key={m.id}
                    className={`pay-option${isSelected ? " is-selected" : ""}`}
                    onClick={() => {
                      setSubmitError(null);
                      update({ method: m.id });
                    }}
                  >
                    <span
                      style={{
                        width: "2.35rem",
                        height: "2.35rem",
                        borderRadius: "var(--corner-sm)",
                        background: badgeStyle.bg,
                        color: badgeStyle.fg,
                        fontFamily: "var(--fa-display)",
                        fontWeight: 700,
                        fontSize: "0.72rem",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                      }}
                      aria-hidden="true"
                    >
                      {badgeStyle.text}
                    </span>
                    <span>
                      <span style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        <strong>{m.name}</strong>
                        {m.badge && (
                          <em
                            style={{
                              fontStyle: "normal",
                              fontSize: "0.72rem",
                              fontWeight: 600,
                              padding: "0.14rem 0.5rem",
                              borderRadius: "var(--fa-radius-pill)",
                              background: m.recommended ? "var(--fa-green)" : "var(--fa-surface-raised)",
                              color: m.recommended ? "var(--fa-green-ink)" : "var(--fa-text-secondary)",
                            }}
                          >
                            {m.badge}
                          </em>
                        )}
                      </span>
                      <small>{m.hint}</small>
                    </span>
                    <i className="pay-radio" aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            {!isCash ? (
              <div
                aria-live="polite"
                style={{
                  padding: "1.35rem",
                  borderRadius: "var(--fa-radius-card)",
                  border: "1px solid var(--fa-border-strong)",
                  background: "var(--fa-surface)",
                  display: "grid",
                  gap: "1.1rem",
                }}
              >
                <div style={{ display: "grid", gap: "0.25rem" }}>
                  <span style={{ fontSize: "0.75rem", color: "var(--fa-green)", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    Transfer exact amount: {peso(fees.total)}
                  </span>
                  <strong style={{ fontSize: "1.02rem" }}>{method.name}</strong>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 13.5rem), 1fr))",
                    gap: "1rem",
                    alignItems: "start",
                  }}
                >
                  <div
                    style={{
                      padding: "1rem",
                      borderRadius: "var(--fa-radius-card)",
                      background: "var(--fa-surface-raised)",
                      border: "1px solid var(--fa-border)",
                      display: "grid",
                      gap: "0.65rem",
                      justifyItems: "center",
                      textAlign: "center",
                    }}
                  >
                    {!qrImageMissing ? (
                      <img
                        src={QR_CONFIG.imagePath}
                        alt="FA Zone Official QR Ph Merchant Code"
                        onError={() => setQrImageMissing(true)}
                        style={{
                          width: "12rem",
                          height: "12rem",
                          objectFit: "contain",
                          borderRadius: "0.6rem",
                          background: "#ffffff",
                          padding: "0.5rem",
                        }}
                      />
                    ) : (
                      <div style={{ display: "grid", gap: "0.5rem", justifyItems: "center", paddingBlock: "0.6rem" }}>
                        <Icon name="qr" size={38} />
                        <strong style={{ fontSize: "0.95rem" }}>{QR_CONFIG.accountName}</strong>
                        {QR_CONFIG.accountNumber ? (
                          <span style={{ fontFamily: "var(--fa-mono)", fontSize: "0.95rem", color: "var(--fa-green)" }}>
                            {QR_CONFIG.accountNumber}
                          </span>
                        ) : (
                          <p className="muted" style={{ fontSize: "0.82rem", lineHeight: 1.5 }}>
                            Request our active QR Ph / GCash merchant code on Messenger or send a transfer confirmation screenshot right after submitting.
                          </p>
                        )}
                        <a
                          href={MESSENGER_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="fa-btn fa-btn--ghost fa-btn--small"
                        >
                          <Icon name={"messenger" as IconName} size={16} /> Message for QR / Send Proof
                        </a>
                      </div>
                    )}
                  </div>

                  <div style={{ display: "grid", gap: "0.85rem" }}>
                    <ol
                      style={{
                        margin: 0,
                        paddingLeft: "1.1rem",
                        color: "var(--fa-text-secondary)",
                        fontSize: "0.85rem",
                        lineHeight: 1.55,
                        display: "grid",
                        gap: "0.35rem",
                      }}
                    >
                      {method.steps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>

                    <div className="field">
                      <label htmlFor="payment-ref">Payment Reference / Trace Number</label>
                      <input
                        id="payment-ref"
                        type="text"
                        placeholder="e.g. 901234817291"
                        value={booking.paymentReference}
                        onChange={(e) => {
                          setSubmitError(null);
                          update({ paymentReference: e.target.value });
                        }}
                      />
                      <p className="field-hint">
                        Coaches match this reference against our merchant statement before unlocking your full booking pass.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="pay-steps" aria-live="polite">
                <p className="card-kicker">North Caloocan front desk hold rules</p>
                <ol>
                  {method.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              </div>
            )}

            {/* Honeypot invisible field */}
            <div style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" }} aria-hidden="true">
              <label htmlFor="pay-website">Leave empty</label>
              <input id="pay-website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
            </div>

            <TurnstileWidget onToken={setTurnstileToken} />

            {submitError && (
              <p className="field-error" role="alert" style={{ margin: 0 }}>
                {submitError}
              </p>
            )}
          </div>

          <aside className="summary" aria-label="Order summary">
            <h2
              style={{
                margin: "0 0 1rem",
                fontFamily: "var(--fa-display)",
                fontSize: "1.05rem",
                fontWeight: 700,
                letterSpacing: "-0.015em",
              }}
            >
              Order summary
            </h2>
            <dl style={{ fontVariantNumeric: "tabular-nums" }}>
              <div>
                <dt>{isCourtRental ? "Court rental" : "Program"}</dt>
                <dd>{program.name}</dd>
              </div>
              <div>
                <dt>{isCourtRental ? "Facility court" : "Assigned coach"}</dt>
                <dd>{isCourtRental ? "Thunderbird Slab · North Caloocan" : coachName}</dd>
              </div>
              <div>
                <dt>Schedule</dt>
                <dd>
                  {isDigitalOnly ? "Online Portal Access" : longDate(booking.date)}
                  <br />
                  <small style={{ color: "var(--fa-text-muted)" }}>{booking.time}</small>
                </dd>
              </div>
              <div>
                <dt>{isCourtRental ? "Lead renter" : "Athlete"}</dt>
                <dd>
                  {booking.athlete.fullName} (Age {booking.athlete.age})
                  <br />
                  <small style={{ color: "var(--fa-green)" }}>{sourceChannel.shortLabel}</small>
                </dd>
              </div>
              <div className="summary-money">
                <dt>Program fee</dt>
                <dd style={{ fontFamily: "var(--fa-mono)" }}>{peso(fees.training)}</dd>
              </div>
              <div className="summary-money">
                <dt>Transfer surcharge</dt>
                <dd style={{ color: fees.processing === 0 ? "var(--fa-green)" : "var(--fa-white)", fontWeight: 600 }}>
                  {fees.processing === 0 ? "₱0" : peso(fees.processing)}
                </dd>
              </div>
              <div className="summary-total">
                <dt>Total due</dt>
                <dd style={{ fontFamily: "var(--fa-mono)", fontSize: "1.35rem" }}>{peso(fees.total)}</dd>
              </div>
            </dl>
            <button
              type="button"
              className="fa-btn fa-btn--primary fa-btn--block fa-btn--large"
              disabled={processing}
              onClick={submitCheckout}
            >
              {processing ? "Saving booking..." : ctaLabel}
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
}
