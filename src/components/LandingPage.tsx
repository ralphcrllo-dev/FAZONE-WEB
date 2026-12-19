import { useState } from "react";
import { FLAGSHIP_PROGRAM, peso } from "../data";
import { TIER_OVERVIEWS } from "../data/programSystem";
import type { PublicAthleteAccount } from "../lib/api";
import type { Route } from "../router";
import { Icon } from "./Icons";

type TierFilter =
  | "all"
  | "beginner"
  | "intermediate"
  | "advanced"
  | "court"
  | "home_db"
  | "full_gym";

interface TrackCardSpec {
  id: "beginner" | "intermediate" | "advanced";
  eyebrow: string;
  title: string;
  badge: string;
  photo: string;
  photoAlt: string;
  description: string;
  duration: string;
  contacts: string;
  equipmentTags: Array<"court" | "home_db" | "full_gym">;
  equipmentLabel: string;
  weeks: [string, string, string, string];
}

const METHODOLOGY_ROWS = [
  {
    num: "01",
    title: "TRAINING FROM RANDOM CLIPS",
    body: "Saving disconnected plyo reels creates junk fatigue without structured load progression, landing absorption, or scheduled taper weeks.",
    note: "Zero contact budgeting. Flat vertical progress.",
  },
  {
    num: "02",
    title: "LIFTING HEAVY WITHOUT VELOCITY DATA",
    body: "Adding plates builds maximal strength, yet court jumps depend on force speed. Tracking bar velocity and velocity loss keeps explosive sets sharp.",
    note: "Grinding slow reps dulls elastic takeoff power.",
  },
  {
    num: "03",
    title: "IGNORING TENDON RECOVERY",
    body: "High-impact jumping on sore patellar or Achilles tendons cuts output fast. Isometric pain swaps, wake-time sleep cycles, and fueling protect your bounce.",
    note: "Consistent joints jump higher than burnt-out legs.",
  },
] as const;

const OUTCOME_ITEMS = [
  {
    icon: "jump" as const,
    title: "EXPLOSIVE VERTICAL FLIGHT",
    body: "Paired force and plyometric blocks raise CMJ, Squat Jump, and 1-foot or 2-foot approach height across four structured weeks.",
  },
  {
    icon: "barbell" as const,
    title: "MEASURED BAR VELOCITY",
    body: "Point your phone camera at a 450 mm plate to read live m/s rep speed, bar path, ROM, and fatigue drop alerts without sensors.",
  },
  {
    icon: "timer" as const,
    title: "SHARPER COURT SPEED",
    body: "Virtual Start, Split, and Finish gates measure 10 m, 20 m, 30 m, 5-0-5, T-Test, and Pro Agility straight from sideline video.",
  },
  {
    icon: "shield" as const,
    title: "DURABLE TENDON CAPACITY",
    body: "Joint soreness sliders swap heavy jumps into Spanish Squat and Soleus isometrics automatically so you keep training safely.",
  },
] as const;

