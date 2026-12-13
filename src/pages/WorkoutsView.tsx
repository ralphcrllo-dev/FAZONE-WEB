import { useEffect, useMemo, useRef, useState } from "react";
import { VALID_ATHLETE_TIERS, type AthleteTier } from "../../shared/catalog";
import ExerciseMotionPlayer from "../components/ExerciseMotionPlayer";
import { Icon } from "../components/Icons";
import {
  EQUIPMENT_TRACK_LABELS,
  getDayTemplate,
  resolveDayWorkout,
  suggestNextLoad,
  TIER_OVERVIEWS,
} from "../data/programSystem";
import { kgToLb, lbToKg } from "../data/jumpPhysics";
import type {
  AthleteProfileLocal,
  JointZoneId,
  LoggedExerciseRecord,
  LoggedSetEntry,
  WeightUnit,
  WorkoutSessionRecord,
} from "../db/fazoneDb";

function playRestChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore blocked WebAudio in non-interactive test runners
  }
}

export default function WorkoutsView({
  profile,
  sorenessMap,
  weightUnit,
  gameDayActive,
  activeRunnerOpen,
  initialWeek,
  initialDay,
  onChangeTier,
  onSetRecallLevel,
  onOpenRunner,
  onCloseRunner,
  onCompleteWorkout,
}: {
  profile: AthleteProfileLocal;
  sorenessMap: Record<JointZoneId, number>;
  weightUnit: WeightUnit;
  gameDayActive: boolean;
  activeRunnerOpen: boolean;
  initialWeek: 1 | 2 | 3 | 4;
  initialDay: 1 | 2 | 3 | 4 | 5;
  onChangeTier: (tier: AthleteTier) => void;
  onSetRecallLevel: (exerciseId: string, level: 1 | 2 | 3) => void;
  onOpenRunner: (week: 1 | 2 | 3 | 4, day: 1 | 2 | 3 | 4 | 5) => void;
  onCloseRunner: () => void;
  onCompleteWorkout: (
    week: 1 | 2 | 3 | 4,
    day: 1 | 2 | 3 | 4 | 5,
    dayTitle: string,
    durationSec: number,
    completedContacts: number,
    exercises: LoggedExerciseRecord[]
  ) => Promise<void> | void;
}) {
  const [selectedWeek, setSelectedWeek] = useState<1 | 2 | 3 | 4>(initialWeek);
  const [selectedDay, setSelectedDay] = useState<1 | 2 | 3 | 4 | 5>(initialDay);
  const [activeExIdx, setActiveExIdx] = useState(0);

  const [setLogs, setSetLogs] = useState<Record<string, LoggedSetEntry[]>>({});
  const [checkedSets, setCheckedSets] = useState<Record<string, boolean>>({});
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  const restEndMsRef = useRef<number>(0);
  const [saving, setSaving] = useState(false);
  const [recapModal, setRecapModal] = useState<WorkoutSessionRecord | null>(null);

  const sessionStartRef = useRef<number>(Date.now());

  useEffect(() => {
    setSelectedWeek(initialWeek);
    setSelectedDay(initialDay);
  }, [initialWeek, initialDay]);

  const resolvedPlan = useMemo(
    () =>
      resolveDayWorkout({
        tier: profile.tier,
        equipmentTrack: profile.equipmentTrack,
        week: selectedWeek,
        day: selectedDay,
        sorenessMap,
        customSwaps: profile.customSwaps,
        recallLevels: profile.recallLevels,
        gameDayActive,
      }),
    [
      profile.tier,
      profile.equipmentTrack,
      profile.customSwaps,
      profile.recallLevels,
      selectedWeek,
      selectedDay,
      sorenessMap,
      gameDayActive,
    ]
  );

  // Initialize editable sets when starting runner or switching day
  useEffect(() => {
    if (!activeRunnerOpen) return;
    sessionStartRef.current = Date.now();
    setActiveExIdx(0);
    setCheckedSets({});
    const init: Record<string, LoggedSetEntry[]> = {};
    for (const item of resolvedPlan.items) {
      init[item.exercise.id] = Array.from({ length: item.sets }, (_, i) => ({
        setNumber: i + 1,
        reps: item.defaultReps,
        loadKg: item.defaultLoadKg,
        rpe: Math.round(item.rpeTarget),
      }));
    }
    setSetLogs(init);
    // Keep initial day logs cleanly when runner launches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRunnerOpen, selectedWeek, selectedDay, profile.tier]);

  // Populate default rows if a pain-swap or Game-Day swap changes an active exercise ID mid-session
  useEffect(() => {
    if (!activeRunnerOpen) return;
    setSetLogs((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of resolvedPlan.items) {
        if (!next[item.exercise.id]) {
          changed = true;
          next[item.exercise.id] = Array.from({ length: item.sets }, (_, i) => ({
            setNumber: i + 1,
            reps: item.defaultReps,
            loadKg: item.defaultLoadKg,
            rpe: Math.round(item.rpeTarget),
          }));
        }
      }
      return changed ? next : prev;
    });
  }, [activeRunnerOpen, resolvedPlan]);

  // Screen Wake Lock while workout timer is open
  useEffect(() => {
    if (!activeRunnerOpen || !("wakeLock" in navigator)) return;
    let wakeLock: { release?: () => Promise<void> } | null = null;
    (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release?: () => Promise<void> }> } })
      .wakeLock?.request("screen")
      .then((lock) => {
        wakeLock = lock;
      })
      .catch(() => {});
    return () => {
      wakeLock?.release?.().catch(() => {});
    };
  }, [activeRunnerOpen]);

  const startRestCountdown = (seconds: number) => {
    if (seconds <= 0) {
      restEndMsRef.current = 0;
      setRestSecondsLeft(0);
      return;
    }
    restEndMsRef.current = Date.now() + seconds * 1000;
    setRestSecondsLeft(seconds);
  };

  // Wall-clock rest timer (survives screen lock / background tabs accurately)
  useEffect(() => {
    if (restSecondsLeft <= 0 || restEndMsRef.current <= 0) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((restEndMsRef.current - Date.now()) / 1000));
      setRestSecondsLeft(remaining);
      if (remaining === 0) {
        restEndMsRef.current = 0;
        playRestChime();
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate([120, 60, 120]);
        }
      }
    };
    const intervalId = window.setInterval(tick, 500);
    return () => window.clearInterval(intervalId);
  }, [restSecondsLeft]);

  const activeItem = resolvedPlan.items[activeExIdx] ?? resolvedPlan.items[0]!;
  const currentSets = setLogs[activeItem.exercise.id] ?? [];

  const updateSetField = (
    exId: string,
    setIdx: number,
    patch: Partial<LoggedSetEntry>
  ) => {
    setSetLogs((prev) => {
      const rows = [...(prev[exId] ?? [])];
      const existing = rows[setIdx];
      if (!existing) return prev;
      rows[setIdx] = { ...existing, ...patch };
      return { ...prev, [exId]: rows };
    });
  };

  const toggleSetComplete = (exId: string, setIdx: number, restSec: number) => {
    const key = `${exId}-${setIdx}`;
    const willBeDone = !checkedSets[key];
    setCheckedSets((prev) => ({ ...prev, [key]: willBeDone }));
    if (willBeDone) {
      startRestCountdown(restSec);
    }
  };

  const handleFinishSession = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const durationSec = Math.max(60, Math.round((Date.now() - sessionStartRef.current) / 1000));
      const exercises: LoggedExerciseRecord[] = resolvedPlan.items.map((item) => ({
        exerciseId: item.exercise.id,
        title: item.variantTitle,
        levelPerformed: item.level,
        swappedFromId: item.swappedFromId,
        painSwapped: item.painSwapped,
        sets: setLogs[item.exercise.id] ?? [],
      }));

      await onCompleteWorkout(
        selectedWeek,
        selectedDay,
        resolvedPlan.dayTitle,
        durationSec,
        resolvedPlan.totalContacts,
        exercises
      );

      setRecapModal({
        id: `recap-${Date.now()}`,
        profileId: profile.id,
        manilaDate: "",
        tier: profile.tier,
        equipmentTrack: profile.equipmentTrack,
        week: selectedWeek,
        day: selectedDay,
        dayTitle: resolvedPlan.dayTitle,
        durationSec,
        completedContacts: resolvedPlan.totalContacts,
        gameDayAdjusted: gameDayActive,
        exercises,
        completedAt: new Date().toISOString(),
        syncStatus: "pending",
      });
    } finally {
      setSaving(false);
    }
  };

  if (recapModal) {
    const totalLoggedSets = recapModal.exercises.reduce((a, e) => a + e.sets.length, 0);
    return (
      <div className="app-section">
        <div className="recap-card">
          <div className="recap-card__badge">
            <Icon name="trophy" size={28} />
          </div>
          <h2 style={{ margin: 0, fontSize: "1.65rem", fontWeight: 800 }}>
            {recapModal.dayTitle} Complete
          </h2>
          <span className="inline-status-chip">
            Workout Logged · Week {recapModal.week} Day {recapModal.day}
          </span>
          <p className="muted" style={{ margin: 0, maxWidth: "30rem" }}>
            Saved to your device IndexedDB cleanly and queued for Supabase cloud sync when online.
          </p>

          <div className="recap-stats">
            <div>
              <span>Sets Logged</span>
              <strong>{totalLoggedSets}</strong>
            </div>
            <div>
              <span>Plyo Contacts</span>
              <strong>{recapModal.completedContacts}</strong>
            </div>
            <div>
              <span>Time</span>
              <strong>{Math.max(1, Math.round(recapModal.durationSec / 60))}m</strong>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", justifyContent: "center", width: "100%" }}>
            <button
              type="button"
              className="fa-btn fa-btn--primary"
              onClick={() => {
                setRecapModal(null);
                onCloseRunner();
              }}
            >
              Continue Next Day
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeRunnerOpen) {
    const previousDoneSet = currentSets.find((_, i) => checkedSets[`${activeItem.exercise.id}-${i}`]);
    const suggestion = previousDoneSet
      ? suggestNextLoad({
          previousLoadKg: previousDoneSet.loadKg,
          lastRpe: previousDoneSet.rpe,
          category: activeItem.exercise.category,
          weightUnit,
        })
      : null;

    return (
      <div className="app-section runner-shell">
        {/* Runner Header */}
        <div className="runner-header">
          <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={onCloseRunner}>
            <Icon name="back" size={16} /> Program Grid
          </button>
          <span className="runner-crumb">
            W{selectedWeek} · D{selectedDay} ({activeExIdx + 1}/{resolvedPlan.items.length})
          </span>
        </div>

        {/* Floating Rest Countdown Bar */}
        {restSecondsLeft > 0 && (
          <div className="rest-timer-bar" role="status">
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Icon name="clock" size={16} />
              <strong>Rest Timer:</strong>
              <span style={{ fontFamily: "var(--fa-mono)", fontSize: "1.05rem", color: "var(--fa-green)", fontWeight: 700 }}>
                {Math.floor(restSecondsLeft / 60)}:{String(restSecondsLeft % 60).padStart(2, "0")}
              </span>
            </div>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              <button type="button" className="mini-pill" onClick={() => startRestCountdown(Math.max(0, restSecondsLeft - 15))}>
                -15s
              </button>
              <button type="button" className="mini-pill" onClick={() => startRestCountdown(restSecondsLeft + 15)}>
                +15s
              </button>
              <button type="button" className="mini-pill is-active" onClick={() => startRestCountdown(0)}>
                Skip
              </button>
            </div>
          </div>
        )}

        {/* Exercise Selector Pills */}
        <div className="runner-ex-strip">
          {resolvedPlan.items.map((it, idx) => (
            <button
              key={it.exercise.id}
              type="button"
              className={`runner-ex-pill ${idx === activeExIdx ? "is-active" : ""}`}
              onClick={() => setActiveExIdx(idx)}
            >
              <span>{String(idx + 1).padStart(2, "0")}</span>
              <strong>{it.exercise.name}</strong>
            </button>
          ))}
        </div>

        {/* Biomechanical Motion Player + Setup */}
        <div className="runner-main-grid">
          <div>
            <ExerciseMotionPlayer
              exerciseId={activeItem.exercise.id}
              title={activeItem.variantTitle}
              pattern={activeItem.exercise.motionPattern}
              profileId={profile.id}
            />

            {/* Per-exercise Level Recall (L1 / L2 / L3) */}
            <div className="recall-bar">
              <span className="muted" style={{ fontSize: "0.78rem" }}>Progression Level:</span>
              <div style={{ display: "flex", gap: "0.35rem" }}>
                {([1, 2, 3] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`mini-pill ${activeItem.level === lvl ? "is-active" : ""}`}
                    onClick={() => onSetRecallLevel(activeItem.exercise.id, lvl)}
                  >
                    {activeItem.exercise.levels[lvl].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Native semantic <details> Cues & Faults Disclosure */}
            <details className="cues-box fa-disclosure">
              <summary style={{ padding: 0, fontSize: "0.88rem" }}>
                <span>Form Cues &amp; Common Faults</span>
                <Icon name="chevron" size={16} className="fa-disclosure__chevron" />
              </summary>
              <div className="cues-box__body">
                <p className="muted" style={{ margin: "0 0 0.5rem", fontSize: "0.84rem" }}>
                  <strong>Setup:</strong> {activeItem.variantSetup}
                </p>
                <strong style={{ fontSize: "0.82rem", color: "var(--fa-green)" }}>Coach Cues</strong>
                <ul className="cues-list">
                  {activeItem.exercise.cues.map((c) => <li key={c}>{c}</li>)}
                </ul>
                <strong style={{ fontSize: "0.82rem", color: "#fbbf24" }}>Fix Common Faults</strong>
                <ul className="cues-list">
                  {activeItem.exercise.commonFaults.map((f) => <li key={f}>{f}</li>)}
                </ul>
              </div>
            </details>
          </div>

          {/* Inline Set Logger */}
          <div className="set-logger-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: "0 0 0.2rem", fontSize: "1.12rem", fontWeight: 700 }}>{activeItem.variantTitle}</h3>
                <span className="muted" style={{ fontSize: "0.82rem" }}>
                  {activeItem.exercise.muscleBadge} · Target: {activeItem.sets} sets x {activeItem.repTarget} · RPE {activeItem.rpeTarget} · Rest {activeItem.restSec}s
                </span>
              </div>
            </div>

            {suggestion && (
              <div className="load-suggestion-pill">
                <span>{suggestion.hint}</span>
                {suggestion.suggestedLoadKg !== previousDoneSet?.loadKg && (
                  <button
                    type="button"
                    className="mini-pill is-active"
                    onClick={() => {
                      const nextUnchecked = currentSets.findIndex((_, i) => !checkedSets[`${activeItem.exercise.id}-${i}`]);
                      if (nextUnchecked >= 0) {
                        updateSetField(activeItem.exercise.id, nextUnchecked, { loadKg: suggestion.suggestedLoadKg });
                      }
                    }}
                  >
                    Apply to next set
                  </button>
                )}
              </div>
            )}

            <div className="set-rows">
              {currentSets.map((row, idx) => {
                const isDone = Boolean(checkedSets[`${activeItem.exercise.id}-${idx}`]);
                const displayedLoad = weightUnit === "lb" ? kgToLb(row.loadKg) : row.loadKg;
                return (
                  <div key={row.setNumber} className={`set-row ${isDone ? "is-done" : ""}`}>
                    <span className="set-row__num">S{row.setNumber}</span>

                    <label className="set-input">
                      <span>{weightUnit.toUpperCase()}</span>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={400}
                        value={displayedLoad}
                        onChange={(e) => {
                          const raw = Math.max(0, Number(e.target.value) || 0);
                          updateSetField(activeItem.exercise.id, idx, {
                            loadKg: weightUnit === "lb" ? lbToKg(raw) : raw,
                          });
                        }}
                      />
                    </label>

                    <label className="set-input">
                      <span>Reps / s</span>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={row.reps}
                        onChange={(e) =>
                          updateSetField(activeItem.exercise.id, idx, {
                            reps: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                      />
                    </label>

                    <label className="set-input">
                      <span>RPE</span>
                      <input
                        type="number"
                        min={5}
                        max={10}
                        step="0.5"
                        value={row.rpe}
                        onChange={(e) =>
                          updateSetField(activeItem.exercise.id, idx, {
                            rpe: Math.min(10, Math.max(5, Number(e.target.value) || 8)),
                          })
                        }
                      />
                    </label>

                    <button
                      type="button"
                      className={`set-check-btn ${isDone ? "is-checked" : ""}`}
                      aria-label={`Mark set ${row.setNumber} complete`}
                      onClick={() => toggleSetComplete(activeItem.exercise.id, idx, activeItem.restSec)}
                    >
                      <Icon name="check" size={16} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="runner-nav-actions">
              {activeExIdx < resolvedPlan.items.length - 1 ? (
                <button
                  type="button"
                  className="fa-btn fa-btn--primary fa-btn--block"
                  onClick={() => setActiveExIdx((i) => Math.min(resolvedPlan.items.length - 1, i + 1))}
                >
                  Next Exercise ({activeExIdx + 2}/{resolvedPlan.items.length}) →
                </button>
              ) : (
                <button
                  type="button"
                  className="fa-btn fa-btn--primary fa-btn--block fa-btn--large"
                  disabled={saving}
                  onClick={handleFinishSession}
                >
                  <Icon name="check" size={18} />
                  {saving ? "Saving Offline..." : `Complete Day ${selectedDay} & Save Session`}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-section">
      {/* 3-Tier Switcher */}
      <div className="tablist-row" role="tablist" aria-label="Jump Program Levels">
        {VALID_ATHLETE_TIERS.map((t) => {
          const overview = TIER_OVERVIEWS[t];
          const active = profile.tier === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              className="underline-tab"
              onClick={() => onChangeTier(t)}
            >
              {overview.badge} · {overview.title}
            </button>
          );
        })}
      </div>

      {/* Week Selector */}
      <div className="week-tabs">
        {([1, 2, 3, 4] as const).map((wk) => (
          <button
            key={wk}
            type="button"
            className={`mini-pill ${selectedWeek === wk ? "is-active" : ""}`}
            onClick={() => setSelectedWeek(wk)}
          >
            Week {wk} {wk === 4 ? "(Peak Taper)" : ""}
          </button>
        ))}
      </div>

      {/* 5-Day Blueprint Grid */}
      <div className="days-grid">
        {([1, 2, 3, 4, 5] as const).map((dayNum) => {
          const tpl = getDayTemplate(profile.tier, selectedWeek, dayNum);
          const dayKey = `${profile.tier}-w${selectedWeek}-d${dayNum}`;
          const isCompleted = profile.completedDayKeys.includes(dayKey);
          const isCurrent = profile.currentWeek === selectedWeek && profile.currentDay === dayNum;

          return (
            <article
              key={dayNum}
              className={`day-card ${isCurrent ? "is-current" : ""} ${isCompleted ? "is-done" : ""}`}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                <span className="day-card__kicker">
                  Week {selectedWeek} · Day {dayNum} {tpl.isRecoveryDay ? "· Tendon Flow" : ""}
                </span>
                {isCompleted ? (
                  <span className="status-pill status-pill--paid">Done</span>
                ) : isCurrent ? (
                  <span className="status-pill status-pill--pending">Up Next</span>
                ) : null}
              </div>

              <h3 className="day-card__title">{tpl.title}</h3>
              <p className="muted" style={{ margin: 0, fontSize: "0.82rem", lineHeight: 1.45 }}>
                {tpl.focusSubtitle}
              </p>

              <div className="muted" style={{ fontSize: "0.76rem" }}>
                {tpl.items.length} exercises · {EQUIPMENT_TRACK_LABELS[profile.equipmentTrack].shortLabel}
              </div>

              <button
                type="button"
                className={`fa-btn ${isCurrent ? "fa-btn--primary" : "fa-btn--ghost"} fa-btn--small fa-btn--block`}
                onClick={() => {
                  setSelectedDay(dayNum);
                  onOpenRunner(selectedWeek, dayNum);
                }}
              >
                <Icon name="play" size={14} />
                {isCompleted ? "Repeat Day" : `Start Day ${dayNum}`}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
