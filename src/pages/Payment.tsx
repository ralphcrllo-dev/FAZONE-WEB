import { useEffect, useState } from "react";
import { BOOKING_CODE_REGEX } from "../../shared/catalog";
import { Icon, type IconName } from "../components/Icons";
import TurnstileWidget from "../components/TurnstileWidget";
import { getManualTransferDetails, MESSENGER_URL, QR_CONFIG } from "../config";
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
import {
  createBookingOnServer,
  createPaymongoCheckoutOnServer,
  fetchHealthStatus,
} from "../lib/api";
import { parseHashParams, type Route } from "../router";
import { saveOwnSessionTicket } from "../store";

const METHOD_BADGES: Record<PayMethodId, { text: string; bg: string; fg: string }> = {
  qrph: { text: "QR", bg: "#22c55e", fg: "#05130a" },
  dob: { text: "BANK", bg: "#b91c1c", fg: "#ffffff" },
  maya: { text: "M", bg: "#16a34a", fg: "#ffffff" },
  gcash: { text: "G", bg: "#007dfe", fg: "#ffffff" },
  card: { text: "CC", bg: "#1d4ed8", fg: "#ffffff" },
  cash: { text: "ONL", bg: "#22c55e", fg: "#05130a" },
};

function isTrustedPaymongoCheckoutUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return parsed.hostname === "paymongo.com" || parsed.hostname.endsWith(".paymongo.com");
  } catch {
    return false;
  }
}

