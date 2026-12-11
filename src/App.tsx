import { useEffect, useState } from "react";
import { Icon, type IconName } from "./components/Icons";
import { BUSINESS, COACHES, FACEBOOK_URL, MESSENGER_URL } from "./config";
import { BOOKING_PROGRAMS, COURT_RENTAL_PROGRAMS, type BookingState, EMPTY_BOOKING, peso, TRAINING_PROGRAMS } from "./data";
import Admin from "./pages/Admin";
import Booking from "./pages/Booking";
import Contact from "./pages/Contact";
import Dashboard from "./pages/Dashboard";
import DeficitTest, { type CalcPrefill } from "./pages/DeficitTest";
import Directory from "./pages/Directory";
import Measure from "./pages/Measure";
import Payment from "./pages/Payment";
import Success from "./pages/Success";
import { parseHashParams, type Route, useRoute } from "./router";
import type { CoachId, ProgramId } from "./data";

const FAQS: [string, string][] = [
  [
    "What equipment do I need for the 8-week digital jump program?",
    "Every phase offers bodyweight court progressions, home dumbbell options, and barbell or trap-bar gym tracks. You switch tracks inside the Athlete Portal based on your training setup.",
  ],
  [
    "Can I train if I have jumper's knee, patellar tendon pain, or shin splints?",
    "Yes. When your morning pain score reaches 3/10 or higher, your track shifts to Patellar & Quad Tendon Pain-Relief or Achilles & Shin Splint Elasticity with 45-second isometric holds and tempo loading.",
  ],
  [
    "How do in-season adjustments work during varsity or league schedules?",
    "Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza adjust weekly plyometric contact totals and heavy lift volume around your game days so your legs stay fresh.",
  ],
  [
    "How does the 30-day vertical and 7-day knee pain guarantee work?",
    "Log your scheduled workouts and check-in jump measurements through Week 4. If morning tendon pain stays flat past 7 days or your logged vertical stalls after 30 days, coaches extend your Athlete Portal access and schedule a 1-on-1 mechanics audit at no charge.",
  ],
  [
    "Which payment methods carry zero extra fee?",
    "QR Ph, GCash, Maya, and BPI/UnionBank/GoTyme InstaPay bank transfers carry ₱0 surcharge from FA Zone. Submit your transfer reference number at checkout so coaches confirm your booking.",
  ],
  [
    "Do you offer private 1-on-1 coaching without group classes?",
    "Yes. Every in-person FA Zone program runs 1-on-1 or max 2 athletes (Assessments, First-Dunk Clinic, Private Flight Coaching, and Hybrid Flight Pass) at our Thunderbird, North Caloocan court.",
  ],
];

const SYSTEM_COMPONENTS: [string, string][] = [
  [
    "Custom weekly programming",
    "Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza set your weekly lifts and plyometrics from your takeoff style, strength base, and tendon history.",
  ],
  [
    "Tendon pain progressions",
    "Targeted isometric holds and slow-tempo loading calm jumper's knee and Achilles stiffness before heavy plyometrics return.",
  ],
  [
    "Frame-by-frame video review",
    "Send your approach jump and lift clips for breakdowns on penultimate stride, plant angle, and arm swing timing.",
  ],
  [
    "Thunderbird court & remote portal",
    "Train face-to-face on our North Caloocan court with Vertec measurements or follow your 8-week schedule from your phone.",
  ],
];

const STUDIO_HIGHLIGHTS: readonly [string, string][] = [
  ["3 Coaches", "Flight, Ralph & Chen on deck"],
  ["1 to 2 Max", "Athletes per in-person court slot"],
  ["Mon to Sat", "8:00 AM–8:00 PM · N. Caloocan"],
  ["₱0 Extra Fee", "QR Ph, GCash, Maya & PH transfers"],
];

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

type NavItem = { label: string; route: Route; section?: string; icon: IconName };

