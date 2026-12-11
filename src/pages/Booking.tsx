import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { MAX_ATHLETE_AGE, MIN_ATHLETE_AGE } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import { COACHES, type CoachId, getCoachById } from "../config";
import {
  BOOKING_PROGRAMS,
  DEFAULT_SOURCE_CHANNEL,
  DIGITAL_SLOT_LABEL,
  SOURCE_CHANNELS,
  SPORTS,
  TIME_SLOTS,
  type AthleteInfo,
  type BookingState,
  type ProgramId,
  type RimStatus,
  type SourceChannelId,
  type TakeoffStyle,
  fromISO,
  getAssignedCoachName,
  getProgram,
  isCourtRentalMode,
  longDate,
  peso,
  toISO,
} from "../data";
import { fetchPublicSlots, type SlotAvailabilityResponse } from "../lib/api";
import type { Route } from "../router";

const STEPS = ["Program", "Date", "Time", "Details", "Confirm"] as const;
const TITLES = [
  "Select your training program or court rental",
  "Pick your court session or rental date",
  "Reserve an open court hour",
  "Complete your profile details",
  "Review and proceed to payment",
] as const;

type ProgramFilter = "all" | "training" | "rentals";

const RIM_STATUS_OPTIONS: RimStatus[] = [
  "Below backboard / net",
  "Touching backboard / 2.24 m women's net",
  "Grazing 3.05 m (10 ft) rim / 2.43 m men's net",
  "Dunking / above-antenna spiker",
];

const TAKEOFF_OPTIONS: TakeoffStyle[] = ["One-Foot Jumper", "Two-Foot Jumper", "Hybrid / Both"];

type Errors = Partial<Record<keyof AthleteInfo, string>>;

function normalizePhDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith("9") && digits.length === 10) return `0${digits}`;
  return digits;
}

function validate(a: AthleteInfo, isCourtRental: boolean): Errors {
  const e: Errors = {};
  if (a.fullName.trim().length < 2) {
    e.fullName = "Enter the contact full name.";
  }
  const age = Number(a.age);
  if (!a.age.trim() || !Number.isInteger(age) || age < MIN_ATHLETE_AGE || age > MAX_ATHLETE_AGE) {
    e.age = `Enter an age between ${MIN_ATHLETE_AGE} and ${MAX_ATHLETE_AGE}.`;
  } else if (age < 18) {
    if (a.guardianName.trim().length < 2) {
      e.guardianName = "Enter Parent or Legal Guardian full name for athletes under 18.";
    }
    if (!/^09\d{9}$/.test(normalizePhDigits(a.guardianPhone))) {
      e.guardianPhone = "Enter a valid 11-digit Philippine mobile number for the parent or guardian.";
    }
    if (!a.guardianConsent) {
      e.guardianConsent = "Participants under 18 require parent or legal guardian consent.";
    }
  }
  if (!/^09\d{9}$/.test(normalizePhDigits(a.phone))) {
    e.phone = "Enter a Philippine mobile number such as 0917 482 1190.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a.email.trim())) {
    e.email = "Enter a valid email address for your booking ticket.";
  }
  if (!a.privacyConsent) {
    e.privacyConsent = "Accept the RA 10173 Privacy Notice and Training Waiver to proceed.";
  }
  if (!isCourtRental) {
    if (!a.sport) {
      e.sport = "Select a primary sport so your coach sets the right load.";
    }
    const h = Number(a.height);
    if (!a.height.trim() || !Number.isFinite(h) || h < 120 || h > 230) {
      e.height = "Enter height in cm between 120 and 230.";
    }
    const w = Number(a.weight);
    if (!a.weight.trim() || !Number.isFinite(w) || w < 35 || w > 180) {
      e.weight = "Enter weight in kg between 35 and 180.";
    }
  }
  return e;
}

function getModeLabel(mode: string): string {
  if (mode === "DIGITAL_PROGRAM") return "Digital program";
  if (mode === "HYBRID_PASS") return "Digital + 4 gym sessions";
  if (mode === "COURT_RENTAL") return "Court rental · Exclusive hour";
  return "In-person 1-on-1 / clinic";
}