const SHOWCASE_SLIDES = [
  {
    id: "jump",
    tab: "Jump & RSI AR",
    badge: "LIVE CAMERA + SIM",
    title: "INSTANT VERTICAL & RSI FLASHES",
    summary:
      "Auto-calibrates standing baseline, tracks hip and toe takeoff, flashes height or FT/GCT RSI on landing, and tracks your streak hands-free.",
    actionLabel: "Launch Jump Lab",
    stats: [
      { label: "CMJ Height", value: "56.4 cm", accent: "#22c55e" },
      { label: "Flight Time", value: "678 ms", accent: "#f5f5f4" },
      { label: "Fast SSC RSI", value: "2.86", accent: "#f97316" },
    ],
    hudTag: "NEW BEST · 102% OF PB",
  },
  {
    id: "lift",
    tab: "Lift VBT Live",
    badge: "450 MM CALIBRATED",
    title: "REAL-TIME BAR SPEED & STOP ALERTS",
    summary:
      "Tracks circular bumper plates with live color-coded bar path, vertical velocity gauge, optional voice readouts, and -20% fatigue alerts.",
    actionLabel: "Launch Lift VBT",
    stats: [
      { label: "Rep 1 Best MV", value: "0.86 m/s", accent: "#22c55e" },
      { label: "Velocity Loss", value: "24.4%", accent: "#ef4444" },
      { label: "Est. Power", value: "843 W", accent: "#f5f5f4" },
    ],
    hudTag: "STOP SET · -24% DROP",
  },
  {
    id: "sprint",
    tab: "Sprint Gates",
    badge: "ZERO TIMING GATES",
    title: "VIRTUAL LASER START & FINISH",
    summary:
      "Arms a sideline lane with draggable Start, Split, and Finish beams. Starts the live clock at gate break and re-arms for repeat runs.",
    actionLabel: "Launch Sprint Lab",
    stats: [
      { label: "5-0-5 Total", value: "2.18 s", accent: "#38bdf8" },
      { label: "Peak Speed", value: "8.9 m/s", accent: "#22c55e" },
      { label: "Max Accel", value: "4.6 m/s2", accent: "#f5f5f4" },
    ],
    hudTag: "READY TO RUN · ARMED",
  },
  {
    id: "today",
    tab: "Today & Tendons",
    badge: "OFFLINE WORKSPACE",
    title: "60 GUIDED DAYS + RECOVERY PLAN",
    summary:
      "Switch between Court/Bodyweight, Home DB, or Full Gym daily. Log sets, tendon soreness, sleep cycles, and PH fueling offline.",
    actionLabel: "Open Training App",
    stats: [
      { label: "Weekly Contacts", value: "60-85", accent: "#22c55e" },
      { label: "Patellar Gate", value: "Iso Swap", accent: "#f59e0b" },
      { label: "Sync Guard", value: "Offline OK", accent: "#f5f5f4" },
    ],
    hudTag: "TIER 2 · WEEK 2 OF 4",
  },
] as const;

const PROCESS_STEPS = [
  {
    num: "01",
    icon: "target" as const,
    title: "RUN YOUR BASELINE",
    body: "Use the free Deficit Test or Live Lab to measure your starting vertical, RSI, bar speed, and sprint splits.",
  },
  {
    num: "02",
    icon: "unlock" as const,
    title: "UNLOCK ONE ACCOUNT",
    body: `Complete the single ${peso(FLAGSHIP_PROGRAM.price)} online payment via QR Ph, GCash, or Maya to open all three tiers permanently.`,
  },
  {
    num: "03",
    icon: "play" as const,
    title: "TRAIN WITH LIVE AR HUD",
    body: "Follow 60 guided days across Court, Home DB, or Full Gym with instant camera readouts and audio cues.",
  },
  {
    num: "04",
    icon: "chart" as const,
    title: "TRACK EVERY RE-TEST",
    body: "Compare matched jump protocols, lift velocity decay, and sprint curves locally and across synced devices.",
  },
] as const;

const FILTER_OPTIONS: ReadonlyArray<{ id: TierFilter; label: string }> = [
  { id: "all", label: "All Tracks" },
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
  { id: "court", label: "Court / BW" },
  { id: "home_db", label: "Home DB" },
  { id: "full_gym", label: "Full Gym" },
];