export default function Payment({
  booking,
  update,
  go,
}: {
  booking: BookingState;
  update: (p: Partial<BookingState>) => void;
  setStep?: (s: number) => void;
  go: (r: Route, q?: string) => void;
}) {
  const [formStartedAt] = useState(() => Date.now());
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [processing, setProcessing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [qrImageMissing, setQrImageMissing] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [paymentMode, setPaymentMode] = useState<"manual" | "paymongo">(
    import.meta.env.VITE_PAYMENT_MODE?.trim().toLowerCase() === "paymongo" ? "paymongo" : "manual"
  );

  const hashParams = parseHashParams();
  const rawCancelled = hashParams.cancelled?.trim().toUpperCase() || "";
  const cancelledCode = BOOKING_CODE_REGEX.test(rawCancelled) ? rawCancelled : "";

  useEffect(() => {
    let active = true;
    fetchHealthStatus()
      .then((health) => {
        if (active && health?.paymentMode) {
          setPaymentMode(health.paymentMode);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const program = getProgram(booking.programId);
  const isDigitalOnly = program?.mode === "DIGITAL_PROGRAM";
  const isCourtRental = isCourtRentalMode(program?.mode);

  // Cash hold is disabled across all offerings (100% online payment).
  // In manual mode, athletes pay through a single static QR Ph / InstaPay card (no method selector needed).
  const isPaymongoOnline = paymentMode === "paymongo";
  const availableMethods = PAY_METHODS.filter(
    (m) => m.id !== "cash" && !(paymentMode !== "paymongo" && m.id === "card")
  );
  const activeMethodId: PayMethodId = !isPaymongoOnline
    ? "qrph"
    : booking.method && availableMethods.some((m) => m.id === booking.method)
      ? booking.method
      : "qrph";

  const method = availableMethods.find((m) => m.id === activeMethodId) ?? availableMethods[0] ?? DEFAULT_PAY_METHOD;
  const fees = getFees(booking.programId, method.id);
  const coachName = getAssignedCoachName(booking.athlete.coachId, booking.programId);
  const sourceChannel =
    SOURCE_CHANNELS.find((c) => c.id === booking.athlete.sourceChannel) ?? DEFAULT_SOURCE_CHANNEL;

  useEffect(() => {
    if (!isPaymongoOnline) {
      if (booking.method !== "qrph") {
        update({ method: "qrph" });
      }
      return;
    }
    if (
      !booking.method ||
      booking.method === "cash" ||
      (paymentMode !== "paymongo" && booking.method === "card")
    ) {
      update({ method: "qrph" });
    }
  }, [booking.method, isPaymongoOnline, paymentMode, update]);

  // Require completed booking, profile, and affirmative RA 10173 + waiver consent before checkout
  const ageNum = Number(booking.athlete.age);
  const guardianOk =
    Number.isFinite(ageNum) &&
    (ageNum >= 18 ||
      (booking.athlete.guardianConsent &&
        booking.athlete.guardianName.trim().length >= 2 &&
        booking.athlete.guardianPhone.trim().length >= 10));

  const hasCompleteAthlete =
    booking.athlete.fullName.trim().length >= 2 &&
    booking.athlete.email.trim().length >= 5 &&
    booking.athlete.phone.trim().length >= 10 &&
    booking.athlete.privacyConsent === true &&
    guardianOk &&
    (isCourtRental || (booking.athlete.height.trim().length > 0 && booking.athlete.weight.trim().length > 0));

  if (!program || !booking.date || !booking.time || !hasCompleteAthlete) {
    return (
      <div className="flow">
        <div className="flow-inner empty-state">
          <h1 className="flow-title" style={{ textTransform: "none", letterSpacing: "-0.025em" }}>
            Complete your enrollment details first
          </h1>
          <p className="flow-sub">
            Confirm your athlete email, height, weight, and RA 10173 privacy agreement before paying for your FA Zone Jump Performance System pass.
          </p>
          <button
            type="button"
            className="fa-btn fa-btn--primary"
            onClick={() => {
              go("enroll");
            }}
          >
            Return to enrollment
          </button>
        </div>
      </div>
    );
  }

  const transferDetails =
    !isPaymongoOnline && method.id !== "card" && method.id !== "cash"
      ? getManualTransferDetails(method.id)
      : null;

  const ctaLabel = isPaymongoOnline
    ? `Proceed to ${method.name} Checkout · ${peso(fees.total)}`
    : `Submit booking & payment reference · ${peso(fees.total)}`;

  const copyAccountNumber = (val: string) => {
    if (!navigator.clipboard || !val) return;
    navigator.clipboard
      .writeText(val)
      .then(() => {
        setCopiedAccount(true);
        window.setTimeout(() => setCopiedAccount(false), 1800);
      })
      .catch(() => {});
  };

  const submitCheckout = async () => {
    if (processing) return;
    setSubmitError(null);

    if (!isPaymongoOnline && booking.paymentReference.trim().length < 6) {
      setSubmitError(
        "Enter the payment Reference Number from your QR Ph, GCash, Maya, or bank transfer receipt (at least 6 characters)."
      );
      return;
    }

    setProcessing(true);
    try {
      const basePayload = {
        programId: program.id,
        date: booking.date,
        time: booking.time,
        coachId: isCourtRental ? program.defaultCoachId : booking.athlete.coachId || program.defaultCoachId,
        method: method.id,
        fullName: booking.athlete.fullName.trim(),
        age: Number(booking.athlete.age),
        guardianConsent: booking.athlete.guardianConsent,
        guardianName: ageNum < 18 ? booking.athlete.guardianName.trim() : "",
        guardianPhone: ageNum < 18 ? booking.athlete.guardianPhone.trim() : "",
        privacyConsent: booking.athlete.privacyConsent,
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
      };

      if (isPaymongoOnline) {
        const res = await createPaymongoCheckoutOnServer({
          ...basePayload,
          paymentReference: "",
        });
        if (!isTrustedPaymongoCheckoutUrl(res.checkoutUrl)) {
          throw new Error("Blocked invalid checkout redirect URL.");
        }
        saveOwnSessionTicket(res.booking);
        update({ bookingNumber: res.booking.bookingNumber, method: res.booking.paymentMethod });
        window.location.assign(res.checkoutUrl);
        return;
      }

      const { booking: created, ticketToken } = await createBookingOnServer({
        ...basePayload,
        paymentReference: booking.paymentReference.trim(),
      });

      saveOwnSessionTicket(created);
      update({ bookingNumber: created.bookingNumber, method: created.paymentMethod });
      const q = [`booking=${encodeURIComponent(created.bookingNumber)}`];
      if (ticketToken) q.push(`token=${encodeURIComponent(ticketToken)}`);
      go("success", q.join("&"));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not complete your booking right now.");
    } finally {
      setProcessing(false);
    }
  };

  const hasQrImage = Boolean(transferDetails?.imagePath) && !qrImageMissing;

  return (
    <div className="flow" style={{ maxWidth: "68rem" }}>
      <div className="flow-inner">
        <button
          type="button"
          className="flow-back"
          style={{ marginBottom: "0.75rem" }}
          onClick={() => {
            go("enroll");
          }}
        >
          <Icon name="back" size={18} />
          Back to enrollment details
        </button>

        <div className="flow-head">
          <h1
            className="flow-title"
            style={{ textTransform: "none", fontSize: "clamp(1.65rem, 3.2vw, 2.3rem)", letterSpacing: "-0.025em" }}
          >
            Online Checkout &amp; Payment Verification
          </h1>
          <p className="flow-sub" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
            <Icon name="shield" size={16} />
            {paymentMode === "paymongo"
              ? "Verified PayMongo Checkout · Zero gateway surcharge on QR Ph, GCash, Maya, and Philippine bank transfers."
              : "Scan once via GCash, Maya, BPI, UnionBank, BDO, or GoTyme · Zero transfer surcharge."}
          </p>
        </div>

        {cancelledCode && (
          <div
            role="status"
            style={{
              marginBottom: "1.15rem",
              padding: "0.9rem 1.05rem",
              borderRadius: "var(--fa-radius-card)",
              border: "1px solid rgba(245, 158, 11, 0.55)",
              background: "rgba(245, 158, 11, 0.08)",
              color: "#fbbf24",
              fontSize: "0.88rem",
            }}
          >
            Checkout for reservation <strong>{cancelledCode}</strong> exited before completion. Choose an online method and try again when ready.
          </div>
        )}

        <div className="pay-layout">
          <div className="pay-col">
            {isPaymongoOnline && (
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
                      className={`pay-method${isSelected ? " is-selected" : ""}`}
                      onClick={() => {
                        setSubmitError(null);
                        update({ method: m.id });
                      }}
                    >
                      <span
                        className="pay-mark"
                        style={{
                          background: badgeStyle.bg,
                          color: badgeStyle.fg,
                          fontSize: "0.72rem",
                          fontWeight: 700,
                        }}
                        aria-hidden="true"
                      >
                        {badgeStyle.text}
                      </span>
                      <span className="pay-name">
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
            )}

            {isPaymongoOnline ? (
              <div
                aria-live="polite"
                style={{
                  padding: "1.35rem",
                  borderRadius: "var(--fa-radius-card)",
                  border: "1px solid var(--fa-border-strong)",
                  background: "var(--fa-surface)",
                  display: "grid",
                  gap: "0.85rem",
                }}
              >
                <div style={{ display: "grid", gap: "0.25rem" }}>
                  <span style={{ fontSize: "0.75rem", color: "var(--fa-green)", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    PayMongo Hosted Checkout · {peso(fees.total)}
                  </span>
                  <strong style={{ fontSize: "1.02rem" }}>{method.name}</strong>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: "0.88rem", lineHeight: 1.55 }}>
                  Clicking the checkout button creates a 25-minute reservation hold and opens PayMongo Checkout for {method.name}. Your booking pass and Athlete Portal activate once payment clears.
                </p>
              </div>
            ) : (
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
                  <strong style={{ fontSize: "1.02rem" }}>
                    {transferDetails ? transferDetails.channelLabel : method.name}
                  </strong>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 12.75rem), 1fr))",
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
                    {hasQrImage ? (
                      <img
                        src={transferDetails?.imagePath}
                        alt="FA Zone Official QR Ph Merchant Code"
                        onError={() => setQrImageMissing(true)}
                        style={{
                          width: "10.5rem",
                          height: "10.5rem",
                          objectFit: "contain",
                          borderRadius: "0.6rem",
                          background: "#ffffff",
                          padding: "0.45rem",
                        }}
                      />
                    ) : (
                      <Icon name="qr" size={38} />
                    )}

                    <div style={{ display: "grid", gap: "0.35rem", justifyItems: "center", width: "100%" }}>
                      <strong style={{ fontSize: "0.92rem" }}>
                        {transferDetails?.accountName ?? QR_CONFIG.accountName}
                      </strong>
                      {transferDetails?.accountNumber ? (
                        <>
                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "0.45rem" }}>
                            <span
                              style={{
                                fontFamily: "var(--fa-mono)",
                                fontSize: "0.92rem",
                                color: "var(--fa-green)",
                                overflowWrap: "anywhere",
                              }}
                            >
                              {transferDetails.accountNumber}
                            </span>
                            <button
                              type="button"
                              className="fa-btn fa-btn--ghost fa-btn--small"
                              onClick={() => copyAccountNumber(transferDetails.accountNumber)}
                            >
                              <Icon name="copy" size={14} />
                              {copiedAccount ? "Copied" : "Copy number"}
                            </button>
                          </div>
                          {hasQrImage && (
                            <p className="muted" style={{ margin: 0, fontSize: "0.78rem", lineHeight: 1.45 }}>
                              If QR scanning does not work, manually send{" "}
                              <strong style={{ color: "var(--fa-white)" }}>{peso(fees.total)}</strong> to{" "}
                              <strong style={{ color: "var(--fa-white)", fontFamily: "var(--fa-mono)" }}>
                                {transferDetails.accountNumber}
                              </strong>{" "}
                              on GCash, Maya, or any e-wallet.
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="muted" style={{ margin: 0, fontSize: "0.8rem", lineHeight: 1.5 }}>
                          Message our official Messenger page below for the active {transferDetails?.channelLabel || method.name} QR or account details before transferring.
                        </p>
                      )}
                      {(!hasQrImage || !transferDetails?.accountNumber) && (
                        <a
                          href={MESSENGER_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="fa-btn fa-btn--ghost fa-btn--small"
                        >
                          <Icon name={"messenger" as IconName} size={16} /> Request QR / Send Receipt
                        </a>
                      )}
                    </div>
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
                        Coaches verify this unique reference against our statement before unlocking your full training portal.
                      </p>
                    </div>
                  </div>
                </div>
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
              {processing ? (isPaymongoOnline ? "Opening PayMongo..." : "Saving booking...") : ctaLabel}
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
}
