import { useState } from "react";
import { MAX_ATHLETE_AGE, MIN_ATHLETE_AGE } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import TurnstileWidget from "../components/TurnstileWidget";
import { BUSINESS, FACEBOOK_URL, MESSENGER_URL } from "../config";
import { BOOKING_PROGRAMS, FLAGSHIP_PROGRAM, SOURCE_CHANNELS, type SourceChannelId } from "../data";
import { createInquiryOnServer, isValidStrictClientEmail } from "../lib/api";
import type { Route } from "../router";

const DEFAULT_INTEREST = FLAGSHIP_PROGRAM.name ?? BOOKING_PROGRAMS[0]?.name ?? "FA Zone Jump Performance System";

function normalizePhDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith("9") && digits.length === 10) return `0${digits}`;
  return digits;
}

export default function Contact({
  go,
}: {
  go: (r: Route, q?: string) => void;
}) {
  const [formStartedAt] = useState(() => Date.now());
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedInquiry, setSavedInquiry] = useState<{
    id: string;
    name: string;
    sourceChannel: SourceChannelId;
    interest: string;
  } | null>(null);

  const [form, setForm] = useState<{
    name: string;
    age: string;
    guardianConsent: boolean;
    guardianName: string;
    guardianPhone: string;
    privacyConsent: boolean;
    phone: string;
    email: string;
    sourceChannel: SourceChannelId;
    socialHandle: string;
    interest: string;
    message: string;
  }>({
    name: "",
    age: "20",
    guardianConsent: false,
    guardianName: "",
    guardianPhone: "",
    privacyConsent: false,
    phone: "",
    email: "",
    sourceChannel: "instagram",
    socialHandle: "",
    interest: DEFAULT_INTEREST,
    message: "",
  });

  const numericAge = Number(form.age);
  const needsGuardian = Number.isFinite(numericAge) && numericAge > 0 && numericAge < 18;

  const set =
    (k: "name" | "age" | "guardianName" | "guardianPhone" | "phone" | "email" | "sourceChannel" | "socialHandle" | "interest" | "message") =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      setSubmitError(null);
      setForm((prev) => ({ ...prev, [k]: e.target.value }));
    };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (form.name.trim().length < 2) {
      setSubmitError("Enter your full name.");
      return;
    }
    if (!Number.isInteger(numericAge) || numericAge < MIN_ATHLETE_AGE || numericAge > MAX_ATHLETE_AGE) {
      setSubmitError(`Enter a valid age between ${MIN_ATHLETE_AGE} and ${MAX_ATHLETE_AGE}.`);
      return;
    }
    if (needsGuardian) {
      if (form.guardianName.trim().length < 2) {
        setSubmitError("Enter Parent or Legal Guardian full name for inquiries under 18.");
        return;
      }
      if (!/^09\d{9}$/.test(normalizePhDigits(form.guardianPhone))) {
        setSubmitError("Enter a valid 11-digit Philippine guardian mobile number (e.g. 0917 482 1190).");
        return;
      }
      if (!form.guardianConsent) {
        setSubmitError("Inquiries for athletes under 18 require parent or legal guardian consent.");
        return;
      }
    }
    if (form.phone.trim()) {
      if (!/^09\d{9}$/.test(normalizePhDigits(form.phone))) {
        setSubmitError("Enter a Philippine mobile number such as 0917 482 1190, or leave it blank.");
        return;
      }
    }
    if (!isValidStrictClientEmail(form.email)) {
      setSubmitError("Enter a valid email address.");
      return;
    }
    if (form.message.trim().length < 6) {
      setSubmitError("Write your question or preferred training schedule before sending.");
      return;
    }
    if (!form.privacyConsent) {
      setSubmitError("Confirm the Data Privacy Act (RA 10173) consent box before sending.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createInquiryOnServer({
        ...form,
        age: numericAge,
        guardianName: needsGuardian ? form.guardianName.trim() : "",
        guardianPhone: needsGuardian ? form.guardianPhone.trim() : "",
        guardianConsent: needsGuardian ? form.guardianConsent : true,
        privacyConsent: form.privacyConsent,
        _hp: honeypot,
        _startedAt: formStartedAt,
        turnstileToken,
      });
      setSavedInquiry(res.inquiry);
      setForm({
        name: "",
        age: "20",
        guardianConsent: false,
        guardianName: "",
        guardianPhone: "",
        privacyConsent: false,
        phone: "",
        email: "",
        sourceChannel: form.sourceChannel,
        socialHandle: "",
        interest: DEFAULT_INTEREST,
        message: "",
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not send inquiry right now.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page contact-page">
      <header className="page-head">
        <h1 className="page-title">Contact FA Zone Support</h1>
        <p className="page-copy">
          Message our support team for vertical assessments, tendon readiness guidance, account activation, or training program questions. All ages welcome.
        </p>
      </header>

      <div className="contact-layout">
        <form className="dcard contact-form" onSubmit={submit} style={{ border: "1px solid var(--fa-border)" }}>
          <div style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" }} aria-hidden="true">
            <label htmlFor="c-website">Leave empty</label>
            <input id="c-website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="c-name">Athlete full name</label>
              <input
                id="c-name"
                type="text"
                placeholder="Marco Santos"
                value={form.name}
                onChange={set("name")}
              />
            </div>
            <div className="field">
              <label htmlFor="c-age">Age (all ages {MIN_ATHLETE_AGE}-{MAX_ATHLETE_AGE})</label>
              <input
                id="c-age"
                type="number"
                inputMode="numeric"
                min={MIN_ATHLETE_AGE}
                max={MAX_ATHLETE_AGE}
                placeholder="20"
                value={form.age}
                onChange={set("age")}
              />
            </div>
          </div>

          {needsGuardian && (
            <div
              style={{
                padding: "0.95rem 1rem",
                borderRadius: "var(--corner-md)",
                border: "1px solid var(--fa-green)",
                background: "#1d2a1b",
                display: "grid",
                gap: "0.75rem",
              }}
            >
              <div className="field-row">
                <div className="field">
                  <label htmlFor="c-guardian-name">Parent / legal guardian full name</label>
                  <input
                    id="c-guardian-name"
                    type="text"
                    placeholder="Elena Santos"
                    value={form.guardianName}
                    onChange={set("guardianName")}
                  />
                </div>
                <div className="field">
                  <label htmlFor="c-guardian-phone">Guardian mobile number</label>
                  <input
                    id="c-guardian-phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="0917 482 1190"
                    value={form.guardianPhone}
                    onChange={set("guardianPhone")}
                  />
                </div>
              </div>
              <label style={{ display: "flex", gap: "0.65rem", alignItems: "flex-start", fontSize: "0.86rem", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={form.guardianConsent}
                  onChange={(e) => {
                    setSubmitError(null);
                    setForm((prev) => ({ ...prev, guardianConsent: e.target.checked }));
                  }}
                />
                <span>
                  I confirm I am the parent or legal guardian approving this inquiry for the athlete under 18.
                </span>
              </label>
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label htmlFor="c-phone">Mobile number (optional)</label>
              <input
                id="c-phone"
                type="tel"
                inputMode="tel"
                placeholder="0917 482 1190"
                value={form.phone}
                onChange={set("phone")}
              />
            </div>
            <div className="field">
              <label htmlFor="c-email">Email address</label>
              <input
                id="c-email"
                type="email"
                inputMode="email"
                placeholder="athlete@email.com"
                value={form.email}
                onChange={set("email")}
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="c-source">Where did you find us?</label>
              <select id="c-source" value={form.sourceChannel} onChange={set("sourceChannel")}>
                {SOURCE_CHANNELS.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="c-handle">Messenger name or handle (optional)</label>
              <input
                id="c-handle"
                type="text"
                placeholder="@yourhandle"
                value={form.socialHandle}
                onChange={set("socialHandle")}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="c-interest">Program or clinic interest</label>
            <select id="c-interest" value={form.interest} onChange={set("interest")}>
              {BOOKING_PROGRAMS.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
              <option value="General Vertical & Tendon Inquiry">General Vertical &amp; Tendon Inquiry</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="c-msg">Message or training goal</label>
            <textarea
              id="c-msg"
              rows={4}
              placeholder="Share your sport, current vertical jump or height, knee/ankle pain history, or account question."
              value={form.message}
              onChange={set("message")}
            />
          </div>

          <label style={{ display: "flex", gap: "0.65rem", alignItems: "flex-start", fontSize: "0.84rem", cursor: "pointer", lineHeight: 1.45 }}>
            <input
              type="checkbox"
              checked={form.privacyConsent}
              onChange={(e) => {
                setSubmitError(null);
                setForm((prev) => ({ ...prev, privacyConsent: e.target.checked }));
              }}
            />
            <span>
              I consent under the Philippine Data Privacy Act (RA 10173) for FA Zone support to process this inquiry and optional health or training goals to respond to my message.
            </span>
          </label>

          <TurnstileWidget onToken={setTurnstileToken} />

          {submitError && (
            <p className="field-error" role="alert" style={{ margin: 0 }}>
              {submitError}
            </p>
          )}

          <button type="submit" className="fa-btn fa-btn--primary" disabled={submitting}>
            {submitting ? "Sending inquiry..." : "Send Inquiry"}
          </button>

          {savedInquiry && (
            <div
              role="status"
              style={{
                padding: "1rem",
                borderRadius: "var(--corner-md)",
                border: "1px solid var(--fa-green)",
                background: "#1d2a1b",
                display: "grid",
                gap: "0.6rem",
              }}
            >
              <strong style={{ color: "var(--fa-green)", fontSize: "0.95rem" }}>
                Inquiry received by FA Zone Support
              </strong>
              <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--fa-text-secondary)" }}>
                Thank you, {savedInquiry.name}. Our team reviews every inquiry in sequence. Ready to unlock full access right away? Enroll below.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
                <button
                  type="button"
                  className="fa-btn fa-btn--primary fa-btn--small"
                  onClick={() => go("enroll", `src=${savedInquiry.sourceChannel}`)}
                >
                  Enroll now
                </button>
              </div>
            </div>
          )}
        </form>

        <aside className="contact-side">
          <h2 className="dcard-title" style={{ margin: 0 }}>
            Direct channels
          </h2>
          {BUSINESS.phone && BUSINESS.phoneHref && (
            <a className="contact-tile" href={BUSINESS.phoneHref}>
              <Icon name="phone" />{" "}
              <span>
                <b>Call support line</b>
                {BUSINESS.phone}
              </span>
            </a>
          )}
          {BUSINESS.email && (
            <a className="contact-tile" href={`mailto:${BUSINESS.email}`}>
              <Icon name="mail" />{" "}
              <span>
                <b>Email support</b>
                {BUSINESS.email}
              </span>
            </a>
          )}
          <a className="contact-tile" href={MESSENGER_URL} target="_blank" rel="noopener noreferrer">
            <Icon name="messenger" />{" "}
            <span>
              <b>Facebook Messenger</b>
              Message FA Zone Support
            </span>
          </a>
          <a className="contact-tile" href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer">
            <Icon name="facebook" />{" "}
            <span>
              <b>Facebook Page</b>
              {BUSINESS.name} Official
            </span>
          </a>
          {BUSINESS.instagram && (
            <a className="contact-tile" href={BUSINESS.instagram} target="_blank" rel="noopener noreferrer">
              <Icon name="instagram" />{" "}
              <span>
                <b>Instagram</b>
                Follow training updates
              </span>
            </a>
          )}
          {BUSINESS.tiktok && (
            <a className="contact-tile" href={BUSINESS.tiktok} target="_blank" rel="noopener noreferrer">
              <Icon name="tiktok" />{" "}
              <span>
                <b>TikTok</b>
                Jump clips &amp; drills
              </span>
            </a>
          )}

          <div style={{ paddingTop: "0.75rem", borderTop: "1px solid var(--fa-border)" }}>
            <strong style={{ display: "block", marginBottom: "0.4rem", fontSize: "0.94rem" }}>Support Hours</strong>
            {BUSINESS.hours.map((h) => (
              <div key={h.days} className="hours-line">
                <span>{h.days}</span>
                <span style={{ color: "var(--fa-text-secondary)" }}>{h.time}</span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
