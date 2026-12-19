import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./components/Icons";
import LandingPage from "./components/LandingPage";
import { BUSINESS, type CoachId, FACEBOOK_URL, MESSENGER_URL } from "./config";
import {
  type BookingState,
  EMPTY_BOOKING,
  FLAGSHIP_PROGRAM,
  peso,
  type ProgramId,
} from "./data";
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
              Programs
            </button>
            <button type="button" className="nav-link-btn" onClick={() => go("measure")}>
              Live Lab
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
            <button type="button" onClick={() => navJumpToSection("tiers")}>Programs</button>
            <button type="button" onClick={() => { setMenuOpen(false); go("measure"); }}>Live Lab</button>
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
              <LandingPage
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
            </div>

            <div className="footer-links">
              <button type="button" className="link-btn" onClick={() => go("app")}>Training App</button>
              <button type="button" className="link-btn" onClick={() => go("measure")}>Live Lab</button>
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
