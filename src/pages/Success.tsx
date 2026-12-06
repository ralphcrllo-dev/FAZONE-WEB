import { useState } from "react";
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
import { parseHashParams, type Route } from "../router";
import { useSessionStore } from "../store";

export default function Success({ booking, go }: { booking: BookingState; go: (r: Route, q?: string) => void }) {
  const [copiedCode, setCopiedCode] = useState(false);
  const { lastTicket } = useSessionStore();
  const params = parseHashParams();

  // Support browser refresh via session-stored ticket matching ?booking=
  const activeTicket =
    lastTicket && (!params.booking || lastTicket.bookingNumber === params.booking)
      ? lastTicket
      : null;

  const displayProgram = getProgram(activeTicket?.programId ?? booking.programId);
  const displayBookingNumber = activeTicket?.bookingNumber ?? booking.bookingNumber;
  const displayDate = activeTicket?.date ?? booking.date;
  const displayTime = activeTicket?.time ?? booking.time;
  const displayTotalPhp = activeTicket?.totalAmountPhp ?? displayProgram?.price ?? 0;
  const displayMethodId = activeTicket?.paymentMethod ?? booking.method ?? "qrph";
  const displayCoachId = activeTicket?.coachId ?? booking.athlete.coachId;
  const displayAthleteName = activeTicket?.athleteName ?? booking.athlete.fullName;
  const displayAge = activeTicket ? String(activeTicket.age) : booking.athlete.age;
  const displaySport = activeTicket?.sport ?? booking.athlete.sport;
  const displayTakeoff = activeTicket?.takeoffStyle ?? booking.athlete.takeoffStyle;
  const displaySourceId = activeTicket?.sourceChannel ?? booking.athlete.sourceChannel;
  const displayHandle = activeTicket?.socialHandle ?? booking.athlete.socialHandle;
  const displayPaymentRef = activeTicket?.paymentReference ?? booking.paymentReference;
  const displayStatus = activeTicket?.status ?? (displayMethodId === "cash" ? "CASH_HOLD" : "PENDING_VERIFICATION");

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
          <Icon name="check" size={32} />
        </div>

        <p className="eyebrow" style={{ color: "var(--fa-green)", fontWeight: 600 }}>
          {paidOnSite
            ? "Front desk cash hold reserved"
            : isConfirmed
              ? "Payment verified"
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
              : "Reservation locked"}
        </h1>
        <p className="flow-sub">
          {paidOnSite
            ? `Your North Caloocan slot${isCourtRental ? "" : ` with ${assignedCoach.name}`} is held. Pay at the front desk 15 minutes before start.`
            : isConfirmed
              ? `Payment verified. Your ${isCourtRental ? "Thunderbird court rental" : `session with ${assignedCoach.name} and Athlete Portal access`} ${isCourtRental ? "is" : "are"} active.`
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
          {!paidOnSite && !isConfirmed && (
            <a
              className="fa-btn fa-btn--primary cta-button"
              href={MESSENGER_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="messenger" size={18} /> Send Proof on Messenger
            </a>
          )}
          <button
            type="button"
            className={!paidOnSite && !isConfirmed ? "fa-btn fa-btn--ghost" : "fa-btn fa-btn--primary cta-button"}
            onClick={() => go("dashboard")}
          >
            {isCourtRental ? "Open Court Pass & Portal" : "Open Athlete Portal"}
          </button>
          <button type="button" className="fa-btn fa-btn--ghost" onClick={() => go("home")}>
            Return home
          </button>
        </div>
      </div>
    </div>
  );
}
