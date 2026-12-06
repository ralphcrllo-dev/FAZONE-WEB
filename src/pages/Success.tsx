import { useCallback, useEffect, useState } from "react";
import { Icon } from "../components/Icons";
import { BUSINESS, getCoachById, MESSENGER_URL } from "../config";
import {
  DEFAULT_PAY_METHOD,
  DEFAULT_SOURCE_CHANNEL,
  type BookingState,
  getProgram,
  isCourtRentalMode,
  longDate,
  PAY_METHODS,
  peso,
  SOURCE_CHANNELS,
} from "../data";
import { type BookingPassSummary, fetchTicketStatus } from "../lib/api";
import { parseHashParams, type Route } from "../router";
import { useSessionStore } from "../store";

export default function Success({ booking, go }: { booking: BookingState; go: (r: Route, q?: string) => void }) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [serverPass, setServerPass] = useState<BookingPassSummary | null>(null);
  const [checkingGateway, setCheckingGateway] = useState(false);
  const { lastTicket } = useSessionStore();
  const params = parseHashParams();
  const ticketToken = params.token?.trim() || "";
  const bookingParam = params.booking?.trim().toUpperCase() || "";

  const refreshPassStatus = useCallback(async () => {
    if (!bookingParam || !ticketToken) return null;
    setCheckingGateway(true);
    try {
      const res = await fetchTicketStatus(bookingParam, ticketToken);
      setServerPass(res.pass);
      return res.pass;
    } catch {
      return null;
    } finally {
      setCheckingGateway(false);
    }
  }, [bookingParam, ticketToken]);

  useEffect(() => {
    if (!bookingParam || !ticketToken) return;
    let active = true;
    let pollTimer: number | undefined;
    let attempts = 0;

    const poll = async () => {
      const pass = await refreshPassStatus();
      if (!active) return;
      attempts += 1;
      if (pass?.status === "PENDING_PAYMENT" && attempts < 8) {
        pollTimer = window.setTimeout(poll, 2500);
      }
    };

    void poll();
    return () => {
      active = false;
      if (pollTimer !== undefined) window.clearTimeout(pollTimer);
    };
  }, [bookingParam, ticketToken, refreshPassStatus]);

  // Support browser refresh via signed query pass OR session-stored ticket matching ?booking=
  const activeTicket =
    lastTicket && (!bookingParam || lastTicket.bookingNumber.toUpperCase() === bookingParam)
      ? lastTicket
      : null;

  const displayProgram = getProgram(serverPass?.programId ?? activeTicket?.programId ?? booking.programId);
  const displayBookingNumber = serverPass?.bookingNumber ?? activeTicket?.bookingNumber ?? booking.bookingNumber;
  const displayDate = serverPass?.date ?? activeTicket?.date ?? booking.date;
  const displayTime = serverPass?.time ?? activeTicket?.time ?? booking.time;
  const displayTotalPhp = serverPass?.totalAmountPhp ?? activeTicket?.totalAmountPhp ?? displayProgram?.price ?? 0;
  const displayMethodId = serverPass?.paymentMethod ?? activeTicket?.paymentMethod ?? booking.method ?? "qrph";
  const displayCoachId = serverPass?.coachId ?? activeTicket?.coachId ?? booking.athlete.coachId;
  const displayAthleteName = serverPass?.athleteName ?? activeTicket?.athleteName ?? booking.athlete.fullName;
  const displayAge = serverPass
    ? String(serverPass.age)
    : activeTicket
      ? String(activeTicket.age)
      : booking.athlete.age;
  const displaySport = serverPass?.sport ?? activeTicket?.sport ?? booking.athlete.sport;
  const displayTakeoff = serverPass?.takeoffStyle ?? activeTicket?.takeoffStyle ?? booking.athlete.takeoffStyle;
  const displaySourceId = serverPass?.sourceChannel ?? activeTicket?.sourceChannel ?? booking.athlete.sourceChannel;
  const displayHandle = serverPass?.socialHandle ?? activeTicket?.socialHandle ?? booking.athlete.socialHandle;
  const displayPaymentRef = serverPass?.paymentReference ?? activeTicket?.paymentReference ?? booking.paymentReference;
  const displayStatus =
    serverPass?.status ??
    activeTicket?.status ??
    (displayMethodId === "cash" ? "CASH_HOLD" : params.gateway === "paymongo" ? "PENDING_PAYMENT" : "PENDING_VERIFICATION");

  if (!displayProgram || !displayDate || !displayTime || !displayBookingNumber) {
    return (
      <div className="flow">
        <div className="flow-inner empty-state">
          <h1 className="flow-title" style={{ textTransform: "none", letterSpacing: "-0.025em" }}>
            No booking ticket in this session
          </h1>
          <p className="flow-sub">
            Reserve a session or open the Athlete Portal using your ticket code and email or mobile last 4 digits.
          </p>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", justifyContent: "center" }}>
            <button type="button" className="fa-btn fa-btn--primary" onClick={() => go("book")}>
              Book session
            </button>
            <button type="button" className="fa-btn fa-btn--ghost" onClick={() => go("dashboard")}>
              Athlete Portal lookup
            </button>
          </div>
        </div>
      </div>
    );
  }

  const paidOnSite = displayStatus === "CASH_HOLD";
  const isConfirmed = displayStatus === "PAID_CONFIRMED" || displayStatus === "CHECKED_IN";
  const isGatewayPending = displayStatus === "PENDING_PAYMENT";
  const isReleased = displayStatus === "EXPIRED" || displayStatus === "CANCELLED";
  const isCourtRental = isCourtRentalMode(displayProgram.mode);
  const assignedCoach = getCoachById(displayCoachId || displayProgram.defaultCoachId);
  const sourceChannel = SOURCE_CHANNELS.find((c) => c.id === displaySourceId) ?? DEFAULT_SOURCE_CHANNEL;
  const payMethod = PAY_METHODS.find((m) => m.id === displayMethodId) ?? DEFAULT_PAY_METHOD;

  const copyTicketNumber = () => {
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(displayBookingNumber)
      .then(() => {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
      })
      .catch(() => {});
  };

  return (
    <div className="flow success">
      <div className="flow-inner">
        <div className="success-badge" aria-hidden="true">
          <Icon name={isConfirmed ? "check" : isReleased ? "close" : "clock"} size={32} />
        </div>

        <p className="eyebrow" style={{ color: isReleased ? "#f59e0b" : "var(--fa-green)", fontWeight: 600 }}>
          {paidOnSite
            ? "Front desk cash hold reserved"
            : isConfirmed
              ? "Payment verified"
              : isGatewayPending
                ? "Awaiting PayMongo payment confirmation"
                : isReleased
                  ? "Checkout hold expired or cancelled"
                  : "Booking received · Pending payment verification"}
        </p>

        <h1
          className="flow-title"
          style={{
            textTransform: "none",
            fontSize: "clamp(1.85rem, 4.2vw, 2.65rem)",
            letterSpacing: "-0.03em",
          }}
        >
          {paidOnSite
            ? "Court slot reserved"
            : isConfirmed
              ? "Booking confirmed"
              : isGatewayPending
                ? "Checkout payment pending"
                : isReleased
                  ? "Slot hold released"
                  : "Reservation locked"}
        </h1>
        <p className="flow-sub">
          {paidOnSite
            ? `Your North Caloocan slot${isCourtRental ? "" : ` with ${assignedCoach.name}`} is held. Pay at the front desk 15 minutes before start.`
            : isConfirmed
              ? `Payment verified. Your ${isCourtRental ? "Thunderbird court rental" : `session with ${assignedCoach.name} and Athlete Portal access`} ${isCourtRental ? "is" : "are"} active.`
              : isGatewayPending
                ? "PayMongo is finishing confirmation for your payment. Stay on this page for a few seconds or refresh status below."
                : isReleased
                  ? "This reservation expired before payment cleared and the court slot reopened. Book another slot when ready."
                  : `We saved your reservation and reference number (${displayPaymentRef}). Message your receipt screenshot on Messenger to speed up verification.`}
        </p>

        <div className="ticket" style={{ border: "1px solid var(--fa-border)" }}>
          <div
            className="ticket-number"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
            }}
          >
            <div style={{ display: "grid", gap: "0.35rem" }}>
              <span>
                {isCourtRental
                  ? "FA Zone court pass code (present at Thunderbird gate)"
                  : "FA Zone booking code (save this to unlock your Athlete Portal)"}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                <strong style={{ fontFamily: "var(--fa-mono)", fontVariantNumeric: "tabular-nums" }}>
                  {displayBookingNumber}
                </strong>
                <button
                  type="button"
                  onClick={copyTicketNumber}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.35rem",
                    padding: "0.3rem 0.65rem",
                    borderRadius: "var(--corner-sm)",
                    border: "1px solid var(--fa-border)",
                    background: "var(--fa-black)",
                    color: "var(--fa-text-secondary)",
                    fontSize: "0.75rem",
                    cursor: "pointer",
                  }}
                >
                  <Icon name="copy" size={14} />
                  {copiedCode ? "Copied" : "Copy code"}
                </button>
              </div>
              {displayPaymentRef && (
                <small style={{ color: "var(--fa-text-muted)", fontFamily: "var(--fa-mono)", fontSize: "0.78rem" }}>
                  Payment ref: {displayPaymentRef}
                </small>
              )}
            </div>
          </div>

          <dl className="ticket-grid" style={{ fontVariantNumeric: "tabular-nums" }}>
            <div>
              <dt>Schedule</dt>
              <dd>
                {displayProgram.mode === "DIGITAL_PROGRAM" ? "Online Self-Paced" : longDate(displayDate)}
                <br />
                {displayTime} · {displayProgram.duration}
              </dd>
            </div>
            <div>
              <dt>{isCourtRental ? "Court rental" : "Program"}</dt>
              <dd>
                {displayProgram.name}
                <br />
                <small>{displayProgram.benefit}</small>
              </dd>
            </div>
            <div>
              <dt>{isCourtRental ? "Facility court" : "Assigned coach"}</dt>
              <dd>
                <strong>{isCourtRental ? "Thunderbird Multi-Sport Court" : assignedCoach.name}</strong>
                <br />
                <small>{isCourtRental ? "Exclusive hour locked on schedule" : assignedCoach.role}</small>
              </dd>
            </div>
            <div>
              <dt>{paidOnSite ? "Amount due on site" : "Total amount"}</dt>
              <dd>
                <strong style={{ color: "var(--fa-green)", fontSize: "1.15rem", fontFamily: "var(--fa-mono)" }}>
                  {peso(displayTotalPhp)}
                </strong>
                <br />
                <small>{payMethod.name}</small>
              </dd>
            </div>
            <div>
              <dt>{isCourtRental ? "Lead renter" : "Athlete profile"}</dt>
              <dd>
                {displayAthleteName}, Age {displayAge}
                <br />
                <small>
                  {isCourtRental ? displayProgram.duration : `${displaySport} · ${displayTakeoff}`}
                </small>
              </dd>
            </div>
            <div>
              <dt>Intake channel</dt>
              <dd>
                {sourceChannel.label}
                <br />
                <small>{displayHandle || "Direct web booking"}</small>
              </dd>
            </div>
          </dl>

          <p className="ticket-note">
            Facility: {BUSINESS.addressOneLine}. For court sessions, bring court shoes and water 15 minutes prior.
          </p>
        </div>

        <div className="success-actions">
          {isGatewayPending && ticketToken && (
            <button
              type="button"
              className="fa-btn fa-btn--primary cta-button"
              disabled={checkingGateway}
              onClick={() => void refreshPassStatus()}
            >
              {checkingGateway ? "Checking payment..." : "Refresh payment status"}
            </button>
          )}
          {!paidOnSite && !isConfirmed && !isGatewayPending && !isReleased && (
            <a
              className="fa-btn fa-btn--primary cta-button"
              href={MESSENGER_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="messenger" size={18} /> Send Proof on Messenger
            </a>
          )}
          {isReleased ? (
            <button type="button" className="fa-btn fa-btn--primary cta-button" onClick={() => go("book")}>
              Book a new slot
            </button>
          ) : (
            <button
              type="button"
              className={!paidOnSite && !isConfirmed ? "fa-btn fa-btn--ghost" : "fa-btn fa-btn--primary cta-button"}
              onClick={() => go("dashboard")}
            >
              {isCourtRental ? "Open Court Pass & Portal" : "Open Athlete Portal"}
            </button>
          )}
          <button type="button" className="fa-btn fa-btn--ghost" onClick={() => go("home")}>
            Return home
          </button>
        </div>
      </div>
    </div>
  );
}
