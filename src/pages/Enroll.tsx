import { useEffect, useState } from "react";
import { MAX_ATHLETE_AGE, MIN_ATHLETE_AGE } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import { COACHES, type CoachId } from "../config";
import {
  type BookingState,
  DIGITAL_SLOT_LABEL,
  FLAGSHIP_PROGRAM,
  peso,
  type SourceChannelId,
  SOURCE_CHANNELS,
  SPORTS,
  toIn,
} from "../data";
import { getManilaDateKey } from "../db/fazoneDb";
import type { PublicAthleteAccount } from "../lib/api";
import { parseHashParams, type Route } from "../router";

function normalizePhDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith("9") && digits.length === 10) return `0${digits}`;
  return digits;
}

export default function Enroll({
  booking,
  update,
  account,
  go,
  onOpenPrivacyModal,
}: {
  booking: BookingState;
  update: (patch: Partial<BookingState>) => void;
  account: PublicAthleteAccount | null;
  go: (r: Route, q?: string) => void;
  onOpenPrivacyModal: () => void;
}) {
  const params = parseHashParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const patch: Partial<BookingState> = {
      programId: FLAGSHIP_PROGRAM.id,
      date: getManilaDateKey(),
      time: DIGITAL_SLOT_LABEL,
    };

    if (account) {
      patch.athlete = {
        ...booking.athlete,
        fullName: booking.athlete.fullName || account.fullName,
        age: booking.athlete.age || String(account.age),
        email: booking.athlete.email || account.email,
        phone: booking.athlete.phone || account.phone || "",
        guardianConsent: booking.athlete.guardianConsent || account.guardianConsent,
        guardianName: booking.athlete.guardianName || account.guardianName || "",
        guardianPhone: booking.athlete.guardianPhone || account.guardianPhone || "",
        privacyConsent: true,
      };
    }

    if (params.src) {
      const s = params.src.toLowerCase();
      const mapped: SourceChannelId =
        s === "messenger"
          ? "messenger"
          : s === "ig" || s === "instagram"
            ? "instagram"
            : s === "tiktok"
              ? "tiktok"
              : s === "walkin"
                ? "walkin"
                : "web";
      patch.athlete = {
        ...(patch.athlete ?? booking.athlete),
        sourceChannel: mapped,
      };
    }

    update(patch);
    // Sync initial defaults once on mount or when account identity updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id]);

  const a = booking.athlete;
  const ageNum = Number(a.age);
  const needsGuardian = Number.isFinite(ageNum) && ageNum > 0 && ageNum < 18;

  const setAth = <K extends keyof typeof a>(key: K, val: (typeof a)[K]) => {
    setError(null);
    update({
      athlete: {
        ...a,
        [key]: val,
      },
    });
  };

  const proceedToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (a.fullName.trim().length < 2) {
      setError("Enter athlete full name.");
      return;
    }
    if (!Number.isInteger(ageNum) || ageNum < MIN_ATHLETE_AGE || ageNum > MAX_ATHLETE_AGE) {
      setError(`Enter a valid age between ${MIN_ATHLETE_AGE} and ${MAX_ATHLETE_AGE}.`);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a.email.trim().toLowerCase())) {
      setError("Enter the email address linked to your FA Zone account.");
      return;
    }
    if (!/^09\d{9}$/.test(normalizePhDigits(a.phone))) {
      setError("Enter a valid 11-digit Philippine mobile number (for example 0917 482 1190).");
      return;
    }
    if (needsGuardian) {
      if (a.guardianName.trim().length < 2) {
        setError("Enter Parent or Legal Guardian full name for athletes under 18.");
        return;
      }
      if (!/^09\d{9}$/.test(normalizePhDigits(a.guardianPhone))) {
        setError("Enter a valid 11-digit Philippine guardian mobile number.");
        return;
      }
      if (!a.guardianConsent) {
        setError("Confirm Parent or Legal Guardian permission for athletes under 18.");
        return;
      }
    }

    const hCm = Number(a.height);
    const wKg = Number(a.weight);
    if (!Number.isFinite(hCm) || hCm < 100 || hCm > 240) {
      setError("Enter height in cm between 100 and 240 (calibrated for Sayers Jump Power).");
      return;
    }
    if (!Number.isFinite(wKg) || wKg < 15 || wKg > 200) {
      setError("Enter weight in kg between 15 and 200 (used for Recovery Fueling macros).");
      return;
    }
    if (!a.privacyConsent) {
      setError("Accept RA 10173 privacy terms and physical waiver agreement before payment.");
      return;
    }

    update({
      programId: FLAGSHIP_PROGRAM.id,
      date: getManilaDateKey(),
      time: DIGITAL_SLOT_LABEL,
    });
    go("payment");
  };

  return (
    <div className="flow">
      <div className="flow-inner" style={{ maxWidth: "56rem" }}>
        <button type="button" className="flow-back" onClick={() => go(account ? "app" : "home")}>
          <Icon name="back" size={18} />
          {account ? "Back to Account Status" : "Back to FA Zone Website"}
        </button>

        <div className="flow-head">
          <span className="eyebrow">One-Time Program Unlock · Works Online &amp; Offline</span>
          <h1 className="flow-title" style={{ textTransform: "none", letterSpacing: "-0.025em" }}>
            {FLAGSHIP_PROGRAM.name}
          </h1>
          <p className="enroll-subtitle">
            One transparent one-time payment of <strong style={{ color: "var(--fa-green)" }}>{peso(FLAGSHIP_PROGRAM.price)}</strong>{" "}
            unlocks Beginner, Intermediate, and Advanced tracks permanently inside your account.
          </p>
        </div>

        {!account && (
          <div className="info-banner">
            <div>
              <strong>Already created an account?</strong>
              <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.84rem" }}>
                Sign in first so your payment automatically links to your account email.
              </p>
            </div>
            <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => go("login", "next=enroll")}>
              Sign In First
            </button>
          </div>
        )}

        <div className="enroll-layout">
          <form className="enroll-form" onSubmit={proceedToPayment}>
            <div className="field-row">
              <div className="field">
                <label htmlFor="enr-name">Athlete Full Name</label>
                <input
                  id="enr-name"
                  type="text"
                  placeholder="Marco Reyes"
                  value={a.fullName}
                  onChange={(e) => setAth("fullName", e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="enr-age">Age (4-99)</label>
                <input
                  id="enr-age"
                  type="number"
                  min={MIN_ATHLETE_AGE}
                  max={MAX_ATHLETE_AGE}
                  placeholder="19"
                  value={a.age}
                  onChange={(e) => setAth("age", e.target.value)}
                  required
                />
              </div>
            </div>

            {needsGuardian && (
              <div className="guardian-box">
                <strong style={{ fontSize: "0.86rem", color: "#fbbf24" }}>
                  Parent / Legal Guardian Details (Under-18)
                </strong>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="enr-guard-name">Guardian Full Name</label>
                    <input
                      id="enr-guard-name"
                      type="text"
                      value={a.guardianName}
                      onChange={(e) => setAth("guardianName", e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="enr-guard-phone">Guardian Mobile</label>
                    <input
                      id="enr-guard-phone"
                      type="tel"
                      value={a.guardianPhone}
                      onChange={(e) => setAth("guardianPhone", e.target.value)}
                      required
                    />
                  </div>
                </div>
                <label className="consent-check">
                  <input
                    type="checkbox"
                    checked={a.guardianConsent}
                    onChange={(e) => setAth("guardianConsent", e.target.checked)}
                  />
                  <span>Parent or legal guardian authorizes participation and app setup.</span>
                </label>
              </div>
            )}

            <div className="field-row">
              <div className="field">
                <label htmlFor="enr-email">Account Email (Used to Unlock Your App)</label>
                <input
                  id="enr-email"
                  type="email"
                  placeholder="athlete@example.com"
                  value={a.email}
                  onChange={(e) => setAth("email", e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="enr-phone">Philippine Mobile Number</label>
                <input
                  id="enr-phone"
                  type="tel"
                  placeholder="0917 482 1190"
                  value={a.phone}
                  onChange={(e) => setAth("phone", e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="enr-height">Height (cm)</label>
                <input
                  id="enr-height"
                  type="number"
                  min={100}
                  max={240}
                  placeholder="176"
                  value={a.height}
                  onChange={(e) => setAth("height", e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="enr-weight">Bodyweight (kg)</label>
                <input
                  id="enr-weight"
                  type="number"
                  min={15}
                  max={200}
                  placeholder="68"
                  value={a.weight}
                  onChange={(e) => setAth("weight", e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="enr-vert">Current Vertical cm (optional)</label>
                <input
                  id="enr-vert"
                  type="number"
                  min={15}
                  max={135}
                  placeholder="66"
                  value={a.currentVertical ? String(Math.round(Number(a.currentVertical) * 2.54)) : ""}
                  onChange={(e) => {
                    const cmVal = Number(e.target.value);
                    setAth("currentVertical", cmVal > 0 ? String(toIn(cmVal)) : "");
                  }}
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="enr-sport">Primary Sport</label>
                <select id="enr-sport" value={a.sport} onChange={(e) => setAth("sport", e.target.value)}>
                  {SPORTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="enr-coach">Lead Reviewer Coach</label>
                <select id="enr-coach" value={a.coachId} onChange={(e) => setAth("coachId", e.target.value as CoachId)}>
                  {COACHES.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="enr-src">How You Found FA Zone</label>
                <select
                  id="enr-src"
                  value={a.sourceChannel}
                  onChange={(e) => setAth("sourceChannel", e.target.value as SourceChannelId)}
                >
                  {SOURCE_CHANNELS.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="enr-notes">Knee / Achilles History (optional)</label>
              <input
                id="enr-notes"
                type="text"
                placeholder="e.g. Mild right knee soreness on landings, otherwise healthy"
                value={a.injuryNotes}
                onChange={(e) => setAth("injuryNotes", e.target.value)}
              />
            </div>

            <label className="consent-check">
              <input
                type="checkbox"
                checked={a.privacyConsent}
                onChange={(e) => setAth("privacyConsent", e.target.checked)}
              />
              <span>
                I confirm the{" "}
                <button type="button" className="link-btn" onClick={onOpenPrivacyModal}>
                  RA 10173 Data Privacy Policy &amp; Athletic Waiver
                </button>
                .
              </span>
            </label>

            {error && <p className="field-error" role="alert" style={{ margin: 0 }}>{error}</p>}

            <button type="submit" className="fa-btn fa-btn--primary fa-btn--block fa-btn--large">
              Continue to Online Payment ({peso(FLAGSHIP_PROGRAM.price)}) →
            </button>
          </form>

          <aside className="summary">
            <h2 style={{ margin: "0 0 0.85rem", fontSize: "1.05rem", fontWeight: 800 }}>
              Included in {peso(FLAGSHIP_PROGRAM.price)} One-Time
            </h2>
            <ul className="enroll-perks">
              {FLAGSHIP_PROGRAM.deliverables.map((d) => (
                <li key={d}>
                  <Icon name="check" size={16} />
                  <span>{d}</span>
                </li>
              ))}
            </ul>
            <p className="muted" style={{ margin: "1rem 0 0", fontSize: "0.8rem", lineHeight: 1.55 }}>
              Zero monthly recurring charges. Zero gym surcharge via QR Ph, GCash, Maya, or InstaPay.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
