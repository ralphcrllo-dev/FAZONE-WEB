import { Icon } from "../components/Icons";
import { BUSINESS, FACEBOOK_URL, MESSENGER_URL } from "../config";
import type { Route } from "../router";

export default function Directory({
  go,
}: {
  go: (r: Route, q?: string) => void;
}) {
  return (
    <div className="page dir-page">
      <header className="page-head">
        <p className="eyebrow">FA Zone Court Facility · Thunderbird, North Caloocan</p>
        <h1 className="page-title">Train at the FA Zone court</h1>
        <p className="page-copy">
          Visit our Thunderbird, North Caloocan court to measure your standing reach, test your approach vertical, and complete 1-on-1 plyometric and strength sessions.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
          <button
            type="button"
            className="fa-btn fa-btn--primary"
            onClick={() => go("book")}
          >
            Book coaching or court rental
          </button>
          <button
            type="button"
            className="fa-btn fa-btn--ghost"
            onClick={() => go("contact")}
          >
            Send training inquiry
          </button>
        </div>
      </header>

      <section
        aria-label="Facility overview and operating details"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))",
          gap: "1.5rem",
          alignItems: "stretch",
          marginBottom: "2.5rem",
        }}
      >
        <div
          style={{
            borderRadius: "0.75rem",
            overflow: "hidden",
            border: "1px solid var(--fa-border)",
            background: "var(--fa-surface)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))",
              gap: "1px",
              background: "var(--fa-border)",
            }}
          >
            <img
              src="/assets/photos/fa-zone-facility.jpg"
              alt="FA Zone court facility with green and black FA wall logo, basketball hoop, and net"
              style={{
                width: "100%",
                height: "19rem",
                objectFit: "cover",
                display: "block",
              }}
            />
            <img
              src="/assets/photos/fa-zone-pickleball.jpg"
              alt="FA Zone multi-sport court surface, paddle, and net in Thunderbird, North Caloocan"
              style={{
                width: "100%",
                height: "19rem",
                objectFit: "cover",
                display: "block",
              }}
            />
          </div>
          <div style={{ padding: "1.25rem 1.5rem" }}>
            <h2 style={{ margin: "0 0 0.4rem", fontSize: "1.2rem", fontWeight: 700 }}>
              Thunderbird court &amp; jump testing bay
            </h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.55 }}>
              Equipped with a regulation 3.05 m (10 ft) basketball rim, volleyball net setup, Vertec jump testing bay, and barbell/trap-bar lifting zone in Thunderbird, North Caloocan.
            </p>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gap: "1rem",
            alignContent: "start",
          }}
        >
          <article
            style={{
              padding: "1.25rem 1.5rem",
              borderRadius: "0.75rem",
              background: "var(--fa-surface)",
              border: "1px solid var(--fa-border)",
              display: "grid",
              gap: "0.5rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--fa-green)" }}>
              <Icon name="pin" size={18} />
              <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "var(--fa-white)" }}>
                North Caloocan address
              </h2>
            </div>
            <address style={{ fontStyle: "normal", display: "grid", gap: "0.15rem", fontSize: "0.9rem", color: "var(--fa-text-secondary)" }}>
              {BUSINESS.addressLines.map((l) => (
                <span key={l}>{l}</span>
              ))}
            </address>
            <a
              className="text-link"
              href={BUSINESS.mapsLink}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: "0.86rem", marginTop: "0.25rem" }}
            >
              Open in Google Maps <Icon name="external" size={15} />
            </a>
          </article>

          <article
            style={{
              padding: "1.25rem 1.5rem",
              borderRadius: "0.75rem",
              background: "var(--fa-surface)",
              border: "1px solid var(--fa-border)",
              display: "grid",
              gap: "0.5rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--fa-green)" }}>
              <Icon name="clock" size={18} />
              <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "var(--fa-white)" }}>
                Operating hours
              </h2>
            </div>
            <ul className="hours" style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: "0.35rem", fontSize: "0.88rem" }}>
              {BUSINESS.hours.map((h) => (
                <li key={h.days} style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
                  <span className="muted">{h.days}</span>
                  <strong>{h.time}</strong>
                </li>
              ))}
            </ul>
            <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.82rem" }}>
              Check in at the front desk 15 minutes before your booked time slot.
            </p>
          </article>

          <article
            style={{
              padding: "1.25rem 1.5rem",
              borderRadius: "0.75rem",
              background: "var(--fa-surface)",
              border: "1px solid var(--fa-border)",
              display: "grid",
              gap: "0.6rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--fa-green)" }}>
              <Icon name="messenger" size={18} />
              <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "var(--fa-white)" }}>
                Official messaging &amp; front desk
              </h2>
            </div>
            {(BUSINESS.phone || BUSINESS.email) && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", fontSize: "0.9rem" }}>
                {BUSINESS.phone && BUSINESS.phoneHref && (
                  <a className="contact-line" href={BUSINESS.phoneHref}>
                    {BUSINESS.phone}
                  </a>
                )}
                {BUSINESS.email && (
                  <a className="contact-line" href={`mailto:${BUSINESS.email}`}>
                    {BUSINESS.email}
                  </a>
                )}
              </div>
            )}
            <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
              Message FA Zone on Facebook Messenger for gate entry questions or schedule coordination.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
              <a
                className="fa-btn fa-btn--primary fa-btn--small"
                href={MESSENGER_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="messenger" size={16} /> Message on Messenger
              </a>
              <a
                className="fa-btn fa-btn--ghost fa-btn--small"
                href={FACEBOOK_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="facebook" size={16} /> Facebook Page
              </a>
            </div>
          </article>
        </div>
      </section>

      <section className="dir-map" aria-label="North Caloocan facility map">
        <iframe
          title="FA Zone Thunderbird North Caloocan on Google Maps"
          src={BUSINESS.mapsEmbed}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
          style={{ filter: "none" }}
        />
      </section>

      <section className="dir-directions" aria-labelledby="dir-title">
        <h2 className="section-title" id="dir-title">
          Landmarks, parking &amp; transit guide
        </h2>
        <div className="dir-columns">
          <article>
            <h3>
              <Icon name="navigation" size={20} /> Nearby landmarks
            </h3>
            <ul>
              {BUSINESS.landmarks.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </article>
          <article>
            <h3>
              <Icon name="car" size={20} /> On-site parking
            </h3>
            <ul>
              {BUSINESS.parking.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </article>
          <article>
            <h3>
              <Icon name="bus" size={20} /> Commute &amp; ride-hail
            </h3>
            <ul>
              {BUSINESS.transport.map((t) => (
                <li key={t.mode}>
                  <strong>{t.mode}.</strong> {t.text}
                </li>
              ))}
            </ul>
          </article>
        </div>
      </section>
    </div>
  );
}
