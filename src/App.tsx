import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./components/Icons";
import { BUSINESS, type CoachId, FACEBOOK_URL, MESSENGER_URL } from "./config";
import {
  type BookingState,
  EMPTY_BOOKING,
  FLAGSHIP_PROGRAM,
  peso,
  type ProgramId,
} from "./data";
import { TIER_OVERVIEWS } from "./data/programSystem";
import { clearCachedAccountSession } from "./db/fazoneDb";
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

const BOOKING_DRAFT_KEY = "fazone_booking_draft_v1";

function loadBookingDraft(): BookingState {
  try {
    const raw = window.sessionStorage.getItem(BOOKING_DRAFT_KEY);
    if (!raw) return EMPTY_BOOKING;
    const parsed = JSON.parse(raw) as Partial<BookingState>;
    return {
      ...EMPTY_BOOKING,
      ...parsed,
      athlete: {
        ...EMPTY_BOOKING.athlete,
        ...(parsed.athlete ?? {}),
      },
    };
  } catch {
    return EMPTY_BOOKING;
  }
}

export default function App() {
  const { route, unknownRoute, go } = useRoute();
  const [account, setAccount] = useState<PublicAthleteAccount | null>(null);
  const [booking, setBooking] = useState<BookingState>(() => loadBookingDraft());
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const privacyDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = privacyDialogRef.current;
    if (!dlg) return;
    if (privacyModalOpen && !dlg.open) {
      dlg.showModal();
    } else if (!privacyModalOpen && dlg.open) {
      dlg.close();
    }
  }, [privacyModalOpen]);

  const updateBooking = useCallback((patch: Partial<BookingState>) => {
    setBooking((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.sessionStorage.setItem(BOOKING_DRAFT_KEY, JSON.stringify(next));
      } catch {
        // Ignore sessionStorage restrictions in locked sandboxes
      }
      return next;
    });
  }, []);

  useEffect(() => {
    registerPwaLifecycle();
    authGetSession()
      .then((res) => {
        if (res.authenticated && res.account) {
          setAccount(res.account);
        } else if (typeof navigator === "undefined" || navigator.onLine !== false) {
          void clearCachedAccountSession().catch(() => {});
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
            <button type="button" onClick={() => { setMenuOpen(false); go("contact"); }}>Contact Support</button>
            <button type="button" onClick={() => { setMenuOpen(false); go(account ? "app" : "login"); }}>
              {account ? "Open App Workspace" : "Athlete Sign In"}
            </button>
          </nav>
        )}
      </header>

      <main className="main-content">
        {unknownRoute ? (
          <div className="flow">
            <div className="flow-inner" style={{ maxWidth: "34rem" }}>
              <div className="gate-card">
                <div className="gate-card__icon is-warn">
                  <Icon name="shield" size={28} />
                </div>
                <h1 className="gate-card__title">Page not found</h1>
                <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
                  The address <code>#/{unknownRoute}</code> does not match an FA Zone page. Return home or open your Training App workspace.
                </p>
                <div style={{ display: "grid", gap: "0.65rem", width: "100%", marginTop: "0.5rem" }}>
                  <button type="button" className="fa-btn fa-btn--primary fa-btn--block" onClick={() => go("home")}>
                    Return to Home
                  </button>
                  <button type="button" className="fa-btn fa-btn--ghost fa-btn--block" onClick={() => go("app")}>
                    Open Training App
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {route === "home" && (
              <HomePage
                account={account}
                go={go}
              />
            )}

            {(route === "login" || route === "register") && (
              <AuthPage
                key={route}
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
          </>
        )}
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
              <button type="button" className="link-btn" onClick={() => go("admin")}>Admin</button>
              <button type="button" className="link-btn" onClick={() => setPrivacyModalOpen(true)}>RA 10173 Privacy &amp; Waiver</button>
            </div>

            <div className="footer-social">
              <a href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer" aria-label="Facebook">
                <Icon name="facebook" size={16} />
              </a>
              <a href={MESSENGER_URL} target="_blank" rel="noopener noreferrer" aria-label="Messenger">
                <Icon name="messenger" size={16} />
              </a>
              {BUSINESS.instagram && (
                <a href={BUSINESS.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram">
                  <Icon name="instagram" size={16} />
                </a>
              )}
              {BUSINESS.tiktok && (
                <a href={BUSINESS.tiktok} target="_blank" rel="noopener noreferrer" aria-label="TikTok">
                  <Icon name="tiktok" size={16} />
                </a>
              )}
            </div>
          </div>
        </footer>
      )}

      <dialog
        ref={privacyDialogRef}
        className="fa-dialog"
        aria-labelledby="privacy-dialog-title"
        onClose={() => setPrivacyModalOpen(false)}
        onCancel={() => setPrivacyModalOpen(false)}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="fa-dialog__body">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
            <h2 id="privacy-dialog-title" style={{ margin: 0, fontSize: "1.15rem" }}>
              RA 10173 Data Privacy &amp; Training Waiver
            </h2>
            <button type="button" className="mini-pill" onClick={() => setPrivacyModalOpen(false)}>
              Close
            </button>
          </div>
          <div className="muted" style={{ fontSize: "0.88rem", lineHeight: 1.6, display: "grid", gap: "0.65rem" }}>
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
          <form method="dialog" style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="fa-btn fa-btn--primary" autoFocus>
              Understood
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}

const SYSTEM_PREVIEW_TABS = [
  {
    id: "joints",
    tab: "Joints",
    title: "Tendon Readiness Gate",
    meta: "Auto Iso Swap",
    summary: "Pain >= 3/10 converts heavy depth drops into Spanish Squat and Soleus isometrics automatically.",
  },
  {
    id: "plan",
    tab: "My Plan",
    title: "Week 2 · Force & Elastic Power",
    meta: "3 Gear Tracks",
    summary: "Switch seamlessly between Court/Bodyweight, Home Dumbbells, or Full Gym with live Game-Day -40% modulation.",
  },
  {
    id: "motion",
    tab: "Motion Loop",
    title: "Triple Extension Mechanics",
    meta: "60fps Offline",
    summary: "Knee 103 deg -> 174 deg progression with 0.5x slow-mo playback and local form-clip storage.",
  },
  {
    id: "analyzer",
    tab: "Analyzer",
    title: "Flight & RSI Calibration",
    meta: "30-240fps",
    summary: "Measure vertical height, ground contact ms, RSI ratio, and Sayers peak power completely offline.",
  },
] as const;

const SCIENCE_ITEMS = [
  {
    id: "fv",
    title: "Force-Velocity & Contrast Power",
    summary: "Heavy strength pauses paired directly with explosive unweighted jumps inside 20-second contrast windows.",
    detail: "Across Beginner, Intermediate, and Advanced tracks, controlled heavy tempos build force capacity while velocity pulls and countermovement jumps convert maximal strength into fast vertical takeoff.",
  },
  {
    id: "rsi",
    title: "Ground Contact Budgeting & RSI",
    summary: "Caps weekly plyometric touches (35 to 100 contacts) around sub-200 ms spring stiffness.",
    detail: "Matched Jump Protocol tracking splits CMJ, 2-Foot Approach, 1-Foot Approach, and Drop Jump RSI so progress curves compare apples to apples every 4 weeks.",
  },
  {
    id: "tendon",
    title: "Tendon Stiffness & Pain Gating",
    summary: "Patellar and Achilles tendons build capacity on isometric holds instead of pushing through sharp landing pain.",
    detail: "Report soreness on any joint node (0-10) before training to convert high-impact hops into analgesic 45-second holds automatically.",
  },
  {
    id: "recovery",
    title: "Sleep Cycles & PH Fueling",
    summary: "Wake-time sleep cycles paired with practical protein and carb macros calibrated to your bodyweight.",
    detail: "Built for real Filipino schedules and meals (rice, bangus, adobo, taho) so glycogen and collagen synthesis match heavy jump days.",
  },
] as const;

const FAQ_ITEMS = [
  {
    q: "How do the online website and offline training app work together?",
    a: "Create your account and complete the single ₱499 online payment. Once verified, open #/app and tap Install App. Your workouts, vector motion demos, camera Jump Analyzer, and Recovery Planner cache locally so training keeps running when gym or court signal drops.",
  },
  {
    q: "Why one single ₱499 payment instead of monthly subscriptions?",
    a: "One verified payment unlocks Beginner, Intermediate, and Advanced tracks permanently in your account without recurring monthly fees or surprise paywall lockouts.",
  },
  {
    q: "What if I train on an outdoor basketball court or only have dumbbells at home?",
    a: "Every single workout includes 3 equipment tracks: Court & Bodyweight, Home Dumbbells & Box, and Full Gym Barbell/Trap-Bar. Switch anytime in Today.",
  },
  {
    q: "Can youths under 18 or first-time jumpers start safely?",
    a: "Yes. Beginner Jump Foundation opens with quiet landing absorption, isometrics, and approach timing. Ages 4 to 99 are supported with required Parent or Legal Guardian consent under 18.",
  },
] as const;

function HomePage({
  account,
  go,
}: {
  account: PublicAthleteAccount | null;
  go: (r: Route, q?: string) => void;
}) {
  const [previewIdx, setPreviewIdx] = useState(1);
  const [selectedTier, setSelectedTier] = useState<"beginner" | "intermediate" | "advanced">("intermediate");

  const activePreview = SYSTEM_PREVIEW_TABS[previewIdx] ?? SYSTEM_PREVIEW_TABS[0]!;
  const tierInfo = TIER_OVERVIEWS[selectedTier];

  return (
    <div className="home-shell">
      <section className="hero-section">
        <div className="hero-grid">
          <div>
            <h1 className="hero-title">
              Built for measurable vertical flight. Zero guesswork.
            </h1>

            <p className="hero-sub">
              One complete jump training system for <strong>Beginner</strong>, <strong>Intermediate</strong>, and{" "}
              <strong>Advanced</strong> basketball and volleyball athletes. Guided 4-week plans, offline biomechanical loops, camera Jump &amp; RSI Analyzer, and sleep + PH fueling.
            </p>

            <div className="hero-ctas">
              <button
                type="button"
                className="fa-btn fa-btn--primary fa-btn--large"
                onClick={() => go(account?.hasPaidAccess ? "app" : "enroll")}
              >
                {account?.hasPaidAccess
                  ? "Open My Training App →"
                  : `Start Jump System · ${peso(FLAGSHIP_PROGRAM.price)}`}
              </button>
              <button type="button" className="fa-btn fa-btn--ghost fa-btn--large" onClick={() => go("deficit")}>
                Free Deficit Test
              </button>
            </div>

            <div className="hero-spec-line">
              <span><strong>3 Complete Tiers</strong> (Beginner, Int, Advanced)</span>
              <span><strong>60 Guided Days</strong> (Court, DB, Full Gym)</span>
              <span><strong>{peso(FLAGSHIP_PROGRAM.price)} One-Time</strong> (Works online &amp; offline)</span>
            </div>
          </div>

          <div className="workbench-frame">
            <div className="workbench-tabs" role="tablist" aria-label="Interactive system preview">
              {SYSTEM_PREVIEW_TABS.map((sc, i) => (
                <button
                  key={sc.id}
                  type="button"
                  role="tab"
                  aria-selected={previewIdx === i}
                  className="workbench-tab"
                  onClick={() => setPreviewIdx(i)}
                >
                  {sc.tab}
                </button>
              ))}
            </div>

            <div className="workbench-body">
              <div className="workbench-title-row">
                <h3>{activePreview.title}</h3>
                <span className="workbench-meta">{activePreview.meta}</span>
              </div>

              <p className="muted" style={{ fontSize: "0.88rem", lineHeight: 1.55 }}>
                {activePreview.summary}
              </p>

              {previewIdx === 0 && (
                <div className="workbench-rows">
                  <div className="workbench-row"><span>Knees / Patellar</span><strong style={{ color: "#f59e0b" }}>3/10 · Auto Iso Swap</strong></div>
                  <div className="workbench-row"><span>Achilles &amp; Calves</span><strong style={{ color: "var(--fa-green)" }}>0/10 · Clear</strong></div>
                  <div className="workbench-row"><span>Quads &amp; Hips</span><strong style={{ color: "var(--fa-green)" }}>1/10 · Ready</strong></div>
                </div>
              )}

              {previewIdx === 1 && (
                <div className="workbench-rows">
                  <div className="workbench-row"><span>Trap-Bar Jump Pull</span><strong>4 x 4 · RPE 8</strong></div>
                  <div className="workbench-row"><span>2-Ft Rim Approach</span><strong>4 x 3 · Max</strong></div>
                  <div className="workbench-row"><span>Hurdle Rebound</span><strong>3 x 4 · Crisp</strong></div>
                </div>
              )}

              {previewIdx === 2 && (
                <div className="workbench-rows">
                  <div className="workbench-row"><span>Eccentric Depth</span><strong>103 deg Knee Flexion</strong></div>
                  <div className="workbench-row"><span>Triple Extension</span><strong style={{ color: "var(--fa-green)" }}>174 deg Full Drive</strong></div>
                  <div className="workbench-row"><span>Playback Modes</span><strong>0.5x Slow-Mo · Offline Vault</strong></div>
                </div>
              )}

              {previewIdx === 3 && (
                <div>
                  <div className="workbench-row">
                    <span>Measured Jump Output</span>
                    <strong style={{ color: "var(--fa-green)" }}>76.4 cm · RSI 2.84 · 4,820 W</strong>
                  </div>
                  <div className="phone-bars" aria-hidden="true">
                    {[32, 40, 44, 52, 58, 65, 78, 92].map((h, i) => (
                      <i key={i} style={{ height: `${h}%`, background: i >= 6 ? "#22c55e" : "#2f352d" }} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="home-band">
        <div className="section-head">
          <h2>Everything inside one offline-capable athlete workspace</h2>
          <p>Structured vertical jump programming engineered to keep running cleanly even when court data drops out.</p>
        </div>

        <div className="system-list">
          <article className="system-item">
            <div className="system-item__title">
              <Icon name="dumbbell" size={18} />
              <span>3-Tier Vertical Progression (60 Guided Days)</span>
            </div>
            <p>Move between Beginner Foundation, Intermediate Force &amp; Power, and Advanced Peak Flight. Every drill adapts across Court/Bodyweight, Home Dumbbells, or Full Gym equipment with Level 1-3 scaling and Game-Day -40% toggles.</p>
          </article>

          <article className="system-item">
            <div className="system-item__title">
              <Icon name="play" size={18} />
              <span>60fps Offline Motion Loops</span>
            </div>
            <p>Biomechanical stick-figure vectors with Phase telemetry, coaching cues, fault corrections, 0.5x slow-motion playback, and your own personal video clip vault with zero dead YouTube links offline.</p>
          </article>

          <article className="system-item">
            <div className="system-item__title">
              <Icon name="jump" size={18} />
              <span>Camera Jump &amp; RSI Analyzer</span>
            </div>
            <p>Record live camera clips or load phone videos at 30-240fps to compute vertical jump height (cm/in), ground contact time (ms), Reactive Strength Index, and Sayers peak power locally on-device.</p>
          </article>

          <article className="system-item">
            <div className="system-item__title">
              <Icon name="shield" size={18} />
              <span>Tendon Pain Auto-Swaps &amp; Recovery</span>
            </div>
            <p>Report knee or Achilles stiffness before training to swap heavy landings to Spanish Squat &amp; Soleus isometrics automatically, alongside wake-time sleep cycles and calibrated PH meal macros.</p>
          </article>
        </div>
      </section>

      <section id="tiers" className="home-band">
        <div className="section-head">
          <h2>Train at your exact level without paying extra per tier</h2>
          <p>One verified payment opens all three tiers inside your account.</p>
        </div>

        <div className="tablist-row" role="tablist" aria-label="Training difficulty tiers">
          {(["beginner", "intermediate", "advanced"] as const).map((tid) => {
            const ov = TIER_OVERVIEWS[tid];
            return (
              <button
                key={tid}
                type="button"
                role="tab"
                aria-selected={selectedTier === tid}
                className="underline-tab"
                onClick={() => setSelectedTier(tid)}
              >
                {ov.badge} · {ov.title}
              </button>
            );
          })}
        </div>

        <div className="tier-panel" role="tabpanel">
          <div className="tier-panel__head">
            <div>
              <h3>{tierInfo.badge}: {tierInfo.title}</h3>
              <p className="muted" style={{ marginTop: "0.25rem" }}>{tierInfo.targetAudience}</p>
            </div>
            <span className="meta-pill">{tierInfo.weeksLabel} · {tierInfo.weeklyContacts}</span>
          </div>

          <div className="tier-weeks-grid">
            <div className="tier-week-col">
              <strong>Week 1</strong>
              <p>Pattern control, tendon baseline &amp; deceleration armor</p>
            </div>
            <div className="tier-week-col">
              <strong>Week 2</strong>
              <p>Force-velocity contrast &amp; reactive pogo stiffness</p>
            </div>
            <div className="tier-week-col">
              <strong>Week 3</strong>
              <p>Peak approach speed, unilateral impulse &amp; intensity</p>
            </div>
            <div className="tier-week-col">
              <strong>Week 4</strong>
              <p>CNS volume taper &amp; matched Protocol Jump Re-Test</p>
            </div>
          </div>
        </div>
      </section>

      <section className="home-band">
        <div className="section-head">
          <h2>How loads self-regulate across the cycle</h2>
        </div>

        <div className="disclosure-list">
          {SCIENCE_ITEMS.map((item, idx) => (
            <details key={item.id} className="fa-disclosure" open={idx === 0}>
              <summary>
                <div className="fa-disclosure__summary-text">
                  <span>{item.title}</span>
                  <small>{item.summary}</small>
                </div>
                <Icon name="chevron" size={18} className="fa-disclosure__chevron" />
              </summary>
              <div className="fa-disclosure__body">{item.detail}</div>
            </details>
          ))}
        </div>
      </section>

      <section className="home-band">
        <div className="qual-grid">
          <div className="qual-col">
            <h3>Built for you if</h3>
            <ul className="cues-list">
              <li>You play basketball, volleyball, or court sports and want measurable height gains.</li>
              <li>You train on backyard courts, school gyms, dumbbells, or commercial barbell racks.</li>
              <li>You prefer tracking real sets, RPE, flight time, and tendon health offline anytime.</li>
            </ul>
          </div>
          <div className="qual-col qual-col--warn">
            <h3>Not for you if</h3>
            <ul className="cues-list">
              <li>You want random novelty workouts that ignore tendon load and landing recovery.</li>
              <li>You are currently under doctor-ordered complete rest from an acute fracture or tear.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="home-band">
        <div className="section-head">
          <h2>Before you enroll</h2>
        </div>

        <div className="disclosure-list">
          {FAQ_ITEMS.map((item, idx) => (
            <details key={item.q} className="fa-disclosure" open={idx === 0}>
              <summary>
                <span>{item.q}</span>
                <Icon name="chevron" size={18} className="fa-disclosure__chevron" />
              </summary>
              <div className="fa-disclosure__body">{item.a}</div>
            </details>
          ))}
        </div>
      </section>

      <section className="home-band">
        <div className="prefooter-cta">
          <div>
            <h2 style={{ margin: "0 0 0.4rem", fontSize: "clamp(1.45rem, 3vw, 2rem)" }}>
              Unlock all 3 tiers &amp; offline app access for {peso(FLAGSHIP_PROGRAM.price)}
            </h2>
            <p className="muted" style={{ maxWidth: "58ch" }}>
              Create your account, verify payment via QR Ph / GCash / Maya / InstaPay, and train online or zero-signal anywhere.
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
            <button type="button" className="fa-btn fa-btn--primary fa-btn--large" onClick={() => go("enroll")}>
              Enroll Online Now →
            </button>
            <button type="button" className="fa-btn fa-btn--ghost" onClick={() => go("deficit")}>
              Free Deficit Test
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