const TRACK_CARDS: readonly TrackCardSpec[] = [
  {
    id: "beginner",
    eyebrow: "TIER 1 · FOUNDATION",
    title: "JUMP FOUNDATION",
    badge: "35-55 contacts/wk",
    photo: "/assets/photos/court.jpg",
    photoAlt: "FA Zone indoor basketball court for foundational jump training",
    description: TIER_OVERVIEWS.beginner.targetAudience,
    duration: TIER_OVERVIEWS.beginner.weeksLabel,
    contacts: TIER_OVERVIEWS.beginner.weeklyContacts,
    equipmentTags: ["court", "home_db", "full_gym"],
    equipmentLabel: "Court / BW · Home DB · Full Gym",
    weeks: [
      "Snap-down landings & tendon base",
      "Controlled strength & pogo rhythm",
      "Approach steps & single-leg balance",
      "CNS taper & baseline CMJ re-test",
    ],
  },
  {
    id: "intermediate",
    eyebrow: "TIER 2 · STRENGTH-SPEED",
    title: "FORCE & ELASTIC POWER",
    badge: "60-85 contacts/wk",
    photo: "/assets/photos/basketball-action.jpg",
    photoAlt: "Basketball athletes cutting and attacking inside a hardwood court",
    description: TIER_OVERVIEWS.intermediate.targetAudience,
    duration: TIER_OVERVIEWS.intermediate.weeksLabel,
    contacts: TIER_OVERVIEWS.intermediate.weeklyContacts,
    equipmentTags: ["court", "home_db", "full_gym"],
    equipmentLabel: "Court / BW · Home DB · Full Gym",
    weeks: [
      "Eccentric control & penultimate entry",
      "Contrast lifts paired with crisp jumps",
      "Peak impulse & unilateral rebound work",
      "Volume drop & matched RSI re-test",
    ],
  },
  {
    id: "advanced",
    eyebrow: "TIER 3 · PEAK REACTIVE",
    title: "PEAK FLIGHT & RSI",
    badge: "70-100 contacts/wk",
    photo: "/assets/photos/volleyball-jump.jpg",
    photoAlt: "Volleyball athlete soaring mid-air for an attack",
    description: TIER_OVERVIEWS.advanced.targetAudience,
    duration: TIER_OVERVIEWS.advanced.weeksLabel,
    contacts: TIER_OVERVIEWS.advanced.weeklyContacts,
    equipmentTags: ["court", "home_db", "full_gym"],
    equipmentLabel: "Court / BW · Home DB · Full Gym",
    weeks: [
      "High-output depth drop calibration",
      "Sub-200 ms rebounds & French contrast",
      "Max-approach rim attack & speed splits",
      "Sharp peak taper & full stack re-test",
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: "How do the website and offline training app work together?",
    a: `Create your athlete account and complete one ${peso(FLAGSHIP_PROGRAM.price)} online payment. Once verified, open the app workspace and install it to your home screen so daily workouts, motion loops, Live Lab CV, and recovery trackers run offline when court signal drops.`,
  },
  {
    q: "Why a single one-time payment instead of a monthly subscription?",
    a: `One verified ${peso(FLAGSHIP_PROGRAM.price)} payment unlocks Beginner, Intermediate, and Advanced tiers inside your account with zero recurring fees or surprise renewal lockouts.`,
  },
  {
    q: "Do I need a barbell gym or expensive jump hardware?",
    a: "No. Every session adapts across Court and Bodyweight, Home Dumbbells and Box, and Full Gym setups. Jump height, RSI, Lift VBT, and Sprint gates run directly from your phone camera on-device.",
  },
  {
    q: "Does my video leave my phone during live camera tracking?",
    a: "No. Default Canvas2D tracking runs inside your browser offline. Clips remain local on your device inside browser storage; only numeric metrics sync to your account.",
  },
  {
    q: "Can younger athletes or first-time jumpers enroll safely?",
    a: "Yes. Tier 1 opens with quiet landing mechanics, isometric tendon work, and progressive volume caps. Athletes under 18 require verified parent or legal guardian consent during signup.",
  },
] as const;

export default function LandingPage({
  account,
  go,
}: {
  account: PublicAthleteAccount | null;
  go: (r: Route, q?: string) => void;
}) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [activeFilter, setActiveFilter] = useState<TierFilter>("all");

  const activeSlide = SHOWCASE_SLIDES[slideIdx] ?? SHOWCASE_SLIDES[0]!;
  const primaryHrefTarget: Route = account?.hasPaidAccess ? "app" : "enroll";
  const primaryHeroLabel = account?.hasPaidAccess
    ? "Open Training App"
    : `Unlock FA Zone · ${peso(FLAGSHIP_PROGRAM.price)}`;

  const visibleTracks = TRACK_CARDS.filter((card) => {
    if (activeFilter === "all") return true;
    if (activeFilter === "beginner" || activeFilter === "intermediate" || activeFilter === "advanced") {
      return card.id === activeFilter;
    }
    return card.equipmentTags.includes(activeFilter);
  });

  const handleSlideLaunch = () => {
    if (activeSlide.id === "today") {
      go(account?.hasPaidAccess ? "app" : "login");
      return;
    }
    go("measure");
  };

  const stepSlide = (delta: number) => {
    setSlideIdx((prev) => (prev + delta + SHOWCASE_SLIDES.length) % SHOWCASE_SLIDES.length);
  };

  return (
    <div className="ng-landing">
      {/* BAND 1: Obsidian Split Hero + 4-Col Hairline Spec Strip */}
      <section className="ng-hero">
        <div className="ng-hero__media" aria-hidden="true">
          <img
            src="/assets/photos/basketball-training.jpg"
            alt=""
            className="ng-hero__img"
          />
          <div className="ng-hero__scrim" />
        </div>

        <div className="ng-container ng-hero__inner">
          <div className="ng-hero__copy">
            <span className="ng-eyebrow">FA ZONE · ONLINE &amp; OFFLINE SYSTEM</span>
            <h1 className="ng-display ng-hero__title">
              JUMP HIGHER.
              <br />
              LIFT FASTER.
              <br />
              <span className="ng-accent-text">SPRINT SHARPER.</span>
            </h1>
            <p className="ng-hero__sub">
              One structured vertical jump stack for Beginner, Intermediate, and Advanced athletes.
              Live camera Jump &amp; RSI readouts, barbell velocity tracking, virtual sprint gates,
              and 60 guided days that keep running offline.
            </p>

            <div className="ng-hero__actions">
              <button
                type="button"
                className="ng-btn ng-btn--primary"
                onClick={() => go(primaryHrefTarget)}
              >
                {primaryHeroLabel}
                <Icon name="chevron" size={16} />
              </button>
              <button
                type="button"
                className="ng-btn ng-btn--ghost-dark"
                onClick={() => go("measure")}
              >
                <Icon name="video" size={16} />
                Test Live Lab
              </button>
            </div>

            <div className="ng-hero__meta">
              <span>
                <Icon name="check" size={14} /> One-time {peso(FLAGSHIP_PROGRAM.price)} unlock
              </span>
              <span>
                <Icon name="wifiOff" size={14} /> Runs offline on court
              </span>
              <span>
                <Icon name="shield" size={14} /> On-device video CV
              </span>
            </div>
          </div>

          <div className="ng-hero__telemetry" aria-label="Sample live system telemetry">
            <div className="ng-hud-card">
              <div className="ng-hud-card__head">
                <span className="ng-live-dot" aria-hidden="true" />
                <span>LIVE METRIC STACK</span>
              </div>
              <div className="ng-hud-card__grid">
                <div>
                  <small>VERTICAL</small>
                  <strong>56.4 cm</strong>
                  <em style={{ color: "#22c55e" }}>102% PB</em>
                </div>
                <div>
                  <small>BAR SPEED</small>
                  <strong>0.84 m/s</strong>
                  <em style={{ color: "#22c55e" }}>IN ZONE</em>
                </div>
                <div>
                  <small>5-0-5 GATE</small>
                  <strong>2.18 s</strong>
                  <em style={{ color: "#38bdf8" }}>8.9 m/s</em>
                </div>
              </div>
              <div className="ng-hud-card__foot">
                <span>Jump AR</span>
                <span>Lift VBT</span>
                <span>Sprint Timing</span>
              </div>
            </div>
          </div>
        </div>

        <div className="ng-hero__strip">
          <div className="ng-container ng-strip-grid">
            <div className="ng-strip-item">
              <Icon name="layers" size={16} />
              <div>
                <strong>3 Complete Tiers</strong>
                <span>Beginner, Int &amp; Advanced</span>
              </div>
            </div>
            <div className="ng-strip-item">
              <Icon name="jump" size={16} />
              <div>
                <strong>Jump &amp; RSI AR</strong>
                <span>CMJ, SJ, Single-Leg &amp; 10/5</span>
              </div>
            </div>
            <div className="ng-strip-item">
              <Icon name="barbell" size={16} />
              <div>
                <strong>Live Lift VBT</strong>
                <span>Bar speed, path &amp; stop alerts</span>
              </div>
            </div>
            <div className="ng-strip-item">
              <Icon name="timer" size={16} />
              <div>
                <strong>Gate-Free Sprint</strong>
                <span>6 linear &amp; agility protocols</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BAND 2: Methodology / Why Random Workouts Stall (#121512) */}
      <section className="ng-band ng-band--surface">
        <div className="ng-container ng-split-2">
          <div className="ng-sticky-lead">
            <span className="ng-eyebrow">THE METHODOLOGY</span>
            <h2 className="ng-display ng-band__title">
              WHY RANDOM WORKOUTS STALL YOUR VERTICAL
            </h2>
            <p className="ng-lead-copy">
              Most athletes piece together social media drills, lift slow reps to failure, and jump
              through sore tendons. FA Zone pairs progressive training blocks with live camera
              telemetry so every session hits the right stimulus.
            </p>
          </div>

          <div className="ng-numbered-list">
            {METHODOLOGY_ROWS.map((row) => (
              <article key={row.num} className="ng-numbered-row">
                <span className="ng-row-num">{row.num}</span>
                <div>
                  <h3 className="ng-display ng-row-title">{row.title}</h3>
                  <p>{row.body}</p>
                  <small>{row.note}</small>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* BAND 3: Editorial Chalk 4-Col Outcomes Strip (#f5f5f2) */}
      <section className="ng-band ng-band--chalk">
        <div className="ng-container">
          <div className="ng-band-head-split">
            <div>
              <span className="ng-eyebrow ng-eyebrow--dark">MEASURABLE OUTPUT</span>
              <h2 className="ng-display ng-band__title ng-ink-dark">
                WHAT YOU BUILD INSIDE FA ZONE
              </h2>
            </div>
            <p className="ng-lead-copy ng-ink-muted">
              Track jump height, reactive stiffness, barbell velocity, and sprint splits from one
              offline-ready pocket lab.
            </p>
          </div>

          <div className="ng-outcomes-grid">
            {OUTCOME_ITEMS.map((item) => (
              <article key={item.title} className="ng-outcome-col">
                <span className="ng-outcome-icon">
                  <Icon name={item.icon} size={20} />
                </span>
                <h3 className="ng-display ng-outcome-title">{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* BAND 4: Interactive Phone Showcase + 01-04 Process (#0a0a0a) */}
      <section id="how-it-works" className="ng-band ng-band--obsidian">
        <div className="ng-container">
          <div className="ng-band-head-split">
            <div>
              <span className="ng-eyebrow">THE PROCESS</span>
              <h2 className="ng-display ng-band__title">HOW FA ZONE WORKS</h2>
            </div>
            <p className="ng-lead-copy">
              Switch through each module inside the live phone preview, then step straight into the
              Live Lab to test real-time AR feedback.
            </p>
          </div>

          <div className="ng-showcase-wrap">
            <div className="ng-phone-bezel" role="tabpanel" aria-label={activeSlide.title}>
              <div className="ng-phone-notch" aria-hidden="true" />
              <div className="ng-phone-screen">
                <div className="ng-phone-top">
                  <span className="ng-phone-brand">
                    FA <em>ZONE</em>
                  </span>
                  <span className="ng-phone-badge">{activeSlide.badge}</span>
                </div>

                <div className="ng-phone-flash">
                  <span className="ng-live-dot" aria-hidden="true" />
                  <span>{activeSlide.hudTag}</span>
                </div>

                <h3 className="ng-display ng-phone-title">{activeSlide.title}</h3>
                <p className="ng-phone-summary">{activeSlide.summary}</p>

                <div className="ng-phone-metrics">
                  {activeSlide.stats.map((st) => (
                    <div key={st.label} className="ng-phone-metric">
                      <small>{st.label}</small>
                      <strong style={{ color: st.accent }}>{st.value}</strong>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="ng-btn ng-btn--primary ng-btn--sm"
                  style={{ width: "100%", marginTop: "auto" }}
                  onClick={handleSlideLaunch}
                >
                  {activeSlide.actionLabel}
                  <Icon name="chevron" size={14} />
                </button>
              </div>
            </div>

            <div className="ng-showcase-controls">
              <button
                type="button"
                className="ng-arrow-btn"
                onClick={() => stepSlide(-1)}
                aria-label="Previous preview"
              >
                <Icon name="back" size={16} />
              </button>

              <div className="ng-slide-tabs" role="tablist" aria-label="System feature previews">
                {SHOWCASE_SLIDES.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={slideIdx === idx}
                    className={`ng-slide-tab ${slideIdx === idx ? "is-active" : ""}`}
                    onClick={() => setSlideIdx(idx)}
                  >
                    {slide.tab}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="ng-arrow-btn"
                onClick={() => stepSlide(1)}
                aria-label="Next preview"
              >
                <Icon name="chevron" size={16} />
              </button>
            </div>
          </div>

          <div className="ng-process-grid">
            {PROCESS_STEPS.map((step) => (
              <article key={step.num} className="ng-process-col">
                <div className="ng-process-top">
                  <span className="ng-process-num">{step.num}</span>
                  <Icon name={step.icon} size={18} />
                </div>
                <h3 className="ng-display ng-process-title">{step.title}</h3>
                <p>{step.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* BAND 5: Filterable 3-Tier Track Showcase (#f5f5f2) */}
      <section id="tiers" className="ng-band ng-band--chalk">
        <div className="ng-container">
          <div className="ng-band-head-split">
            <div>
              <span className="ng-eyebrow ng-eyebrow--dark">TRAINING ARCHITECTURE</span>
              <h2 className="ng-display ng-band__title ng-ink-dark">
                ONE UNLOCK. THREE COMPLETE TIERS.
              </h2>
            </div>
            <p className="ng-lead-copy ng-ink-muted">
              Every single tier includes Court/Bodyweight, Home Dumbbell, and Full Gym progressions
              plus full access to Jump AR, Lift VBT, and Sprint Timing.
            </p>
          </div>

          <div className="ng-filter-bar" role="group" aria-label="Filter training tiers and equipment">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`ng-filter-pill ${activeFilter === opt.id ? "is-active" : ""}`}
                aria-pressed={activeFilter === opt.id}
                onClick={() => setActiveFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="ng-tracks-grid">
            {visibleTracks.map((card) => (
              <article key={card.id} className="ng-track-card">
                <div className="ng-track-card__media">
                  <img src={card.photo} alt={card.photoAlt} loading="lazy" />
                  <div className="ng-track-card__scrim" />
                  <span className="ng-track-card__tag">{card.eyebrow}</span>
                  <span className="ng-track-card__badge">{card.badge}</span>
                  <h3 className="ng-display ng-track-card__title">{card.title}</h3>
                </div>

                <div className="ng-track-card__body">
                  <div className="ng-track-card__meta">
                    <span>{card.duration}</span>
                    <span>{card.equipmentLabel}</span>
                  </div>
                  <p className="ng-track-card__desc">{card.description}</p>
                  <ol className="ng-track-weeks">
                    {card.weeks.map((wk, idx) => (
                      <li key={wk}>
                        <strong>W{idx + 1}</strong>
                        <span>{wk}</span>
                      </li>
                    ))}
                  </ol>
                  <div className="ng-track-card__price">
                    <strong>{peso(FLAGSHIP_PROGRAM.price)}</strong>
                    <span>One-time · All 3 tiers included</span>
                  </div>
                  <div className="ng-track-card__actions">
                    <button
                      type="button"
                      className="ng-btn ng-btn--dark"
                      style={{ width: "100%" }}
                      onClick={() => go(primaryHrefTarget)}
                    >
                      {account?.hasPaidAccess ? "Open Workspace" : "Enroll & Unlock"}
                      <Icon name="chevron" size={15} />
                    </button>
                    <button
                      type="button"
                      className="ng-text-link"
                      onClick={() => go("deficit")}
                    >
                      Try Free Deficit Test
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* BAND 6: 2-Col Split Hairline FAQ (#0a0a0a) */}
      <section id="faq" className="ng-band ng-band--obsidian">
        <div className="ng-container ng-split-2">
          <div className="ng-sticky-lead">
            <span className="ng-eyebrow">BEFORE YOU START</span>
            <h2 className="ng-display ng-band__title">A FEW THINGS TO KNOW.</h2>
            <p className="ng-lead-copy">
              Direct answers on offline mode, camera privacy, equipment options, and one-time
              verification.
            </p>
          </div>

          <div className="ng-faq-list">
            {FAQ_ITEMS.map((item, idx) => (
              <details key={item.q} className="ng-faq-item" open={idx === 0}>
                <summary>
                  <span>{item.q}</span>
                  <span className="ng-faq-plus" aria-hidden="true" />
                </summary>
                <div className="ng-faq-body">{item.a}</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* BAND 7: Deep Forest Guarantee & Offline Privacy Band (#102416) */}
      <section className="ng-band ng-band--forest">
        <div className="ng-container ng-forest-inner">
          <div className="ng-forest-icon">
            <Icon name="shield" size={28} />
          </div>
          <div>
            <span className="ng-eyebrow">BUILT FOR REAL COURTS</span>
            <h2 className="ng-display ng-band__title">
              ONE-TIME {peso(FLAGSHIP_PROGRAM.price)} UNLOCK. ZERO MONTHLY FEES.
            </h2>
            <p className="ng-lead-copy">
              Your verified account holds permanent access across Beginner, Intermediate, and
              Advanced tracks. Install the app once and run workouts, Live Lab tracking, and
              recovery logs on outdoor courts even without mobile data.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginTop: "1.35rem" }}>
              <button
                type="button"
                className="ng-btn ng-btn--primary"
                onClick={() => go(primaryHrefTarget)}
              >
                {primaryHeroLabel}
                <Icon name="chevron" size={16} />
              </button>
              <button
                type="button"
                className="ng-btn ng-btn--ghost-dark"
                onClick={() => go("contact")}
              >
                Contact Support
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* BAND 8: Editorial Chalk Centered Final CTA (#f5f5f2) */}
      <section className="ng-band ng-band--chalk ng-band--final">
        <div className="ng-container ng-final-inner">
          <span className="ng-eyebrow ng-eyebrow--dark">START MEASURING</span>
          <h2 className="ng-display ng-final-title">
            STOP GUESSING.
            <br />
            TRAIN WITH REAL METRICS.
          </h2>
          <p className="ng-lead-copy ng-ink-muted" style={{ marginInline: "auto" }}>
            Measure your jump, track your bar speed, time your court sprint, and build durable
            explosive power on one offline-ready platform.
          </p>
          <button
            type="button"
            className="ng-btn ng-btn--dark ng-btn--lg"
            onClick={() => go(primaryHrefTarget)}
          >
            {account?.hasPaidAccess
              ? "Open My Training App"
              : `Start FA Zone System · ${peso(FLAGSHIP_PROGRAM.price)}`}
            <Icon name="chevron" size={17} />
          </button>
          <small className="ng-final-note">
            QR Ph · GCash · Maya · Works online and offline
          </small>
        </div>
      </section>
    </div>
  );
}
