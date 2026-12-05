import { useState } from "react";
import { Icon } from "../components/Icons";
import TurnstileWidget from "../components/TurnstileWidget";
import { BUSINESS, FACEBOOK_URL, MESSENGER_URL } from "../config";
import { BOOKING_PROGRAMS, SOURCE_CHANNELS, type SourceChannelId } from "../data";
import { createInquiryOnServer } from "../lib/api";
import type { Route } from "../router";

const DEFAULT_INTEREST = BOOKING_PROGRAMS[0]?.name ?? "Vertical Jump & Reach Assessment";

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
    phone: string;
    email: string;
    sourceChannel: SourceChannelId;
    socialHandle: string;
    interest: string;
    message: string;
  }>({
    name: "",
    age: "20",
    phone: "",
    email: "",
    sourceChannel: "messenger",
    socialHandle: "",
    interest: DEFAULT_INTEREST,
    message: "",
  });

  const set =
    (k: keyof typeof form) =>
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
    const numericAge = Number(form.age);
    if (!Number.isInteger(numericAge) || numericAge < 5 || numericAge > 85) {
      setSubmitError("Enter a valid age between 5 and 85.");
      return;
    }
    if (form.phone.trim()) {
      const digits = form.phone.replace(/[\s-]/g, "");
      if (!/^(\+?63|0)?9\d{9}$/.test(digits)) {
        setSubmitError("Enter a Philippine mobile number such as 0917 482 1190, or leave it blank.");
        return;
      }
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
      setSubmitError("Enter a valid email address.");
      return;
    }
    if (form.message.trim().length < 6) {
      setSubmitError("Write your question or preferred training schedule before sending.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createInquiryOnServer({
        ...form,
        age: numericAge,
        _hp: honeypot,
        _startedAt: formStartedAt,
        turnstileToken,
      });
      setSavedInquiry(res.inquiry);
      setForm({
        name: "",
        age: "20",
        phone: "",
        email: "",
        sourceChannel: "messenger",
        socialHandle: "",
        interest: DEFAULT_INTEREST,
        message: "",
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not send your inquiry right now.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page contact-page">
      <header className="page-head">
        <p className="eyebrow">Contact FA Zone · Thunderbird, North Caloocan</p>
        <h1 className="page-title">Message our coaching team</h1>
        <p className="page-copy">
          Send a question to Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza, or reserve a court evaluation slot online.
        </p>
      </header>

      <div className="contact-grid">
        <form className="contact-form" noValidate onSubmit={submit}>
          <div>
            <h2 className="dcard-title" style={{ margin: 0 }}>
              Send a training inquiry
            </h2>
            <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.88rem" }}>
              Share your sport, current vertical or standing reach in cm, and preferred schedule.
            </p>
          </div>

          {/* Honeypot field invisible to human athletes */}
          <div style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" }} aria-hidden="true">
            <label htmlFor="inq-website">Leave empty</label>
            <input
              id="inq-website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="c-name">Full name</label>
              <input
                id="c-name"
                type="text"
                autoComplete="name"
                placeholder="Juan Dela Cruz"
                value={form.name}
                onChange={set("name")}
              />
            </div>
            <div className="field">
              <label htmlFor="c-age">Age</label>
              <input
                id="c-age"
                type="number"
                inputMode="numeric"
                min={5}
                max={85}
                placeholder="20"
                value={form.age}
                onChange={set("age")}
              />
            </div>
          </div>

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
              placeholder="Tell our coaches your sport, current vertical jump or height, knee/ankle pain history, and preferred schedule."
              value={form.message}
              onChange={set("message")}
            />
          </div>

          <TurnstileWidget onToken={setTurnstileToken} />

          {submitError && (
            <p className="field-error" role="alert" style={{ margin: 0 }}>
              {submitError}
            </p>
          )}

          <p className="muted" style={{ fontSize: "0.78rem", lineHeight: 1.45 }}>
            By submitting, you consent under the Philippine Data Privacy Act (RA 10173) for FA Zone coaches to use these details to answer your training inquiry.
          </p>

          <button type="submit" className="fa-btn fa-btn--primary" disabled={submitting}>
            {submitting ? "Sending inquiry..." : "Send to Coach Inbox"}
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
                Inquiry sent to Coach Flight Albiso, Coach Ralph Carillo &amp; Coach Chen Mendoza
              </strong>
              <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--fa-text-secondary)" }}>
                Thank you, {savedInquiry.name}. Our coaching team reviews every inquiry in sequence. Want a fast court slot right away? Reserve a slot below.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
                <button
                  type="button"
                  className="fa-btn fa-btn--primary fa-btn--small"
                  onClick={() => go("book", `src=${savedInquiry.sourceChannel}`)}
                >
                  Book session now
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
                <b>Call front desk</b>
                {BUSINESS.phone}
              </span>
            </a>
          )}
          {BUSINESS.email && (
            <a className="contact-tile" href={`mailto:${BUSINESS.email}`}>
              <Icon name="mail" />{" "}
              <span>
                <b>Email coaching team</b>
                {BUSINESS.email}
              </span>
            </a>
          )}
          <a className="contact-tile" href={MESSENGER_URL} target="_blank" rel="noopener noreferrer">
            <Icon name="messenger" />{" "}
            <span>
              <b>Facebook Messenger</b>
              Message FA Zone North Caloocan
            </span>
          </a>
          <a className="contact-tile" href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer">
            <Icon name="facebook" />{" "}
            <span>
              <b>Facebook page</b>
              Session updates and training clips
            </span>
          </a>
          {BUSINESS.instagram && (
            <a className="contact-tile" href={BUSINESS.instagram} target="_blank" rel="noopener noreferrer">
              <Icon name="instagram" />{" "}
              <span>
                <b>Instagram</b>
                Rim attack and approach clips
              </span>
            </a>
          )}
          {BUSINESS.tiktok && (
            <a className="contact-tile" href={BUSINESS.tiktok} target="_blank" rel="noopener noreferrer">
              <Icon name="tiktok" />{" "}
              <span>
                <b>TikTok</b>
                Jump training clips
              </span>
            </a>
          )}
          <button
            type="button"
            className="contact-tile contact-tile--btn"
            onClick={() => go("directory")}
          >
            <Icon name="pin" />{" "}
            <span>
              <b>North Caloocan facility location</b>
              Thunderbird, North Caloocan directions &amp; parking
            </span>
          </button>
        </aside>
      </div>
    </div>
  );
}
