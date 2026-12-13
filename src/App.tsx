import { useCallback, useEffect, useState } from "react";
import { Icon } from "./components/Icons";
import { BUSINESS, COACHES, type CoachId, FACEBOOK_URL, MESSENGER_URL } from "./config";
import {
  type BookingState,
  EMPTY_BOOKING,
  FLAGSHIP_PROGRAM,
  peso,
  type ProgramId,
} from "./data";
import { TIER_OVERVIEWS } from "./data/programSystem";
import { authGetSession, type PublicAthleteAccount } from "./lib/api";
import { registerPwaLifecycle } from "./lib/pwa";
import Admin from "./pages/Admin";
import AppWorkspace from "./pages/AppWorkspace";
import AuthPage from "./pages/AuthPage";
import Contact from "./pages/Contact";
import DeficitTest, { type CalcPrefill } from "./pages/DeficitTest";
import Enroll from "./pages/Enroll";
import Measure from "./pages/Measure";
import Payment from "./pages/Payment";
import Success from "./pages/Success";
import { type Route, useRoute } from "./router";

export default function App() {
  const { route, go } = useRoute();
  const [account, setAccount] = useState<PublicAthleteAccount | null>(null);
  const [booking, setBooking] = useState<BookingState>(EMPTY_BOOKING);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const updateBooking = useCallback((patch: Partial<BookingState>) => {
    setBooking((prev) => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    registerPwaLifecycle();
    authGetSession()
      .then((res) => {
        if (res.authenticated && res.account) {
          setAccount(res.account);
        }
      })
      .catch(() => {});
  }, []);

  const handleBookFromDeficit = useCallback(
    (programId?: ProgramId, coachId?: CoachId, calcPrefill?: CalcPrefill) => {
      setBooking((prev) => ({
        ...prev,
        programId: programId ?? FLAGSHIP_PROGRAM.id,
        athlete: {
          ...prev.athlete,
          coachId: coachId ?? prev.athlete.coachId,
          height: calcPrefill?.height || prev.athlete.height,
          weight: calcPrefill?.weight || prev.athlete.weight,
          age: calcPrefill?.age || prev.athlete.age,
          standingReach: calcPrefill?.standingReach || prev.athlete.standingReach,
          currentVertical: calcPrefill?.currentVertical || prev.athlete.currentVertical,
        },
      }));
      go("enroll");
    },
    [go]
  );

  const navJumpToSection = (sectionId: string) => {
    setMenuOpen(false);
    if (route !== "home") {
      go("home");
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="app-root">
      {/* Frosted Obsidian Navigation Header */}
      <header className="site-header">
        <div className="site-header__inner">
          <a
            href="#/"
            className="brand-lockup"
            onClick={(e) => {
              e.preventDefault();
              setMenuOpen(false);
              go("home");
            }}
          >
            <img
              src="/assets/fa-zone-mark.png"
              alt="FA Zone Mark"
              className="brand-lockup__img"
            />
            <div className="brand-lockup__text">
              <strong className="brand-lockup__wordmark">
                FA <em className="brand-lockup__accent">ZONE</em>
              </strong>
              <span className="brand-lockup__tagline">JUMP PERFORMANCE SYSTEM</span>
            </div>
          </a>

          <nav className="desktop-nav" aria-label="Main navigation">
            <button type="button" className="nav-link-btn" onClick={() => navJumpToSection("how-it-works")}>
              How It Works
            </button>
            <button type="button" className="nav-link-btn" onClick={() => navJumpToSection("tiers")}>
              3-Tier System
            </button>
            <button type="button" className="nav-link-btn" onClick={() => go("measure")}>
              Jump Analyzer
            </button>
            <button type="button" className="nav-link-btn" onClick={() => go("deficit")}>
              Deficit Test
            </button>
            <button type="button" className="nav-link-btn" onClick={() => navJumpToSection("coaches")}>
              Coaches
            </button>
          </nav>

          <div className="header-actions">
            {account ? (
              <button
                type="button"
                className="fa-btn fa-btn--primary fa-btn--small"
                onClick={() => go("app")}
              >
                <Icon name={account.hasPaidAccess ? "unlock" : "lock"} size={15} />
                {account.hasPaidAccess ? "Open App" : "Unlock App"}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="fa-btn fa-btn--ghost fa-btn--small"
                  onClick={() => go("login")}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className="fa-btn fa-btn--primary fa-btn--small"
                  onClick={() => go("enroll")}
                >
                  Enroll · {peso(FLAGSHIP_PROGRAM.price)}
                </button>
              </>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Icon name={menuOpen ? "close" : "menu"} size={20} />
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="mobile-drawer" aria-label="Mobile navigation">
            <button type="button" onClick={() => navJumpToSection("how-it-works")}>How It Works</button>
            <button type="button" onClick={() => navJumpToSection("tiers")}>Beginner · Int · Advanced</button>
            <button type="button" onClick={() => { setMenuOpen(false); go("measure"); }}>Jump &amp; RSI Analyzer</button>
            <button type="button" onClick={() => { setMenuOpen(false); go("deficit"); }}>Free Deficit Test</button>
            <button type="button" onClick={() => { setMenuOpen(false); go("contact"); }}>Contact Coaches</button>
            <button type="button" onClick={() => { setMenuOpen(false); go(account ? "app" : "login"); }}>
              {account ? "Open App Workspace" : "Athlete Sign In"}
            </button>
          </nav>
        )}
      </header>

      <main className="main-content">
        {route === "home" && (
          <HomePage
            account={account}
            go={go}
            onScrollTo={(id) => navJumpToSection(id)}
          />
        )}

        {(route === "login" || route === "register") && (
          <AuthPage
            initialMode={route}
            go={go}
            onAuthenticated={(acc) => setAccount(acc)}
            onOpenPrivacyModal={() => setPrivacyModalOpen(true)}
          />
        )}

        {route === "enroll" && (
          <Enroll
            booking={booking}
            update={updateBooking}
            account={account}
            go={go}
            onOpenPrivacyModal={() => setPrivacyModalOpen(true)}
          />
        )}

        {route === "payment" && (
          <Payment booking={booking} update={updateBooking} go={go} />
        )}

        {route === "success" && (
          <Success booking={booking} go={go} />
        )}

        {route === "app" && (
          <AppWorkspace
            account={account}
            onAccountChange={setAccount}
            go={go}
          />
        )}

        {route === "measure" && <Measure go={go} />}

        {route === "deficit" && <DeficitTest go={go} book={handleBookFromDeficit} />}

        {route === "contact" && <Contact go={go} />}

        {route === "admin" && <Admin go={go} />}
      </main>

      {route !== "app" && (
        <footer className="site-footer">
          <div className="site-footer__inner">
            <div className="footer-brand">
              <a
                href="#/"
                className="brand-lockup brand-lockup--footer"
                onClick={(e) => {
                  e.preventDefault();
                  go("home");
                }}
              >
                <img
                  src="/assets/fa-zone-mark.png"
                  alt="FA Zone Mark"
                  className="brand-lockup__img"
                />
                <div className="brand-lockup__text">
                  <strong className="brand-lockup__wordmark">
                    FA <em className="brand-lockup__accent">ZONE</em>
                  </strong>
                  <span className="brand-lockup__tagline">JUMP PERFORMANCE SYSTEM</span>
                </div>
              </a>
              <p className="muted" style={{ margin: "0.55rem 0 0", fontSize: "0.84rem" }}>
                {BUSINESS.addressOneLine}
              </p>
            </div>

            <div className="footer-links">
              <button type="button" className="link-btn" onClick={() => go("app")}>Training App</button>
              <button type="button" className="link-btn" onClick={() => go("measure")}>Jump Analyzer</button>
              <button type="button" className="link-btn" onClick={() => go("deficit")}>Deficit Test</button>
              <button type="button" className="link-btn" onClick={() => go("contact")}>Contact</button>
              <button type="button" className="link-btn" onClick={() => go("admin")}>Coach Admin</button>
              <button type="button" className="link-btn" onClick={() => setPrivacyModalOpen(true)}>RA 10173 Privacy &amp; Waiver</button>
            </div>

            <div className="footer-social">
              <a href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer" aria-label="Facebook">
                <Icon name="facebook" size={16} />
              </a>
              <a href={MESSENGER_URL} target="_blank" rel="noopener noreferrer" aria-label="Messenger">
                <Icon name="messenger" size={16} />
              </a>
            </div>
          </div>
        </footer>
      )}

      {privacyModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Privacy and Training Waiver">
          <div className="modal-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.15rem" }}>RA 10173 Data Privacy &amp; Training Waiver</h2>
              <button type="button" className="mini-pill" onClick={() => setPrivacyModalOpen(false)}>Close</button>
            </div>
            <div className="muted" style={{ fontSize: "0.86rem", lineHeight: 1.6, display: "grid", gap: "0.65rem" }}>
              <p style={{ margin: 0 }}>
                <strong>Data Privacy Act of 2012 (RA 10173):</strong> FA Zone collects athlete account information (name, age, contact number, email, height, weight, payment reference) only to verify access, calibrate jump power &amp; fueling calculations, and sync workout logs across your devices. Password credentials use salted <code style={{ color: "var(--fa-green)" }}>scrypt</code> hashes and never leave secure server verification.
              </p>
              <p style={{ margin: 0 }}>
                <strong>Minors (Under 18):</strong> Athletes under 18 require verified Parent or Legal Guardian consent before account signup and program enrollment.
              </p>
              <p style={{ margin: 0 }}>
                <strong>Athletic Risk Notice:</strong> Vertical jump and loaded strength work carry physical effort risk. Follow pain-gating cues (auto-swap plyometrics at soreness &gt;= 3/10) and stop for medical review if acute pain arises. Recorded Analyzer clips stay stored locally on your device inside browser IndexedDB unless you share them.
              </p>
            </div>
            <button type="button" className="fa-btn fa-btn--primary" onClick={() => setPrivacyModalOpen(false)}>
              Understood
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const PHONE_PREVIEW_SCREENS = [
  {
    step: "1. Joints",
    kicker: "Interactive Tendon Check",
    title: "Tap knees or ankles before jumping",
    body: "Pain >= 3/10 auto-swaps depth drops into Spanish Squat & Soleus isometrics so sore days build armor instead of setbacks.",
  },
  {
    step: "2. My Plan",
    kicker: "Week 2 · Force & Elastic Power",
    title: "One-tap swap & START WORKOUT",
    body: "Clean dark exercise stack with target sets, RPE 8 load guidance, Game-Day volume slider, and zero guessing.",
  },
  {
    step: "3. Motion Loop",
    kicker: "60fps Biomechanical Demos",
    title: "Built-in offline motion playback",
    body: "Works online and on dead-signal barangay or school courts. Inspect joint angles at 0.5x slow motion or attach your own video.",
  },
  {
    step: "4. Flight Lab",
    kicker: "Camera Analyzer & Progress",
    title: "Measure vertical, GCT & Peak Power",
    body: "Frame-by-frame flight time calculator pairs matched CMJ, Approach, and Drop RSI trends into an 8-bar momentum streak.",
  },
] as const;

const SCIENCE_CARDS = [
  {
    id: "fv",
    num: "01",
    title: "Force-Velocity & Contrast Power",
    summary: "Pairs heavy lower-body pauses with explosive unweighted jumps inside 20s contrast windows to spike neural recruitment.",
    detail: "Across Beginner -> Intermediate -> Advanced, heavy tempos teach force creation while trap-bar/goblet velocity pulls and CMJs convert maximal force into fast vertical takeoff.",
  },
  {
    id: "rsi",
    num: "02",
    title: "Ground Contact Budgeting & RSI",
    summary: "Caps weekly plyometric touches (35 to 100 contacts) and targets sub-200 ms spring stiffness instead of junk endurance jumping.",
    detail: "Matched Jump Protocol tracking splits CMJ, 2-Foot Approach, 1-Foot Approach, and Drop Jump RSI so progress curves compare apples to apples every 4 weeks.",
  },
  {
    id: "tendon",
    num: "03",
    title: "Tendon Stiffness & Pain Gating",
    summary: "Patellar and Achilles tendons thrive on steady isometrics and calm progression, never pushed blindly through sharp landing pain.",
    detail: "Report soreness on any joint node (0-10) before training to convert high-impact hops into analgesic 45-second holds automatically.",
  },
  {
    id: "recovery",
    num: "04",
    title: "Sleep Cycles & PH Fueling",
    summary: "Calculators convert wake time into 5-6 cycle bedtimes and translate protein/carb macros into rice, bangus, adobo, and taho.",
    detail: "No impractical supplement gates or foreign recipes. Hit glycogen targets on jump days and protein collagen support on recovery evenings.",
  },
] as const;

const FAQ_ITEMS = [
  {
    q: "How does the online website and offline training app work together?",
    a: "Sign up and complete your one-time website payment (₱499). Once confirmed, open #/app and tap Install App. Your workouts, 60fps vector demos, camera Jump Analyzer, and Recovery Planner are precached inside your device so they keep working even when court Wi-Fi or mobile data drops out, syncing seamlessly whenever connection returns.",
  },
  {
    q: "Why one single ₱499 payment instead of monthly subscriptions?",
    a: "Athletes shouldn't pay endless monthly bills or suffer random paywall lockouts on training day. One verified payment unlocks Beginner, Intermediate, and Advanced tracks in your account permanently.",
  },
  {
    q: "What if I only train at a basketball court or have dumbbells at home?",
    a: "Every single day includes 3 complete variations: Court & Bodyweight, Home Dumbbells & Box, and Full Gym Barbell/Trap-Bar. Switch anytime from Today.",
  },
  {
    q: "Can youths under 18 or beginners start safely?",
    a: "Yes. Tier 1 (Jump Foundation) starts with quiet landing absorption, isometrics, and technical approach timing. Ages 4 to 99 are supported with required Parent or Legal Guardian consent under 18.",
  },
] as const;

function HomePage({
  account,
  go,
  onScrollTo,
}: {
  account: PublicAthleteAccount | null;
  go: (r: Route, q?: string) => void;
  onScrollTo: (id: string) => void;
}) {
  const [phoneIdx, setPhoneIdx] = useState(1);
  const [selectedTier, setSelectedTier] = useState<"beginner" | "intermediate" | "advanced">("intermediate");
  const [openScience, setOpenScience] = useState<string>("fv");
  const [openFaq, setOpenFaq] = useState<number>(0);

  const activePhone = PHONE_PREVIEW_SCREENS[phoneIdx] ?? PHONE_PREVIEW_SCREENS[0]!;
  const tierInfo = TIER_OVERVIEWS[selectedTier];

  return (
    <div className="home-shell">
      {/* KINETIC HERO */}
      <section className="hero-section">
        <div className="hero-grid">
          <div className="hero-copy">
            <div className="hero-kicker">
              <span className="hero-dot" />
              <span>Dual Online &amp; Zero-Signal Training App</span>
            </div>

            <h1 className="hero-title">
              BUILT FOR <span className="hero-slant">REAL FLIGHT.</span> ZERO GUESSWORK.
            </h1>

            <p className="hero-sub">
              One complete vertical jump system for <strong>Beginner</strong>, <strong>Intermediate</strong>, and{" "}
              <strong>Advanced</strong> hoopers &amp; spikers. Guided 4-week plans, offline biomechanical motion loops, camera Jump &amp; RSI Analyzer, and sleep + PH fueling.
            </p>

            <div className="hero-ctas">
              <button
                type="button"
                className="fa-btn fa-btn--primary fa-btn--large"
                onClick={() => go(account?.hasPaidAccess ? "app" : "enroll")}
              >
                {account?.hasPaidAccess
                  ? "OPEN MY TRAINING APP →"
                  : `START JUMP SYSTEM · ${peso(FLAGSHIP_PROGRAM.price)}`}
              </button>
              <button type="button" className="fa-btn fa-btn--ghost fa-btn--large" onClick={() => go("deficit")}>
                Free Deficit Test
              </button>
            </div>

            <div className="hero-proof-strip">
              <div>
                <strong>3 Complete Tiers</strong>
                <span>Beginner · Int · Advanced</span>
              </div>
              <div>
                <strong>60 Guided Days</strong>
                <span>Court · DB · Full Gym</span>
              </div>
              <div>
                <strong>{peso(FLAGSHIP_PROGRAM.price)} Once</strong>
                <span>No monthly renewal fees</span>
              </div>
            </div>
          </div>

          {/* Interactive 4-Screen GymVerse-inspired Phone Preview */}
          <div className="hero-phone-wrap">
            <div className="phone-device">
              <div className="phone-notch" />
              <div className="phone-status-bar">
                <span>FA ZONE APP</span>
                <span className="phone-offline-pill">OFFLINE READY</span>
              </div>

              <div className="phone-screen-body">
                <span className="eyebrow" style={{ margin: 0 }}>{activePhone.kicker}</span>
                <h3 className="phone-screen-title">{activePhone.title}</h3>
                <p className="muted" style={{ fontSize: "0.78rem", lineHeight: 1.45, margin: 0 }}>
                  {activePhone.body}
                </p>

                {phoneIdx === 0 && (
                  <div className="phone-mock-card">
                    <div className="phone-mock-row"><span>Knees / Patellar</span><strong style={{ color: "#f59e0b" }}>3/10 · Auto Iso</strong></div>
                    <div className="phone-mock-row"><span>Achilles &amp; Calves</span><strong style={{ color: "var(--fa-green)" }}>0/10 · Clear</strong></div>
                    <div className="phone-mock-row"><span>Quads &amp; Hips</span><strong style={{ color: "var(--fa-green)" }}>1/10 · Ready</strong></div>
                  </div>
                )}

                {phoneIdx === 1 && (
                  <div className="phone-mock-card">
                    <div className="phone-mock-row"><span>01 · Trap-Bar Jump Pull</span><strong>4 x 4</strong></div>
                    <div className="phone-mock-row"><span>02 · 2-Ft Rim Approach</span><strong>4 x 3</strong></div>
                    <div className="phone-mock-row"><span>03 · Hurdle Rebound</span><strong>3 x 4</strong></div>
                    <div className="phone-cta-capsule">START WORKOUT · DAY 2</div>
                  </div>
                )}

                {phoneIdx === 2 && (
                  <div className="phone-mock-card" style={{ textAlign: "center" }}>
                    <span className="chain-badge">TRIPLE EXTENSION</span>
                    <div style={{ fontFamily: "var(--fa-mono)", fontSize: "1.15rem", fontWeight: 700, margin: "0.4rem 0", color: "var(--fa-green)" }}>
                      KNEE 103 deg -&gt; 174 deg
                    </div>
                    <span className="muted" style={{ fontSize: "0.74rem" }}>0.5x Slow-Mo · Form Clip Vault Offline</span>
                  </div>
                )}

                {phoneIdx === 3 && (
                  <div className="phone-mock-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <strong style={{ fontFamily: "var(--fa-mono)", fontSize: "1.35rem", color: "var(--fa-green)" }}>76.4 cm</strong>
                      <span className="muted" style={{ fontSize: "0.74rem" }}>RSI 2.84 · 4,820 W</span>
                    </div>
                    <div className="phone-bars">
                      {[32, 40, 44, 52, 58, 65, 78, 92].map((h, i) => (
                        <i key={i} style={{ height: `${h}%`, background: i >= 6 ? "#22c55e" : "#2f352d" }} />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="phone-screen-tabs">
                {PHONE_PREVIEW_SCREENS.map((sc, i) => (
                  <button
                    key={sc.step}
                    type="button"
                    className={`mini-pill ${phoneIdx === i ? "is-active" : ""}`}
                    onClick={() => setPhoneIdx(i)}
                  >
                    {sc.step}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ASYMMETRIC 5-CARD FEATURE BENTO GRID */}
      <section id="how-it-works" className="home-band">
        <div className="section-head">
          <div className="emerald-rule" />
          <span className="eyebrow">Engineered Performance Architecture</span>
          <h2>Everything inside one offline-capable athlete workspace</h2>
        </div>

        <div className="bento-grid">
          <article className="bento-card bento-card--wide">
            <span className="chain-badge">CORE TRAINING ENGINE</span>
            <h3>3-Tier Vertical Progression (60 Guided Days)</h3>
            <p className="muted">
              Switch smoothly between Beginner Jump Foundation, Intermediate Force &amp; Power, and Advanced Peak Flight. Every drill adapts across Court/Bodyweight, Home Dumbbells, or Full Gym equipment.
            </p>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
              <span className="meta-pill">Level 1-3 Scaling</span>
              <span className="meta-pill">Game-Day -40% Toggle</span>
              <span className="meta-pill">One-Tap Exercise Swap</span>
            </div>
          </article>

          <article className="bento-card">
            <Icon name="play" size={22} />
            <h3>60fps Motion Loops</h3>
            <p className="muted">Clean biomechanical animation demos with cues, faults, 0.5x speed, and personal clip vault, with zero dead YouTube links offline.</p>
          </article>

          <article className="bento-card">
            <Icon name="jump" size={22} />
            <h3>Jump &amp; RSI Analyzer</h3>
            <p className="muted">Record live or load clips at 30-240fps to measure vertical (cm/in), GCT ms, RSI, and Sayers peak power.</p>
          </article>

          <article className="bento-card">
            <Icon name="shield" size={22} />
            <h3>Tendon Pain Auto-Swaps</h3>
            <p className="muted">Tap your knees or Achilles map before training; soreness &gt;= 3/10 swaps impact hops to Spanish squats automatically.</p>
          </article>

          <article className="bento-card">
            <Icon name="moon" size={22} />
            <h3>Sleep &amp; PH Fueling</h3>
            <p className="muted">Wake-time sleep cycles + affordable rice, adobo, bangus, and hydration macros calculated from your bodyweight.</p>
          </article>
        </div>
      </section>

      {/* 3-TIER ROADMAP INSPECTOR */}
      <section id="tiers" className="home-band">
        <div className="section-head">
          <div className="emerald-rule" />
          <span className="eyebrow">Unlocked Together</span>
          <h2>Train at your exact level without paying extra per tier</h2>
        </div>

        <div className="tier-tabs" style={{ marginBottom: "1rem" }}>
          {(["beginner", "intermediate", "advanced"] as const).map((tid) => {
            const ov = TIER_OVERVIEWS[tid];
            return (
              <button
                key={tid}
                type="button"
                className={`tier-tab-card ${selectedTier === tid ? "is-active" : ""}`}
                onClick={() => setSelectedTier(tid)}
              >
                <span className="tier-tab-card__kicker">{ov.badge} · {ov.weeklyContacts}</span>
                <strong>{ov.title}</strong>
                <small>{ov.subtitle}</small>
              </button>
            );
          })}
        </div>

        <div className="dcard" style={{ display: "grid", gap: "0.75rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
            <div>
              <strong style={{ fontSize: "1.15rem" }}>{tierInfo.badge}: {tierInfo.title}</strong>
              <p className="muted" style={{ margin: "0.25rem 0 0" }}>{tierInfo.targetAudience}</p>
            </div>
            <span className="meta-pill">{tierInfo.weeksLabel}</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(14rem, 1fr))", gap: "0.65rem" }}>
            <div className="meal-card"><strong>Week 1</strong><p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.82rem" }}>Pattern control, tendon baseline &amp; deceleration armor</p></div>
            <div className="meal-card"><strong>Week 2</strong><p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.82rem" }}>Force-velocity contrast &amp; reactive pogo stiffness</p></div>
            <div className="meal-card"><strong>Week 3</strong><p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.82rem" }}>Peak approach speed, unilateral impulse &amp; intensity</p></div>
            <div className="meal-card"><strong>Week 4</strong><p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.82rem" }}>CNS volume taper &amp; matched Protocol Jump Re-Test</p></div>
          </div>
        </div>
      </section>

      {/* EXPANDABLE SCIENCE CARDS */}
      <section className="home-band">
        <div className="section-head">
          <div className="emerald-rule" />
          <span className="eyebrow">Coaching Science</span>
          <h2>Tap any pillar to see how loads self-regulate</h2>
        </div>

        <div style={{ display: "grid", gap: "0.65rem" }}>
          {SCIENCE_CARDS.map((card) => {
            const expanded = openScience === card.id;
            return (
              <button
                key={card.id}
                type="button"
                className={`science-card ${expanded ? "is-open" : ""}`}
                onClick={() => setOpenScience(expanded ? "" : card.id)}
              >
                <div className="science-card__head">
                  <span className="science-num">{card.num}</span>
                  <div style={{ textAlign: "left", flex: 1 }}>
                    <strong style={{ display: "block", fontSize: "1.02rem" }}>{card.title}</strong>
                    <span className="muted" style={{ fontSize: "0.86rem" }}>{card.summary}</span>
                  </div>
                  <Icon name="chevron" size={18} />
                </div>
                {expanded && <p className="science-card__detail">{card.detail}</p>}
              </button>
            );
          })}
        </div>
      </section>

      {/* QUALIFICATION + COACHES + FAQ */}
      <section className="home-band">
        <div className="qual-grid">
          <article className="dcard">
            <span className="eyebrow" style={{ color: "var(--fa-green)" }}>Built for you if</span>
            <ul className="cues-list" style={{ marginTop: "0.5rem" }}>
              <li>You play basketball, volleyball, or court sports and want measurable height gains.</li>
              <li>You train on backyard courts, school gyms, dumbbells, or commercial barbell racks.</li>
              <li>You prefer tracking real sets, RPE, flight time, and tendon health offline anytime.</li>
            </ul>
          </article>
          <article className="dcard">
            <span className="eyebrow" style={{ color: "#f59e0b" }}>Not for you if</span>
            <ul className="cues-list" style={{ marginTop: "0.5rem" }}>
              <li>You want random novelty workouts that ignore tendon load and landing recovery.</li>
              <li>You are currently under doctor-ordered complete rest from an acute fracture or tear.</li>
            </ul>
          </article>
        </div>
      </section>

      <section id="coaches" className="home-band">
        <div className="section-head">
          <div className="emerald-rule" />
          <span className="eyebrow">North Caloocan Coaching Staff</span>
          <h2>Coached by jumpers who test on the hardwood every week</h2>
        </div>

        <div className="coaches-grid">
          {COACHES.map((c) => (
            <article key={c.id} className="coach-card">
              <img src={c.avatar} alt={c.name} className="coach-card__img" />
              <div className="coach-card__body">
                <span className="chain-badge">{c.badge}</span>
                <h3>{c.name}</h3>
                <small className="muted" style={{ display: "block", marginBottom: "0.45rem" }}>{c.role}</small>
                <p className="muted" style={{ margin: 0, fontSize: "0.84rem", lineHeight: 1.5 }}>{c.bio}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="home-band">
        <div className="section-head">
          <div className="emerald-rule" />
          <span className="eyebrow">Questions Answered</span>
          <h2>Before you enroll</h2>
        </div>

        <div style={{ display: "grid", gap: "0.55rem" }}>
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <button
                key={item.q}
                type="button"
                className={`science-card ${isOpen ? "is-open" : ""}`}
                onClick={() => setOpenFaq(isOpen ? -1 : idx)}
              >
                <div className="science-card__head">
                  <strong style={{ textAlign: "left", flex: 1 }}>{item.q}</strong>
                  <Icon name="chevron" size={16} />
                </div>
                {isOpen && <p className="science-card__detail">{item.a}</p>}
              </button>
            );
          })}
        </div>
      </section>

      {/* PRE-FOOTER CTA */}
      <section className="home-band">
        <div className="prefooter-cta">
          <div>
            <span className="eyebrow" style={{ margin: 0 }}>Ready for Takeoff</span>
            <h2 style={{ margin: "0.25rem 0 0.45rem", fontSize: "clamp(1.45rem, 3vw, 2rem)" }}>
              Unlock all 3 tiers &amp; offline app access for {peso(FLAGSHIP_PROGRAM.price)}
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              Create your account, verify payment via QR Ph / GCash / Maya / InstaPay, and train online or zero-signal anywhere.
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
            <button type="button" className="fa-btn fa-btn--primary fa-btn--large" onClick={() => go("enroll")}>
              Enroll Online Now →
            </button>
            <button type="button" className="fa-btn fa-btn--ghost" onClick={() => onScrollTo("coaches")}>
              Ask a Coach
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