// 6 concise top links fit cleanly inside 1024px desktop viewports with zero clipping.
// Admin stays unlisted publicly behind direct URL `#/admin` + server login.
const NAV: NavItem[] = [
  { label: "Programs", route: "home", section: "jump-training", icon: "jump" },
  { label: "Coaches", route: "home", section: "coaches", icon: "user" },
  { label: "Deficit Test", route: "deficit", icon: "chart" },
  { label: "Jump Analyzer", route: "measure", icon: "jump" },
  { label: "Location", route: "directory", icon: "pin" },
  { label: "Portal", route: "dashboard", icon: "shield" },
];

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "brand-lockup brand-lockup--compact" : "brand-lockup"}>
      <img src="/assets/fa-zone-logo.jpg" alt="FA Zone" />
      <div>
        <p className="brand-name">FA ZONE</p>
        <p className="brand-tagline">JUMP TRAINING WITH FACILITY</p>
      </div>
    </div>
  );
}

function Home({
  book,
  go,
}: {
  book: (program?: ProgramId, coachId?: CoachId, calcPrefill?: CalcPrefill) => void;
  go: (r: Route) => void;
}) {
  return (
    <main className="thp-main">
      {/* Section 1: Hero */}
      <section id="home" className="thp-hero">
        <div className="thp-hero-inner">
          <h1 className="thp-hero-title">Jump higher in 30 days, pain free.</h1>
          <p className="thp-hero-copy">
            Structured jump programming, technique video reviews with Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza, and tendon pain protocols. Train in person at Thunderbird, North Caloocan or follow our 8-week system on your phone.
          </p>
          <div className="thp-hero-actions">
            <button
              type="button"
              onClick={() => book()}
              className="fa-btn fa-btn--primary fa-btn--large cta-button"
            >
              Book Your Session
            </button>
            <button
              type="button"
              onClick={() => go("deficit")}
              className="fa-btn fa-btn--ghost fa-btn--large secondary-button"
            >
              Take the Deficit Test
            </button>
          </div>
          <p className="thp-hero-note">
            Includes free portal extension and a 1-on-1 mechanics audit if logged jumps stall after 30 days.
          </p>
        </div>

        <figure className="thp-hero-frame">
          <div className="thp-hero-gallery">
            <img
              src="/assets/photos/fa-zone-facility.jpg"
              alt="FA Zone basketball and multi-sport jump court facility in Thunderbird, North Caloocan"
            />
            <img
              src="/assets/photos/fa-zone-pickleball.jpg"
              alt="FA Zone multi-sport court surface, paddle, and net in Thunderbird, North Caloocan"
            />
          </div>
          <figcaption className="thp-hero-caption">
            FA Zone Court Facility · Thunderbird, North Caloocan · Open Mon-Sat, 8:00 AM - 8:00 PM
          </figcaption>
        </figure>

        <div className="thp-stats-grid" aria-label="Facility overview">
          {STUDIO_HIGHLIGHTS.map(([value, detail]) => (
            <div className="thp-stat-card" key={value}>
              <strong>{value}</strong>
              <span>{detail}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: System (3-column layout adapted from REVAMP Fitness) */}
      <section id="system" className="section thp-section">
        <div className="section-heading" data-reveal="">
          <h2 className="section-title">The system we use</h2>
          <p className="section-copy">
            Four components built for basketball hoopers and volleyball spikers chasing higher reach.
          </p>
        </div>
        <div className="thp-why-grid">
          <div className="thp-why-col">
            {SYSTEM_COMPONENTS.slice(0, 2).map(([title, text], idx) => (
              <div className="feature-card" key={title} data-reveal="" data-delay={String(idx)}>
                <h3 className="card-title">{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>

          <figure className="thp-why-photo" data-reveal="" data-delay="1">
            <img
              src="/assets/photos/basketball-training.jpg"
              alt="Athlete performing court footwork and takeoff drills inside indoor court"
            />
            <figcaption>
              Approach mechanics, force output, and tendon tracking working together.
            </figcaption>
          </figure>

          <div className="thp-why-col">
            {SYSTEM_COMPONENTS.slice(2, 4).map(([title, text], idx) => (
              <div className="feature-card" key={title} data-reveal="" data-delay={String(idx + 1)}>
                <h3 className="card-title">{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="thp-why-actions" data-reveal="">
          <button
            type="button"
            onClick={() => book("assessment", "flight")}
            className="fa-btn fa-btn--primary"
          >
            Start with Assessment ({peso(500)})
          </button>
        </div>
      </section>

      {/* Section 3: Coaches */}
      <section id="coaches" className="section thp-section">
        <div className="section-heading" data-reveal="">
          <h2 className="section-title">Our coaches</h2>
        </div>
        <div className="coach-grid">
          {COACHES.map((coach, idx) => {
            const shortName = coach.name.replace("Coach ", "");
            const defaultProg: ProgramId =
              coach.id === "ralph" ? "training" : coach.id === "chen" ? "private" : "assessment";
            return (
              <article className="coach-card" key={coach.id} data-reveal="" data-delay={String(idx % 3)}>
                <div className="coach-media">
                  <img src={coach.avatar} alt={coach.name} />
                </div>
                <div className="coach-body">
                  <h3 className="card-title">{coach.name}</h3>
                  <p className="coach-role">{coach.role}</p>
                  <p className="coach-bio">{coach.bio}</p>
                  <button
                    type="button"
                    className="fa-btn fa-btn--ghost fa-btn--block"
                    onClick={() => book(defaultProg, coach.id)}
                  >
                    Book with {shortName}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 4: Programs & Pricing (Featured Assessment banner + symmetric 2x2 grid + Court Rentals) */}
      <section id="jump-training" className="section thp-section">
        <div className="section-heading" data-reveal="">
          <h2 className="section-title">Programs and court sessions</h2>
          <p className="section-copy">
            Book a 1-on-1 North Caloocan court session or unlock the 8-week digital program. QR Ph, GCash, Maya, and Philippine bank transfers carry zero surcharge.
          </p>
        </div>
        {(() => {
          const featuredProg = TRAINING_PROGRAMS.find((p) => p.id === "assessment");
          const coreGridPrograms = TRAINING_PROGRAMS.filter((p) => p.id !== "assessment");
          return (
            <div className="thp-program-stack">
              {featuredProg && (
                <article
                  className="program-card thp-program-card thp-program-card--featured thp-program-featured-banner"
                  data-reveal=""
                >
                  <div className="thp-program-featured-banner__main">
                    <span className="thp-featured-badge">Recommended Start · Best First Step</span>
                    <div className="thp-program-top">
                      <span className="thp-program-meta">{featuredProg.duration}</span>
                      <strong className="thp-program-price">{peso(featuredProg.price)}</strong>
                    </div>
                    <h3 className="card-title">{featuredProg.name}</h3>
                    <p className="thp-program-blurb">{featuredProg.blurb}</p>
                  </div>
                  <div className="thp-program-featured-banner__side">
                    <ul className="thp-program-list">
                      {featuredProg.deliverables.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => book(featuredProg.id, featuredProg.defaultCoachId)}
                      className="fa-btn fa-btn--primary cta-button fa-btn--block"
                    >
                      Start with Assessment ({peso(featuredProg.price)})
                    </button>
                  </div>
                </article>
              )}

              <div className="program-grid thp-program-grid-four">
                {coreGridPrograms.map((program, idx) => (
                  <article
                    className="program-card thp-program-card"
                    key={program.id}
                    data-reveal=""
                    data-delay={String(idx % 2)}
                  >
                    <div className="thp-program-top">
                      <span className="thp-program-meta">{program.duration}</span>
                      <strong className="thp-program-price">{peso(program.price)}</strong>
                    </div>
                    <h3 className="card-title">{program.name}</h3>
                    <p className="thp-program-blurb">{program.blurb}</p>
                    <ul className="thp-program-list">
                      {program.deliverables.slice(0, 3).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => book(program.id, program.defaultCoachId)}
                      className="fa-btn fa-btn--primary fa-btn--block"
                    >
                      Select program
                    </button>
                  </article>
                ))}
              </div>
            </div>
          );
        })()}

        <div id="court-rentals" className="thp-court-rentals">
          <div className="thp-court-rentals__head" data-reveal="">
            <div>
              <p className="eyebrow">Thunderbird facility hourly rentals</p>
              <h3 className="section-title" style={{ fontSize: "clamp(1.35rem, 2.5vw, 1.85rem)", margin: 0 }}>
                Book the Pickleball Court or Basketball Half-Court
              </h3>
            </div>
            <p className="section-copy" style={{ margin: 0 }}>
              Rent the court slab by the hour with zero double-booking against coaching sessions.
            </p>
          </div>
          <div className="thp-court-grid">
            {COURT_RENTAL_PROGRAMS.map((rental, idx) => (
              <article
                className="program-card thp-program-card"
                key={rental.id}
                data-reveal=""
                data-delay={String(idx)}
              >
                <div className="thp-program-top">
                  <span className="thp-program-meta">{rental.duration}</span>
                  <strong className="thp-program-price">{peso(rental.price)}</strong>
                </div>
                <h3 className="card-title">{rental.name}</h3>
                <p className="thp-program-blurb">{rental.blurb}</p>
                <ul className="thp-program-list">
                  {rental.deliverables.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => book(rental.id, rental.defaultCoachId)}
                  className="fa-btn fa-btn--ghost fa-btn--block"
                >
                  Reserve {rental.id === "pickleball" ? "Pickleball Court" : "Half-Court"}
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Section 5: Deficit Test Callout */}
      <section id="deficit-test" className="section thp-section">
        <div className="thp-deficit-callout" data-reveal="">
          <div className="thp-deficit-callout__left">
            <p className="eyebrow">Free 5-minute diagnostic</p>
            <h2 className="section-title">Find your vertical jump deficit</h2>
            <p className="section-copy">
              Identify your main bottleneck in centimeters and inches: lower-body strength, tendon elasticity, approach mechanics, or tendon pain.
            </p>
            <div className="thp-deficit-callout__action">
              <button type="button" className="fa-btn fa-btn--primary" onClick={() => go("deficit")}>
                Take the deficit test
              </button>
            </div>
          </div>

          <div className="thp-deficit-callout__right">
            <p className="thp-deficit-list-title">What your report shows:</p>
            <ul className="thp-deficit-checklist">
              <li>Your primary vertical limiter</li>
              <li>Approach vs. standing jump gain</li>
              <li>Squat &amp; power clean force ratios</li>
              <li>Recommended FA Zone program &amp; coach</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Section 6: Sticky 2-Column FAQ */}
      <section id="faq" className="section thp-section thp-faq-section">
        <div className="thp-faq-split">
          <aside className="thp-faq-intro">
            <p className="eyebrow">Common questions</p>
            <h2 className="section-title">Still have questions?</h2>
            <p>
              Ask Coach Flight Albiso, Coach Ralph Carillo, or Coach Chen Mendoza about jumper's knee safety, age waivers, court shoes, or scheduling in North Caloocan.
            </p>
            <div className="thp-faq-intro-actions">
              <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => go("contact")}>
                Message Coaches
              </button>
              <button
                type="button"
                className="fa-btn fa-btn--ghost fa-btn--small"
                onClick={() => book("assessment", "flight")}
              >
                Book Assessment
              </button>
            </div>
          </aside>

          <div className="faq-list thp-faq-list" data-reveal="">
            {FAQS.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  <span>{question}</span>
                  <i aria-hidden="true">+</i>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Section 7: Final Bottom Conversion Banner */}
      <section id="ready-cta" className="section thp-section">
        <div className="thp-final-cta" data-reveal="">
          <p className="eyebrow">Thunderbird, North Caloocan · 8-Week Portal</p>
          <h2 className="section-title">
            Start with a 60-minute assessment or unlock the 8-week program today.
          </h2>
          <p className="section-copy">
            Reserve a verified court slot on Vertec or start the remote jump curriculum from home with ₱0 transfer fees.
          </p>
          <div className="thp-final-cta__actions">
            <button type="button" className="fa-btn fa-btn--primary fa-btn--large cta-button" onClick={() => book()}>
              Book Your Session
            </button>
            <button type="button" className="fa-btn fa-btn--ghost fa-btn--large" onClick={() => go("deficit")}>
              Take the Deficit Test
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}

export default function App() {
  const [route, go] = useRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [booking, setBooking] = useState<BookingState>(EMPTY_BOOKING);
  const [step, setStep] = useState(0);
  const [pendingSection, setPendingSection] = useState<string | null>(null);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [activeHomeSection, setActiveHomeSection] = useState<string | null>(null);

  const update = (patch: Partial<BookingState>) => setBooking((b) => ({ ...b, ...patch }));

  // Capture omnichannel deep-link params (?src=messenger|ig|tiktok|walkin&program=...&coach=...)
  useEffect(() => {
    const applyDeepLink = () => {
      const params = parseHashParams();
      if (!params.src && !params.program && !params.coach) return;
      setBooking((prev) => {
        const nextSource = params.src
          ? params.src.toLowerCase() === "ig" || params.src.toLowerCase() === "instagram"
            ? "instagram"
            : params.src.toLowerCase() === "tt" || params.src.toLowerCase() === "tiktok"
              ? "tiktok"
              : params.src.toLowerCase() === "messenger" || params.src.toLowerCase() === "msg"
                ? "messenger"
                : params.src.toLowerCase() === "fb" || params.src.toLowerCase() === "facebook"
                  ? "facebook"
                  : params.src.toLowerCase() === "walkin" || params.src.toLowerCase() === "qr"
                    ? "walkin"
                    : "web"
          : prev.athlete.sourceChannel;

        const validCoach =
          params.coach === "flight" || params.coach === "ralph" || params.coach === "chen"
            ? (params.coach as CoachId)
            : prev.athlete.coachId;

        const matchedProg = BOOKING_PROGRAMS.find((p) => p.id === params.program);
        return {
          ...prev,
          programId: matchedProg ? matchedProg.id : prev.programId,
          athlete: {
            ...prev.athlete,
            sourceChannel: nextSource,
            coachId: validCoach,
          },
        };
      });
    };
    applyDeepLink();
    window.addEventListener("hashchange", applyDeepLink);
    return () => window.removeEventListener("hashchange", applyDeepLink);
  }, []);

  // Reset finished booking state cleanly when re-entering `#/book` without parameters
  useEffect(() => {
    if (route === "book" && booking.bookingNumber) {
      setBooking(EMPTY_BOOKING);
      setStep(0);
    }
  }, [route, booking.bookingNumber]);

  const book = (programId?: ProgramId, coachId?: CoachId, calcPrefill?: CalcPrefill) => {
    setMenuOpen(false);
    const matched = programId ? BOOKING_PROGRAMS.find((p) => p.id === programId) : undefined;
    const resetAll = Boolean(booking.bookingNumber);
    const baseState = resetAll ? EMPTY_BOOKING : booking;

    const nextAthlete = {
      ...baseState.athlete,
      ...(coachId ? { coachId } : {}),
      ...(calcPrefill
        ? {
            height: calcPrefill.height || baseState.athlete.height,
            weight: calcPrefill.weight || baseState.athlete.weight,
            age: calcPrefill.age || baseState.athlete.age,
            standingReach: calcPrefill.standingReach || baseState.athlete.standingReach,
            currentVertical: calcPrefill.currentVertical || baseState.athlete.currentVertical,
          }
        : {}),
    };

    if (matched?.mode === "DIGITAL_PROGRAM") {
      const manilaTodayIso = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      setBooking({
        ...baseState,
        bookingNumber: null,
        programId: matched.id,
        date: manilaTodayIso,
        time: "Instant Portal Unlock",
        method: "qrph",
        athlete: nextAthlete,
      });
      setStep(3);
    } else {
      setBooking({
        ...baseState,
        bookingNumber: null,
        programId: programId ?? (resetAll ? null : baseState.programId),
        time:
          programId && baseState.time === "Instant Portal Unlock"
            ? null
            : baseState.time,
        athlete: nextAthlete,
      });
      setStep(programId ? 1 : 0);
    }
    go("book");
  };

  const goSection = (id: string) => {
    setMenuOpen(false);
    if (route === "home") {
      setActiveHomeSection(id === "coaches" || id === "jump-training" ? id : null);
      scrollToId(id);
    } else {
      setPendingSection(id);
      go("home");
    }
  };

  const openNav = (item: NavItem) => {
    setMenuOpen(false);
    if (item.section) goSection(item.section);
    else go(item.route);
  };

  useEffect(() => {
    if (route === "home" && pendingSection) {
      const id = pendingSection;
      setPendingSection(null);
      setActiveHomeSection(id === "coaches" || id === "jump-training" ? id : null);
      requestAnimationFrame(() => requestAnimationFrame(() => scrollToId(id)));
    }
  }, [route, pendingSection]);

  // Header scroll elevation + live Home section scroll-spy
  useEffect(() => {
    const updateScrollNav = () => {
      setHeaderScrolled(window.scrollY > 18);
      if (route !== "home") {
        setActiveHomeSection(null);
        return;
      }
      const probe = Math.min(window.innerHeight * 0.36, 220);
      const deficitEl = document.getElementById("deficit-test");
      const programsEl = document.getElementById("jump-training");
      const coachesEl = document.getElementById("coaches");
      if (deficitEl && deficitEl.getBoundingClientRect().top <= probe) {
        setActiveHomeSection(null);
        return;
      }
      if (programsEl) {
        const pr = programsEl.getBoundingClientRect();
        if (pr.top <= probe && pr.bottom > 96) {
          setActiveHomeSection("jump-training");
          return;
        }
      }
      if (coachesEl) {
        const cr = coachesEl.getBoundingClientRect();
        if (cr.top <= probe && cr.bottom > 96) {
          setActiveHomeSection("coaches");
          return;
        }
      }
      setActiveHomeSection(null);
    };

    updateScrollNav();
    window.addEventListener("scroll", updateScrollNav, { passive: true });
    return () => window.removeEventListener("scroll", updateScrollNav);
  }, [route]);

  // Fast, reduced-motion-safe scroll reveals (modeled cleanly without dimmed lag)
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (nodes.length === 0) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || typeof IntersectionObserver === "undefined") {
      document.documentElement.classList.remove("fa-motion");
      for (const node of nodes) node.classList.add("is-visible");
      return;
    }

    document.documentElement.classList.add("fa-motion");

    const revealInView = () => {
      const cutoff = window.innerHeight * 0.96;
      for (const node of nodes) {
        if (node.classList.contains("is-visible")) continue;
        const rect = node.getBoundingClientRect();
        if (rect.top <= cutoff) {
          node.classList.add("is-visible");
        }
      }
    };

    revealInView();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -32px 0px" }
    );

    for (const node of nodes) {
      if (!node.classList.contains("is-visible")) {
        observer.observe(node);
      }
    }

    window.addEventListener("scroll", revealInView, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", revealInView);
    };
  }, [route]);

  useEffect(() => {
    document.body.style.overflow = menuOpen || legalOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen, legalOpen]);

  const inFlow = route === "book" || route === "payment" || route === "success";
  const pageTitle: Record<Route, string> = {
    home: "FA Zone",
    book: "Book Session",
    payment: "Checkout Verification",
    success: "Booking Pass",
    dashboard: "Athlete Portal",
    directory: "North Caloocan Court",
    contact: "Contact Coaches",
    admin: "Coach Admin",
    measure: "Jump & RSI Analyzer",
    deficit: "Deficit Diagnosis",
  };

  const appBack = () => {
    if (route === "payment") go("book");
    else if (route === "book" && step > 0) setStep(step - 1);
    else go("home");
  };

  const mobileTabs = [
    { label: "Home", icon: "home" as const, active: route === "home", onClick: () => go("home") },
    { label: "Deficit", icon: "chart" as const, active: route === "deficit", onClick: () => go("deficit") },
    { label: "Book", icon: "book" as const, active: route === "book", onClick: () => book() },
    { label: "Portal", icon: "shield" as const, active: route === "dashboard", onClick: () => go("dashboard") },
    { label: "Menu", icon: "menu" as const, active: menuOpen, onClick: () => setMenuOpen(true) },
  ];

  return (
    <div className={inFlow ? "site-shell site-shell--flow" : "site-shell site-shell--tabs"}>
      <header
        className={`${route === "home" ? "site-header" : "site-header site-header--page"}${
          headerScrolled ? " is-scrolled" : ""
        }`}
      >
        {route !== "home" && (
          <button type="button" className="appbar-back" aria-label="Back" onClick={appBack}>
            <Icon name="back" size={22} />
          </button>
        )}
        <button type="button" className="brand-button" aria-label="FA Zone home" onClick={() => go("home")}>
          <Logo compact />
        </button>
        {route !== "home" && <span className="appbar-title">{pageTitle[route]}</span>}

        <nav className="nav-desktop" aria-label="Main navigation">
          {NAV.map((item) => {
            const isActive = item.section
              ? route === "home" && activeHomeSection === item.section
              : route === item.route;
            return (
              <button
                type="button"
                key={item.label}
                onClick={() => openNav(item)}
                aria-current={isActive ? (item.section ? "true" : "page") : undefined}
                className={`fa-btn fa-btn--small nav-button${isActive ? " is-active" : ""}`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="header-actions">
          <button type="button" onClick={() => book()} className="fa-btn fa-btn--primary fa-btn--small cta-button header-cta">
            Book Session
          </button>
          <button
            type="button"
            className="app-menu-btn"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Icon name="menu" size={24} />
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="menu-sheet" role="dialog" aria-modal="true" aria-label="Mobile menu">
          <div className="menu-top">
            <Logo compact />
            <button
              type="button"
              className="app-menu-btn app-menu-btn--show"
              aria-label="Close menu"
              onClick={() => setMenuOpen(false)}
            >
              <Icon name="close" size={24} />
            </button>
          </div>
          <nav className="menu-list" aria-label="Full navigation">
            <button
              type="button"
              className="menu-link"
              onClick={() => {
                setMenuOpen(false);
                go("home");
              }}
            >
              <Icon name="home" size={22} />
              <span>Home</span>
              <Icon name="chevron" size={18} />
            </button>
            {NAV.map((item) => (
              <button type="button" key={item.label} className="menu-link" onClick={() => openNav(item)}>
                <Icon name={item.icon} size={22} />
                <span>{item.label}</span>
                <Icon name="chevron" size={18} />
              </button>
            ))}
            <button
              type="button"
              className="menu-link"
              onClick={() => {
                setMenuOpen(false);
                go("contact");
              }}
            >
              <Icon name="messenger" size={22} />
              <span>Contact Coaches</span>
              <Icon name="chevron" size={18} />
            </button>
          </nav>
          <div className="menu-foot">
            <button type="button" className="fa-btn fa-btn--primary fa-btn--block fa-btn--large" onClick={() => book()}>
              Book Session
            </button>
          </div>
        </div>
      )}

      {legalOpen && (
        <div className="menu-sheet" role="dialog" aria-modal="true" aria-label="Privacy and Terms">
          <div className="menu-top">
            <strong>FA Zone · Privacy, Waiver &amp; Training Policy</strong>
            <button
              type="button"
              className="app-menu-btn app-menu-btn--show"
              aria-label="Close privacy notice"
              onClick={() => setLegalOpen(false)}
            >
              <Icon name="close" size={24} />
            </button>
          </div>
          <div style={{ maxWidth: "44rem", margin: "2rem auto", display: "grid", gap: "0.95rem", color: "var(--fa-text-secondary)", lineHeight: 1.6 }}>
            <h2 style={{ color: "var(--fa-white)", margin: 0 }}>Philippine Data Privacy (RA 10173), Waiver &amp; Terms</h2>
            <p style={{ margin: 0 }}>
              <strong>Personal &amp; Sensitive Data Collection:</strong> FA Zone collects athlete names, contact details, age, guardian identity (when under 18), anthropometric metrics, and morning tendon soreness scores solely under your consent to run coaching assessments, manage North Caloocan court scheduling, and sync your 8-Week Athlete Portal.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Processors, Retention &amp; Your Rights:</strong> Website APIs and records run on Vercel and Supabase PostgreSQL, with bot protection via Cloudflare Turnstile (when active) and transactional emails via TLS SMTP or Resend. Unpaid checkout holds expire automatically after 25 minutes. Contact{BUSINESS.email ? ` ${BUSINESS.email}` : ""}{BUSINESS.phone ? ` / ${BUSINESS.phone}` : ""} via our official Messenger page to access, correct, or erase your records.
            </p>
            <p style={{ margin: 0 }}>
              <strong>All-Ages Participation (Ages 4-99):</strong> All ages are welcome. Athletes under 18 require parent or legal guardian consent, full name, and mobile contact on both bookings and contact inquiries.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Physical Assumption-of-Risk &amp; Non-Medical Disclaimer:</strong> Jump and strength training carry normal exercise exertion risks. Tendon pain scales and rehab stages support load management and do not replace medical diagnosis or physiotherapy; consult a licensed physician for acute injury or persistent pain.
            </p>
            <p style={{ margin: 0 }}>
              <strong>100% Online Transfers &amp; Guarantee:</strong> Bookings settle online via QR Ph, GCash, Maya, or InstaPay/PESONet bank transfers at 0% extra fee (cash holds are inactive). Complete scheduled sessions and weekly jump logs for guarantee eligibility; message at least 4 hours ahead on Messenger to reschedule court slots.
            </p>
          </div>
        </div>
      )}

      <div key={route} className="fa-route-view">
        {route === "home" && <Home book={book} go={go} />}
        {route === "book" && <Booking booking={booking} update={update} step={step} setStep={setStep} go={go} />}
        {route === "payment" && <Payment booking={booking} update={update} setStep={setStep} go={go} />}
        {route === "success" && <Success booking={booking} go={go} />}
        {route === "dashboard" && (
          <Dashboard
            booking={booking}
            go={go}
            onPortalSignOut={() =>
              setBooking((prev) => ({
                ...prev,
                bookingNumber: null,
              }))
            }
          />
        )}
        {route === "directory" && <Directory go={go} />}
        {route === "contact" && <Contact go={go} />}
        {route === "admin" && <Admin go={go} book={book} />}
        {route === "measure" && <Measure go={go} book={book} />}
        {route === "deficit" && <DeficitTest go={go} book={book} />}
      </div>

      <footer className="site-footer">
        <div className="footer-brand">
          <Logo />
          <p>
            Thunderbird, North Caloocan jump training facility and 8-week vertical jump curriculum coached by Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza.
          </p>
          <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => book()}>
            Book Session
          </button>
        </div>
        <div>
          <p className="footer-title">Navigation</p>
          {NAV.map((item) => (
            <button type="button" key={item.label} onClick={() => openNav(item)}>
              {item.label}
            </button>
          ))}
          <button type="button" onClick={() => go("contact")}>
            Contact Coaches
          </button>
        </div>
        <div>
          <p className="footer-title">North Caloocan court</p>
          <address className="footer-address">
            {BUSINESS.addressLines.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </address>
          <span>{BUSINESS.hours[0].days}</span>
          <span>{BUSINESS.hours[0].time}</span>
          <a href={BUSINESS.mapsLink} target="_blank" rel="noopener noreferrer">
            Open in Google Maps
          </a>
        </div>
        <div>
          <p className="footer-title">Official channels</p>
          {BUSINESS.phone && BUSINESS.phoneHref && <a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a>}
          {BUSINESS.email && <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>}
          <a href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer">
            FA Zone Facebook Page
          </a>
          <a href={MESSENGER_URL} target="_blank" rel="noopener noreferrer">
            Messenger Direct Link
          </a>
          <div className="socials">
            <a className="social-icon" href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer" aria-label="Facebook">
              <Icon name="facebook" size={20} />
            </a>
            <a className="social-icon" href={MESSENGER_URL} target="_blank" rel="noopener noreferrer" aria-label="Messenger">
              <Icon name="messenger" size={20} />
            </a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} FA Zone · Thunderbird, North Caloocan</span>
          <button type="button" onClick={() => setLegalOpen(true)}>
            Privacy (RA 10173) &amp; Policy
          </button>
        </div>
      </footer>

      {!inFlow && (
        <nav className="tabbar" aria-label="Quick navigation">
          {mobileTabs.map((t) => (
            <button
              type="button"
              key={t.label}
              className={`tab${t.active ? " is-active" : ""}${t.label === "Book" ? " tab--primary" : ""}`}
              onClick={t.onClick}
            >
              <span className="tab-icon" aria-hidden="true">
                <Icon name={t.icon} size={22} />
              </span>
              <span className="tab-label">{t.label}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