function parseSlotMinutes(slot: string): number {
  const match = /^(\d{1,2}):(\d{2})\s(AM|PM)$/.exec(slot.trim());
  if (!match) return 0;
  let hr = Number(match[1]) % 12;
  if (match[3] === "PM") hr += 12;
  return hr * 60 + Number(match[2]);
}

function getManilaClock(): { todayIso: string; minutesNow: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const read = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    todayIso: `${read("year")}-${read("month")}-${read("day")}`,
    minutesNow: Number(read("hour")) * 60 + Number(read("minute")),
  };
}

function Calendar({ value, onPick }: { value: string | null; onPick: (iso: string) => void }) {
  const { todayIso } = getManilaClock();
  const today = useMemo(() => fromISO(todayIso), [todayIso]);
  const [cursor, setCursor] = useState(() => {
    const base = value ? fromISO(value) : today;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const offset = new Date(y, m, 1).getDay();
  const cells = [
    ...Array<null>(offset).fill(null),
    ...Array.from({ length: days }, (_, i) => new Date(y, m, i + 1)),
  ];
  const minMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const maxMonth = new Date(today.getFullYear(), today.getMonth() + 2, 1);

  return (
    <div className="cal">
      <div className="cal-head">
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous month"
          disabled={cursor <= minMonth}
          onClick={() => setCursor(new Date(y, m - 1, 1))}
        >
          <Icon name="back" size={18} />
        </button>
        <strong>{cursor.toLocaleDateString("en-PH", { month: "long", year: "numeric" })}</strong>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next month"
          disabled={cursor >= maxMonth}
          onClick={() => setCursor(new Date(y, m + 1, 1))}
        >
          <Icon name="chevron" size={18} />
        </button>
      </div>
      <div className="cal-grid cal-dow" aria-hidden="true">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="cal-grid">
        {cells.map((d, i) => {
          if (!d) return <span key={i} />;
          const iso = toISO(d);
          const off = d < today || d.getDay() === 0;
          const sel = value === iso;
          return (
            <button
              type="button"
              key={iso}
              disabled={off}
              onClick={() => onPick(iso)}
              className={`cal-day${sel ? " is-selected" : ""}${iso === toISO(today) ? " is-today" : ""}`}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className={`field${error ? " field--error" : ""}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="field-hint">{hint}</p>
      )}
    </div>
  );
}

export default function Booking({
  booking,
  update,
  step,
  setStep,
  go,
}: {
  booking: BookingState;
  update: (p: Partial<BookingState>) => void;
  step: number;
  setStep: (s: number) => void;
  go: (r: Route) => void;
}) {
  const [touched, setTouched] = useState<Partial<Record<keyof AthleteInfo, boolean>>>({});
  const [tried, setTried] = useState(false);
  const [filter, setFilter] = useState<ProgramFilter>("all");
  const [coachLockedByUser, setCoachLockedByUser] = useState(false);
  const [slotsData, setSlotsData] = useState<SlotAvailabilityResponse | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  const program = getProgram(booking.programId);
  const isDigitalOnly = program?.mode === "DIGITAL_PROGRAM";
  const isCourtRental = isCourtRentalMode(program?.mode);
  const assignedCoach = getCoachById(booking.athlete.coachId || program?.defaultCoachId || "flight");
  const activeChannel =
    SOURCE_CHANNELS.find((c) => c.id === booking.athlete.sourceChannel) ?? DEFAULT_SOURCE_CHANNEL;

  const loadSlots = useCallback(async () => {
    if (!booking.date || !booking.programId || isDigitalOnly) return;
    setSlotsLoading(true);
    setSlotsError(null);
    try {
      const res = await fetchPublicSlots(booking.date, booking.programId);
      setSlotsData(res);
    } catch {
      setSlotsData(null);
      setSlotsError("Could not confirm live facility availability. Retry before choosing a time.");
    } finally {
      setSlotsLoading(false);
    }
  }, [booking.date, booking.programId, isDigitalOnly]);

  // Fetch server slot capacities whenever step === 2 and a facility date is picked
  useEffect(() => {
    if (step !== 2 || !booking.date || !booking.programId || isDigitalOnly) {
      return;
    }
    void loadSlots();
  }, [step, booking.date, booking.programId, isDigitalOnly, loadSlots]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [step]);

  const filteredPrograms = useMemo(() => {
    if (filter === "training") {
      return BOOKING_PROGRAMS.filter((p) => p.mode !== "COURT_RENTAL");
    }
    if (filter === "rentals") {
      return BOOKING_PROGRAMS.filter((p) => p.mode === "COURT_RENTAL");
    }
    return BOOKING_PROGRAMS;
  }, [filter]);

  const errors = validate(booking.athlete, isCourtRental);
  const show = (k: keyof AthleteInfo) => (tried || touched[k] ? errors[k] : undefined);

  const setAthlete = <K extends keyof AthleteInfo>(k: K, v: AthleteInfo[K]) =>
    update({ athlete: { ...booking.athlete, [k]: v } });

  const bind = (k: keyof AthleteInfo) => ({
    id: `athlete-${k}`,
    value: String(booking.athlete[k]),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setAthlete(k, e.target.value as AthleteInfo[typeof k]),
    onBlur: () => setTouched((t) => ({ ...t, [k]: true })),
    "aria-invalid": Boolean(show(k)),
  });

  const estimateStandingReach = () => {
    const h = Number(booking.athlete.height) || 175;
    setAthlete("standingReach", String(Math.round(h * 1.31)));
  };

  const selectProgram = (id: ProgramId) => {
    const picked = getProgram(id);
    if (!picked) return;
    const nextPatch: Partial<BookingState> = {
      programId: id,
      athlete: {
        ...booking.athlete,
        coachId: coachLockedByUser ? booking.athlete.coachId : picked.defaultCoachId,
      },
    };
    if (picked.mode === "DIGITAL_PROGRAM") {
      const { todayIso } = getManilaClock();
      nextPatch.date = todayIso;
      nextPatch.time = DIGITAL_SLOT_LABEL;
      nextPatch.method = "qrph";
    } else if (booking.time === DIGITAL_SLOT_LABEL) {
      nextPatch.time = null;
    }
    update(nextPatch);
  };

  const pickCoach = (coachId: CoachId) => {
    setCoachLockedByUser(true);
    setAthlete("coachId", coachId);
  };

  const canContinue =
    (step === 0 && !!booking.programId) ||
    (step === 1 && !!booking.date) ||
    (step === 2 && !!booking.time) ||
    step === 3 ||
    (step === 4 && !!program && !!booking.date && !!booking.time && Object.keys(errors).length === 0);

  const next = () => {
    if (step === 0 && isDigitalOnly) {
      const { todayIso } = getManilaClock();
      update({
        date: todayIso,
        time: DIGITAL_SLOT_LABEL,
        method: booking.method && booking.method !== "cash" ? booking.method : "qrph",
      });
      setStep(3);
      return;
    }
    if (step === 3) {
      setTried(true);
      if (Object.keys(errors).length > 0) return;
      setStep(4);
      return;
    }
    if (step === 4) {
      if (Object.keys(errors).length > 0) {
        setStep(3);
        return;
      }
      go("payment");
      return;
    }
    setStep(step + 1);
  };

  const back = () => {
    if (step === 0) {
      go("home");
      return;
    }
    if (step === 3 && isDigitalOnly) {
      setStep(0);
      return;
    }
    setStep(step - 1);
  };

  const { todayIso, minutesNow } = getManilaClock();
  const ageNum = Number(booking.athlete.age);
  const needsGuardian = Number.isFinite(ageNum) && ageNum > 0 && ageNum < 18;
  const pageTitleText = TITLES[step] ?? TITLES[0];
  const primaryBarLabel =
    step === 4
      ? "Proceed to payment"
      : step === 0 && isDigitalOnly
        ? "Continue to athlete profile"
        : "Continue";

  return (
    <div className="flow">
      <div className="flow-inner">
        <button type="button" className="flow-back" onClick={back}>
          <Icon name="back" size={18} />
          {step === 0 ? "Home" : "Back"}
        </button>

        <ol className="stepper" aria-label="Booking progress">
          {STEPS.map((label, i) => {
            const skippedDigitalStep = isDigitalOnly && (i === 1 || i === 2);
            const state = i < step ? "done" : i === step ? "current" : "todo";
            return (
              <li
                key={label}
                className={`is-${state}`}
                style={skippedDigitalStep ? { opacity: 0.4 } : undefined}
              >
                <span aria-hidden="true">{i < step ? <Icon name="check" size={14} /> : i + 1}</span>
                <em>{label}</em>
              </li>
            );
          })}
        </ol>

        <div className="flow-head">
          <h1
            className="flow-title"
            style={{ textTransform: "none", letterSpacing: "-0.025em", fontSize: "clamp(1.6rem, 3.2vw, 2.25rem)" }}
          >
            {pageTitleText}
          </h1>
          <p className="flow-sub">
            Step {step + 1} of {STEPS.length}
            {program ? ` · ${program.name}` : ""}
          </p>
        </div>

        {/* STEP 0: PROGRAM & COACH */}
        {step === 0 && (
          <div style={{ display: "grid", gap: "1.5rem" }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.75rem" }}>
              <div style={{ display: "inline-flex", flexWrap: "wrap", gap: "0.45rem" }} role="tablist" aria-label="Filter training programs and court rentals">
                {(
                  [
                    { id: "all", label: "All Offerings (7)" },
                    { id: "training", label: "Jump Programs & 1-on-1 (5)" },
                    { id: "rentals", label: "Court Rentals (2)" },
                  ] as const
                ).map((t) => {
                  const isActive = filter === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setFilter(t.id)}
                      style={{
                        padding: "0.45rem 0.9rem",
                        borderRadius: "var(--fa-radius-pill)",
                        border: isActive ? "1px solid var(--fa-green)" : "1px solid var(--fa-border)",
                        background: isActive ? "var(--fa-green)" : "var(--fa-surface)",
                        color: isActive ? "var(--fa-green-ink)" : "var(--fa-white)",
                        fontSize: "0.84rem",
                        fontWeight: isActive ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {booking.athlete.sourceChannel !== "web" && (
                <span style={{ fontSize: "0.8rem", color: "var(--fa-green)", fontWeight: 600 }}>
                  Intake source: {activeChannel.shortLabel}
                </span>
              )}
            </div>

            <div className="program-pick" role="radiogroup" aria-label="Program or court rental">
              {filteredPrograms.map((p) => {
                const selected = booking.programId === p.id;
                const lead = getCoachById(p.defaultCoachId);
                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    key={p.id}
                    className={`pick-card${selected ? " is-selected" : ""}`}
                    onClick={() => selectProgram(p.id)}
                  >
                    <img src={p.image} alt={p.name} />
                    <div className="pick-body">
                      <div className="pick-top">
                        <strong>{p.name}</strong>
                        <span className="pick-price" style={{ fontVariantNumeric: "tabular-nums" }}>
                          {peso(p.price)}
                        </span>
                      </div>
                      <p className="pick-blurb">{p.blurb}</p>
                      <small className="pick-meta">
                        {p.duration} · {getModeLabel(p.mode)}
                        {p.mode !== "COURT_RENTAL" ? ` · Lead: ${lead.name}` : " · Shared Court Slab"}
                      </small>
                    </div>
                    <span className="pick-check" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                  </button>
                );
              })}
            </div>

            {!isCourtRental ? (
              <div
                style={{
                  padding: "1.25rem",
                  borderRadius: "var(--fa-radius-card)",
                  border: "1px solid var(--fa-border)",
                  background: "var(--fa-surface)",
                  display: "grid",
                  gap: "0.9rem",
                }}
              >
                <div>
                  <strong style={{ display: "block", fontSize: "1rem", fontFamily: "var(--fa-display)" }}>
                    Select your FA Zone coach
                  </strong>
                  <p className="muted" style={{ fontSize: "0.84rem", marginTop: "0.2rem" }}>
                    Choose Coach Flight Albiso, Coach Ralph Carillo, or Coach Chen Mendoza for your assessment, 1-on-1 coaching, or portal review.
                  </p>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Assigned FA Zone coach"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 14rem), 1fr))",
                    gap: "0.75rem",
                  }}
                >
                  {COACHES.map((coach) => {
                    const isCoachSelected = (booking.athlete.coachId || program?.defaultCoachId || "flight") === coach.id;
                    return (
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isCoachSelected}
                        key={coach.id}
                        onClick={() => pickCoach(coach.id)}
                        style={{
                          textAlign: "left",
                          padding: "1rem",
                          borderRadius: "var(--fa-radius-card)",
                          border: isCoachSelected ? "1.5px solid var(--fa-green)" : "1px solid var(--fa-border)",
                          background: isCoachSelected ? "#1d2a1b" : "var(--fa-surface-raised)",
                          color: "var(--fa-white)",
                          cursor: "pointer",
                          display: "grid",
                          gap: "0.25rem",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                          <strong style={{ fontFamily: "var(--fa-display)", fontSize: "1rem", fontWeight: 700 }}>
                            {coach.name}
                          </strong>
                          {isCoachSelected && <Icon name="check" size={16} />}
                        </div>
                        <span style={{ fontSize: "0.8rem", color: "var(--fa-green)", fontWeight: 600 }}>
                          {coach.role}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: "1rem 1.25rem",
                  borderRadius: "var(--fa-radius-card)",
                  border: "1px solid var(--fa-border-strong)",
                  background: "var(--fa-surface)",
                  color: "var(--fa-text-secondary)",
                  fontSize: "0.88rem",
                  lineHeight: 1.5,
                }}
              >
                <strong style={{ color: "var(--fa-green)", display: "block", marginBottom: "0.2rem" }}>
                  Exclusive Thunderbird Court Reservation
                </strong>
                Booking a Pickleball or Half-Court hour locks the shared North Caloocan slab for your group with no jump coaching overlap and skips jump measurements at checkout.
              </div>
            )}
          </div>
        )}

        {/* STEP 1: FACILITY DATE */}
        {step === 1 && !isDigitalOnly && (
          <Calendar
            value={booking.date}
            onPick={(iso) =>
              update({
                date: iso,
                time: booking.date === iso && booking.time !== DIGITAL_SLOT_LABEL ? booking.time : null,
              })
            }
          />
        )}

        {/* STEP 2: FACILITY TIME SLOT */}
        {step === 2 && booking.date && !isDigitalOnly && (
          <div>
            <p className="flow-date">{longDate(booking.date)}</p>
            {slotsLoading && (
              <p className="muted" style={{ fontSize: "0.86rem", marginBottom: "0.75rem" }}>
                Checking live Thunderbird court slot availability...
              </p>
            )}
            {slotsError && (
              <div
                role="alert"
                style={{
                  marginBottom: "0.85rem",
                  padding: "0.85rem 1rem",
                  borderRadius: "var(--corner-md)",
                  border: "1px solid var(--fa-danger)",
                  background: "rgba(239, 68, 68, 0.08)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "0.65rem",
                }}
              >
                <span style={{ fontSize: "0.86rem" }}>{slotsError}</span>
                <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => void loadSlots()}>
                  Retry slot check
                </button>
              </div>
            )}
            <div className="slots" role="radiogroup" aria-label="Time slot">
              {TIME_SLOTS.map((t) => {
                const maxCap = slotsData?.maxCapacity ?? program?.maxCapacity ?? 2;
                const serverSlot = slotsData?.slots[t];
                const remaining = serverSlot ? serverSlot.remaining : maxCap;
                const isTodayPast = booking.date === todayIso && parseSlotMinutes(t) <= minutesNow + 15;
                const disabled = Boolean(slotsError) || remaining === 0 || isTodayPast;
                const sel = booking.time === t && !disabled;
                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={sel}
                    key={t}
                    disabled={disabled}
                    className={`slot${sel ? " is-selected" : ""}`}
                    onClick={() => update({ time: t })}
                  >
                    <div className="slot-head">
                      <Icon name="clock" size={18} />
                      <strong>{t}</strong>
                    </div>
                    <small style={{ fontVariantNumeric: "tabular-nums" }}>
                      {isTodayPast
                        ? "Cutoff passed"
                        : remaining === 0
                          ? serverSlot?.blockedBy || `Full (0 of ${maxCap} slots open)`
                          : isCourtRental
                            ? "Court open · Exclusive hour"
                            : `${remaining} of ${maxCap} slots open`}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 3: ATHLETE INTAKE */}
        {step === 3 && (
          <form className="athlete-form" noValidate onSubmit={(e) => e.preventDefault()}>
            <div className="field-row">
              <Field label={isCourtRental ? "Lead renter full name" : "Athlete full name"} htmlFor="athlete-fullName" error={show("fullName")}>
                <input type="text" autoComplete="name" placeholder="Juan Dela Cruz" {...bind("fullName")} />
              </Field>
              <Field label={`Age (all ages ${MIN_ATHLETE_AGE}-${MAX_ATHLETE_AGE})`} htmlFor="athlete-age" error={show("age")}>
                <input type="number" inputMode="numeric" min={MIN_ATHLETE_AGE} max={MAX_ATHLETE_AGE} placeholder="20" {...bind("age")} />
              </Field>
            </div>

            {needsGuardian && (
              <div
                style={{
                  padding: "1rem",
                  borderRadius: "var(--corner-md)",
                  border:
                    show("guardianConsent") || show("guardianName") || show("guardianPhone")
                      ? "1px solid var(--fa-danger)"
                      : "1px solid var(--fa-border-strong)",
                  background: "var(--fa-surface-raised)",
                  display: "grid",
                  gap: "0.85rem",
                }}
              >
                <div className="field-row">
                  <Field label="Parent / legal guardian full name" htmlFor="athlete-guardianName" error={show("guardianName")}>
                    <input type="text" placeholder="Elena Dela Cruz" {...bind("guardianName")} />
                  </Field>
                  <Field label="Guardian mobile number" htmlFor="athlete-guardianPhone" error={show("guardianPhone")}>
                    <input type="tel" inputMode="tel" placeholder="0917 482 1190" {...bind("guardianPhone")} />
                  </Field>
                </div>
                <label style={{ display: "flex", alignItems: "flex-start", gap: "0.65rem", cursor: "pointer", fontSize: "0.86rem" }}>
                  <input
                    id="athlete-guardianConsent"
                    type="checkbox"
                    checked={booking.athlete.guardianConsent}
                    onChange={(e) => {
                      setTouched((t) => ({ ...t, guardianConsent: true }));
                      setAthlete("guardianConsent", e.target.checked);
                    }}
                    style={{ width: "1.15rem", height: "1.15rem", accentColor: "var(--fa-green)", marginTop: "0.15rem" }}
                  />
                  <span>
                    I confirm I am the parent or legal guardian approving FA Zone participation and biometric intake for this athlete under 18.
                  </span>
                </label>
                {show("guardianConsent") && (
                  <p className="field-error" role="alert" style={{ marginTop: "0.45rem" }}>
                    {show("guardianConsent")}
                  </p>
                )}
              </div>
            )}

            {!isCourtRental && (
              <div className="field-row">
                <Field label="Primary sport & position" htmlFor="athlete-sport" error={show("sport")}>
                  <select {...bind("sport")}>
                    <option value="">Select your sport</option>
                    {SPORTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Assigned FA Zone coach" htmlFor="athlete-coachId">
                  <select
                    id="athlete-coachId"
                    value={booking.athlete.coachId}
                    onChange={(e) => pickCoach(e.target.value as CoachId)}
                  >
                    {COACHES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.role})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}

            <div className="field-row">
              <Field label="Contact number (PH mobile)" htmlFor="athlete-phone" error={show("phone")}>
                <input type="tel" inputMode="tel" autoComplete="tel" placeholder="0917 482 1190" {...bind("phone")} />
              </Field>
              <Field label="Email address" htmlFor="athlete-email" error={show("email")}>
                <input type="email" inputMode="email" autoComplete="email" placeholder="athlete@email.com" {...bind("email")} />
              </Field>
            </div>

            <div className="field-row">
              <Field label="Where did you find FA Zone?" htmlFor="athlete-sourceChannel">
                <select
                  id="athlete-sourceChannel"
                  value={booking.athlete.sourceChannel}
                  onChange={(e) => setAthlete("sourceChannel", e.target.value as SourceChannelId)}
                >
                  {SOURCE_CHANNELS.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Messenger name or handle (optional)"
                htmlFor="athlete-socialHandle"
                hint="Helps Coach Flight, Coach Ralph, and Coach Chen confirm faster."
              >
                <input type="text" placeholder="@username or Messenger name" {...bind("socialHandle")} />
              </Field>
            </div>

            {!isCourtRental && (
              <>
                <div className="field-row">
                  <Field label="Height (cm)" htmlFor="athlete-height" error={show("height")}>
                    <input type="number" inputMode="decimal" placeholder="178" {...bind("height")} />
                  </Field>
                  <Field label="Weight (kg)" htmlFor="athlete-weight" error={show("weight")}>
                    <input type="number" inputMode="decimal" placeholder="72" {...bind("weight")} />
                  </Field>
                </div>

                <div className="field-row">
                  <Field
                    label="Standing reach (cm, optional)"
                    htmlFor="athlete-standingReach"
                    hint="Flat-footed with one arm overhead."
                  >
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <input type="number" inputMode="decimal" placeholder="233" {...bind("standingReach")} />
                      <button
                        type="button"
                        className="fa-btn fa-btn--ghost fa-btn--small"
                        onClick={estimateStandingReach}
                        title="Estimate standing reach from height (Height x 1.31)"
                      >
                        Estimate
                      </button>
                    </div>
                  </Field>
                  <Field
                    label="Current vertical jump (inches, optional)"
                    htmlFor="athlete-currentVertical"
                    hint="Leave blank if booking your baseline test."
                  >
                    <input type="number" inputMode="decimal" step="0.1" placeholder="28.0" {...bind("currentVertical")} />
                  </Field>
                </div>

                <div className="field-row">
                  <Field label="Current rim or net reach" htmlFor="athlete-rimStatus">
                    <select
                      id="athlete-rimStatus"
                      value={booking.athlete.rimStatus}
                      onChange={(e) => setAthlete("rimStatus", e.target.value as RimStatus)}
                    >
                      {RIM_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Primary takeoff style" htmlFor="athlete-takeoffStyle">
                    <select
                      id="athlete-takeoffStyle"
                      value={booking.athlete.takeoffStyle}
                      onChange={(e) => setAthlete("takeoffStyle", e.target.value as TakeoffStyle)}
                    >
                      {TAKEOFF_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </>
            )}

            <Field
              label={
                isCourtRental
                  ? "Player count, net/equipment request, or group notes (optional)"
                  : "Injury history, knee/ankle pain notes, or jump goal (optional)"
              }
              htmlFor="athlete-injuryNotes"
            >
              <textarea
                rows={2}
                placeholder={
                  isCourtRental
                    ? "Example: 4 pickleball players, bringing own paddles..."
                    : "Patellar tendon tenderness, ankle sprain history, first dunk goal..."
                }
                {...bind("injuryNotes")}
              />
            </Field>

            <div
              style={{
                padding: "0.95rem 1rem",
                borderRadius: "var(--corner-md)",
                border: show("privacyConsent") ? "1px solid var(--fa-danger)" : "1px solid var(--fa-border)",
                background: "var(--fa-surface-raised)",
                display: "grid",
                gap: "0.45rem",
              }}
            >
              <label style={{ display: "flex", alignItems: "flex-start", gap: "0.65rem", cursor: "pointer", fontSize: "0.84rem", lineHeight: 1.48 }}>
                <input
                  id="athlete-privacyConsent"
                  type="checkbox"
                  checked={booking.athlete.privacyConsent}
                  onChange={(e) => {
                    setTouched((t) => ({ ...t, privacyConsent: true }));
                    setAthlete("privacyConsent", e.target.checked);
                  }}
                  style={{ width: "1.15rem", height: "1.15rem", accentColor: "var(--fa-green)", marginTop: "0.15rem" }}
                />
                <span>
                  {isCourtRental
                    ? "I consent under the Philippine Data Privacy Act (RA 10173) to FA Zone processing my contact details for this Thunderbird court reservation, and accept the Physical Assumption-of-Risk Waiver and Online Transfer Policy."
                    : `I consent under the Philippine Data Privacy Act (RA 10173) for ${assignedCoach.name} and FA Zone coaches to process my biometric and training details, and accept the Non-Medical Coaching Waiver and Online Payment Policy.`}
                </span>
              </label>
              {show("privacyConsent") && (
                <p className="field-error" role="alert" style={{ margin: 0 }}>
                  {show("privacyConsent")}
                </p>
              )}
            </div>
          </form>
        )}

        {/* STEP 4: CONFIRM REVIEW */}
        {step === 4 && program && booking.date && booking.time && (
          <div className="confirm">
            <div className="confirm-card">
              {[
                [isCourtRental ? "Court rental" : "Program", `${program.name} (${getModeLabel(program.mode)})`, 0],
                [
                  isCourtRental ? "Facility court" : "Assigned coach",
                  isCourtRental ? "Thunderbird Court Slab · North Caloocan" : getAssignedCoachName(booking.athlete.coachId, booking.programId),
                  0,
                ],
                [
                  "Schedule",
                  isDigitalOnly
                    ? `${program.duration} · Instant Portal Verification`
                    : `${longDate(booking.date)} · ${booking.time} (${program.duration})`,
                  isDigitalOnly ? 0 : 1,
                ],
                [
                  isCourtRental ? "Lead renter" : "Athlete profile",
                  isCourtRental
                    ? `${booking.athlete.fullName}, Age ${booking.athlete.age}`
                    : `${booking.athlete.fullName}, Age ${booking.athlete.age} · ${booking.athlete.sport}`,
                  3,
                ],
                ...(Number(booking.athlete.age) < 18
                  ? [
                      [
                        "Parent / guardian",
                        `${booking.athlete.guardianName} (${booking.athlete.guardianPhone})`,
                        3,
                      ],
                    ]
                  : []),
                ...(isCourtRental
                  ? []
                  : [
                      [
                        "Measurements",
                        `${booking.athlete.height} cm · ${booking.athlete.weight} kg · Reach ${
                          booking.athlete.standingReach || Math.round((Number(booking.athlete.height) || 175) * 1.31)
                        } cm · ${booking.athlete.takeoffStyle}`,
                        3,
                      ],
                    ]),
                [
                  "Discovery source",
                  `${activeChannel.label}${booking.athlete.socialHandle ? ` (${booking.athlete.socialHandle})` : ""}`,
                  3,
                ],
              ].map(([k, v, s]) => (
                <div className="confirm-row" key={String(k)}>
                  <span>{String(k)}</span>
                  <strong>{String(v)}</strong>
                  <button type="button" onClick={() => setStep(Number(s))}>
                    Change
                  </button>
                </div>
              ))}
              <div className="confirm-total">
                <span>{isCourtRental ? "Court rental fee" : "Program fee"}</span>
                <strong style={{ fontFamily: "var(--fa-mono)", fontVariantNumeric: "tabular-nums" }}>
                  {peso(program.price)}
                </strong>
              </div>
            </div>
            <p className="form-note">
              QR Ph, GCash, Maya, and Bank transfers carry ₱0 extra fee.
            </p>
          </div>
        )}
      </div>

      <div className="flow-bar">
        <div className="flow-bar-inner">
          <div className="flow-bar-summary">
            {program ? (
              <>
                <strong>
                  {isCourtRental ? `${program.name} · Thunderbird Court` : `${program.name} · ${assignedCoach.name}`}
                </strong>
                <span>
                  {isDigitalOnly
                    ? `${DIGITAL_SLOT_LABEL} · ${peso(program.price)}`
                    : booking.date
                      ? `${longDate(booking.date).split(",")[0] ?? booking.date}${booking.time ? ` · ${booking.time}` : ""} · ${peso(program.price)}`
                      : peso(program.price)}
                </span>
              </>
            ) : (
              <span>Select a program or court rental above to continue.</span>
            )}
          </div>
          <button
            type="button"
            className="fa-btn fa-btn--primary"
            disabled={!canContinue}
            onClick={next}
          >
            {primaryBarLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
