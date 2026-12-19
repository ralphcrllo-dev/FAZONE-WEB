import { useMemo, useState } from "react";
import {
  VALID_ATHLETE_TIERS,
  VALID_EQUIPMENT_TRACKS,
  type AthleteTier,
  type EquipmentTrack,
} from "../../shared/catalog";
import { Icon } from "../components/Icons";
import JointReadinessPicker from "../components/JointReadinessPicker";
import { STACK_CATEGORY_META } from "../components/TrainingStackCalendar";
import { getExerciseSafe } from "../data/exercises";
import { EQUIPMENT_TRACK_LABELS, TIER_OVERVIEWS, type ResolvedDayPlan } from "../data/programSystem";
import type { ReadinessResult } from "../data/recoveryEngine";
import {
  getManilaDateKey,
  type AthleteProfileLocal,
  type JointZoneId,
  type LengthUnit,
  type StackPlanEntryRecord,
  type WeightUnit,
} from "../db/fazoneDb";

export default function TodayView({
  profile,
  plan,
  readiness,
  sorenessMap,
  weightUnit,
  lengthUnit,
  gameDayActive,
  isOnline,
  pendingSyncCount,
  canInstallApp,
  isIos,
  isStandalone,
  stackPlans = [],
  onChangeTier,
  onChangeTrack,
  onToggleGameDay,
  onToggleWeightUnit,
  onToggleLengthUnit,
  onUpdateSoreness,
  onSwapExercise,
  onResetSwaps,
  onStartWorkout,
  onOpenAnalyzer,
  onOpenLabSuite,
  onOpenPlanner,
  onToggleStackEntry,
  onInstallApp,
}: {
  profile: AthleteProfileLocal;
  plan: ResolvedDayPlan;
  readiness: ReadinessResult;
  sorenessMap: Record<JointZoneId, number>;
  weightUnit: WeightUnit;
  lengthUnit: LengthUnit;
  gameDayActive: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  canInstallApp: boolean;
  isIos: boolean;
  isStandalone: boolean;
  stackPlans?: StackPlanEntryRecord[];
  onChangeTier: (tier: AthleteTier) => void;
  onChangeTrack: (track: EquipmentTrack) => void;
  onToggleGameDay: () => void;
  onToggleWeightUnit: () => void;
  onToggleLengthUnit: () => void;
  onUpdateSoreness: (next: Record<JointZoneId, number>) => void;
  onSwapExercise: (originalId: string, swapToId: string) => void;
  onResetSwaps: () => void;
  onStartWorkout: () => void;
  onOpenAnalyzer: () => void;
  onOpenLabSuite?: (suite: "jump" | "lift" | "sprint") => void;
  onOpenPlanner?: () => void;
  onToggleStackEntry?: (entry: StackPlanEntryRecord) => Promise<void> | void;
  onInstallApp: () => void;
}) {
  const [showJointPicker, setShowJointPicker] = useState(false);

  const todayKey = useMemo(() => getManilaDateKey(), []);
  const todayStackItems = useMemo(
    () => stackPlans.filter((item) => item.manilaDate === todayKey),
    [stackPlans, todayKey]
  );

  const launchSuite = (suite: "jump" | "lift" | "sprint") => {
    if (onOpenLabSuite) {
      onOpenLabSuite(suite);
    } else {
      onOpenAnalyzer();
    }
  };

  const cycleNextSwap = (originalExerciseId: string, activeId: string, swapPool: string[]) => {
    const options = [originalExerciseId, ...swapPool].filter((v, idx, arr) => arr.indexOf(v) === idx);
    if (options.length <= 1) return;
    const currentIndex = options.indexOf(activeId);
    const nextId = options[(currentIndex + 1) % options.length] ?? originalExerciseId;
    onSwapExercise(originalExerciseId, nextId);
  };

  const completedThisWeek = profile.completedDayKeys.filter((k) =>
    k.startsWith(`${profile.tier}-w${profile.currentWeek}-`)
  ).length;

  const readinessColor =
    readiness.tendonStatus === "red"
      ? "#ef4444"
      : readiness.tendonStatus === "amber"
        ? "#f59e0b"
        : "var(--fa-green)";

  return (
    <div className="app-section">
      {/* Connectivity + Quick Prefs Bar */}
      <div className="app-utility-bar">
        <div className={`sync-pill ${isOnline ? "is-online" : "is-offline"}`}>
          <Icon name={isOnline ? "wifi" : "wifiOff"} size={14} />
          <span>
            {isOnline
              ? pendingSyncCount > 0
                ? `Online · Syncing (${pendingSyncCount})`
                : "Online · Synced"
              : "Offline Mode · Saved Locally"}
          </span>
        </div>

        <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="mini-pill" onClick={onToggleWeightUnit} title="Switch kg / lb">
            {weightUnit.toUpperCase()}
          </button>
          <button type="button" className="mini-pill" onClick={onToggleLengthUnit} title="Switch cm / in">
            {lengthUnit.toUpperCase()}
          </button>
          {!isStandalone && (canInstallApp || isIos) && (
            <button type="button" className="mini-pill is-active" onClick={onInstallApp}>
              <Icon name="download" size={14} />
              Install App
            </button>
          )}
        </div>
      </div>

      {/* Install Notice for iOS Safari when PWA prompt isn't programmatic */}
      {!isStandalone && !canInstallApp && isIos && (
        <div className="install-hint-banner">
          <Icon name="download" size={16} />
          <span>On iPhone Safari, tap Share then "Add to Home Screen" for full-screen offline court access.</span>
        </div>
      )}

      {/* Tier + Equipment Track Switcher Card */}
      <section className="myplan-hero">
        <div className="myplan-hero__top">
          <div>
            <h2 className="myplan-title">{plan.dayTitle}</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
              {TIER_OVERVIEWS[profile.tier].badge} · {plan.phaseLabel} · Day {profile.currentDay}/5 ({completedThisWeek}/5 this week)
            </p>
          </div>

          <div className="myplan-controls">
            <label className="compact-select">
              <span>Level</span>
              <select
                aria-label="Program difficulty tier"
                value={profile.tier}
                onChange={(e) => onChangeTier(e.target.value as AthleteTier)}
              >
                {VALID_ATHLETE_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {TIER_OVERVIEWS[t].badge}: {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </label>

            <label className="compact-select">
              <span>Gear</span>
              <select
                aria-label="Available equipment track"
                value={profile.equipmentTrack}
                onChange={(e) => onChangeTrack(e.target.value as EquipmentTrack)}
              >
                {VALID_EQUIPMENT_TRACKS.map((eq) => (
                  <option key={eq} value={eq}>
                    {EQUIPMENT_TRACK_LABELS[eq].shortLabel}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Metrics & Session Pills */}
        <div className="myplan-meta-pills">
          <span className="meta-pill">
            <Icon name="dumbbell" size={14} /> {plan.items.length} Exercises
          </span>
          <span className="meta-pill">
            <Icon name="clock" size={14} /> ~{plan.estimatedMinutes} Min
          </span>
          <span className="meta-pill">
            <Icon name="zap" size={14} /> {plan.totalContacts} Plyo Contacts
          </span>
          <button
            type="button"
            className={`meta-pill meta-pill--toggle ${gameDayActive ? "is-warn" : ""}`}
            onClick={onToggleGameDay}
          >
            <Icon name="activity" size={14} />
            {gameDayActive ? "Game Day On (-40% Plyos)" : "Game / Practice Today"}
          </button>
        </div>

        {/* Readiness Compact Strip */}
        <div className="readiness-strip">
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div className="readiness-badge" style={{ borderColor: readinessColor, color: readinessColor }}>
              {readiness.score}%
            </div>
            <div>
              <strong style={{ display: "block", fontSize: "0.9rem" }}>{readiness.headline}</strong>
              <span className="muted" style={{ fontSize: "0.78rem" }}>
                {plan.painAutoSwapsCount > 0
                  ? `${plan.painAutoSwapsCount} tendon-safe isometric swap active · ${readiness.maxZoneLabel}`
                  : readiness.maxZoneLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="fa-btn fa-btn--ghost fa-btn--small"
            onClick={() => setShowJointPicker((s) => !s)}
          >
            <Icon name="sliders" size={15} />
            {showJointPicker ? "Hide Joint Check" : "Check Joints"}
          </button>
        </div>

        {showJointPicker && (
          <div style={{ marginTop: "0.85rem", paddingTop: "0.85rem", borderTop: "1px solid var(--fa-border)" }}>
            <JointReadinessPicker sorenessMap={sorenessMap} onChange={onUpdateSoreness} compact />
          </div>
        )}
      </section>

      {/* Today's Training Stack Strip + 4 Quick-Launch Pills */}
      <section className="stk-today-strip" aria-label="Today's training stack">
        <div className="stk-today-strip__head">
          <div>
            <strong style={{ fontSize: "0.95rem" }}>Today&apos;s Training Stack</strong>
            <span className="muted" style={{ display: "block", fontSize: "0.76rem" }}>
              {todayStackItems.length > 0
                ? `${todayStackItems.filter((i) => i.completed).length}/${todayStackItems.length} scheduled items completed`
                : `No extra blocks scheduled for ${todayKey}`}
            </span>
          </div>
          {onOpenPlanner && (
            <button type="button" className="link-btn" onClick={onOpenPlanner}>
              Open Stack Plan →
            </button>
          )}
        </div>

        {todayStackItems.length > 0 && (
          <div className="stk-today-list">
            {todayStackItems.map((entry) => {
              const meta = STACK_CATEGORY_META[entry.category];
              return (
                <div
                  key={entry.id}
                  className={`stk-today-item ${entry.completed ? "is-done" : ""}`}
                  style={{ borderLeftColor: meta.color }}
                >
                  <div className="stk-today-item__info">
                    <span className="stk-today-item__cat" style={{ color: meta.color }}>
                      {meta.label}
                    </span>
                    <strong className="stk-today-item__title">{entry.title}</strong>
                    {(entry.targetZone || entry.targetRpe !== null) && (
                      <span className="stk-today-item__meta">
                        {entry.targetZone ?? ""}
                        {entry.targetZone && entry.targetRpe !== null ? " · " : ""}
                        {entry.targetRpe !== null ? `RPE ${entry.targetRpe}` : ""}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`stk-done-btn ${entry.completed ? "is-checked" : ""}`}
                    onClick={() => {
                      if (onToggleStackEntry) void onToggleStackEntry(entry);
                    }}
                    aria-label={entry.completed ? `Mark ${entry.title} pending` : `Mark ${entry.title} done`}
                  >
                    <Icon name="check" size={12} />
                    {entry.completed ? "Done" : "Mark"}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="stk-quick-pills">
          <button type="button" className="stk-quick-pill is-jump" onClick={() => launchSuite("jump")}>
            <Icon name="jump" size={15} /> Jump Lab
          </button>
          <button type="button" className="stk-quick-pill is-lift" onClick={() => launchSuite("lift")}>
            <Icon name="dumbbell" size={15} /> Lift VBT
          </button>
          <button type="button" className="stk-quick-pill is-sprint" onClick={() => launchSuite("sprint")}>
            <Icon name="activity" size={15} /> Sprint
          </button>
          <button
            type="button"
            className="stk-quick-pill is-plan"
            onClick={() => {
              if (onOpenPlanner) onOpenPlanner();
            }}
          >
            <Icon name="calendar" size={15} /> Stack Plan
          </button>
        </div>
      </section>

      {/* GymVerse-inspired My Plan Exercise Stack */}
      <section aria-label="Today's exercises" style={{ display: "grid", gap: "0.7rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
          <strong style={{ fontSize: "0.92rem", letterSpacing: "-0.01em" }}>
            Day {profile.currentDay} Lineup ({EQUIPMENT_TRACK_LABELS[profile.equipmentTrack].label})
          </strong>
          {Object.keys(profile.customSwaps).length > 0 && (
            <button type="button" className="link-btn" onClick={onResetSwaps}>
              Reset swaps
            </button>
          )}
        </div>

        {plan.items.map((item, idx) => {
          const baseTemplateId = item.swappedFromId ?? item.exercise.id;
          const baseSpec = getExerciseSafe(baseTemplateId);
          const canSwap = !item.painSwapped && baseSpec.swapPool.length > 0;
          return (
            <article key={`${item.slotIndex}-${item.exercise.id}`} className="plan-ex-card">
              <div className="plan-ex-card__idx" aria-hidden="true">
                {String(idx + 1).padStart(2, "0")}
              </div>

              <div className="plan-ex-card__body">
                <strong className="plan-ex-card__title">{item.variantTitle}</strong>
                <div className="plan-ex-card__meta">
                  <span>{item.exercise.muscleBadge} · L{item.level}</span>
                  <span>·</span>
                  <span>{item.sets} sets x {item.repTarget}</span>
                  <span>·</span>
                  <span>RPE {item.rpeTarget}</span>
                  <span>·</span>
                  <span>Rest {item.restSec}s</span>
                  {item.painSwapped && (
                    <span className="inline-status-chip inline-status-chip--warn">
                      · {item.painReason || "Tendon-Safe Swap"}
                    </span>
                  )}
                  {!item.painSwapped && item.swappedFromId && (
                    <span className="inline-status-chip inline-status-chip--info">· Swapped</span>
                  )}
                </div>
              </div>

              {canSwap && (
                <button
                  type="button"
                  className="swap-icon-btn"
                  title="One-tap swap alternative drill"
                  aria-label={`Swap ${item.variantTitle}`}
                  onClick={() => cycleNextSwap(baseTemplateId, item.exercise.id, baseSpec.swapPool)}
                >
                  <Icon name="swap" size={16} />
                </button>
              )}
            </article>
          );
        })}
      </section>

      {/* Primary Action Strip */}
      <div className="today-cta-dock">
        <button
          type="button"
          className="fa-btn fa-btn--primary fa-btn--large fa-btn--block"
          onClick={onStartWorkout}
        >
          <Icon name="play" size={18} />
          START WORKOUT · DAY {profile.currentDay}
        </button>
        <button
          type="button"
          className="fa-btn fa-btn--ghost"
          onClick={() => launchSuite("jump")}
          title="Jump & RSI Analyzer"
        >
          <Icon name="jump" size={18} />
          Jump Test
        </button>
      </div>
    </div>
  );
}
