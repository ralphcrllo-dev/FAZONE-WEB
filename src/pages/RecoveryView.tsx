import { useState } from "react";
import { Icon } from "../components/Icons";
import JointReadinessPicker from "../components/JointReadinessPicker";
import {
  computeDailyNutritionPlan,
  computeSleepCycles,
  SLEEP_HABIT_CHECKLIST,
  type ReadinessResult,
  type TrainingDayType,
} from "../data/recoveryEngine";
import type { AthleteProfileLocal, JointZoneId, RecoveryCheckinRecord } from "../db/fazoneDb";

export default function RecoveryView({
  profile,
  todayCheckin,
  recentCheckins,
  readiness,
  onSaveCheckin,
  onUpdateWakeTime,
}: {
  profile: AthleteProfileLocal;
  todayCheckin: RecoveryCheckinRecord;
  recentCheckins: RecoveryCheckinRecord[];
  readiness: ReadinessResult;
  onSaveCheckin: (patch: {
    sleepHours?: number;
    sleepQuality?: 1 | 2 | 3 | 4 | 5;
    hydrationLiters?: number;
    sorenessMap?: Record<JointZoneId, number>;
    completedHabits?: string[];
  }) => void;
  onUpdateWakeTime: (wakeHHMM: string) => void;
}) {
  const [dayType, setDayType] = useState<TrainingDayType>("jump");

  const sleepPlan = computeSleepCycles(profile.wakeTime || "06:30");
  const nutritionPlan = computeDailyNutritionPlan({
    weightKg: profile.weightKg,
    heightCm: profile.heightCm,
    age: profile.age,
    dayType,
  });

  const readinessColor =
    readiness.tendonStatus === "red"
      ? "#ef4444"
      : readiness.tendonStatus === "amber"
        ? "#f59e0b"
        : "var(--fa-green)";

  const toggleHabit = (habitId: string) => {
    const exists = todayCheckin.completedHabits.includes(habitId);
    const next = exists
      ? todayCheckin.completedHabits.filter((h) => h !== habitId)
      : [...todayCheckin.completedHabits, habitId];
    onSaveCheckin({ completedHabits: next });
  };

  return (
    <div className="app-section recovery-layout">
      {/* Top Readiness Card */}
      <section className="dcard recovery-hero">
        <div className="recovery-hero__ring" style={{ borderColor: readinessColor }}>
          <strong style={{ color: readinessColor }}>{readiness.score}%</strong>
          <span>READINESS</span>
        </div>

        <div style={{ display: "grid", gap: "0.45rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800 }}>{readiness.headline}</h2>
          <span className="inline-status-chip" style={{ color: readinessColor }}>
            {todayCheckin.manilaDate} · {readiness.tendonStatus.toUpperCase()} ZONE
          </span>
          <ul className="cues-list" style={{ margin: 0 }}>
            {readiness.recommendations.map((rec) => (
              <li key={rec}>{rec}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* Joint Check Interactive Map */}
      <section className="dcard">
        <JointReadinessPicker
          sorenessMap={todayCheckin.sorenessMap}
          onChange={(nextMap) => onSaveCheckin({ sorenessMap: nextMap })}
        />
      </section>

      {/* Sleep Optimizer & Hydration Grid */}
      <div className="recovery-two-col">
        <section className="dcard" style={{ display: "grid", gap: "0.9rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Icon name="moon" size={18} />
            <h3 style={{ margin: 0, fontSize: "1.05rem" }}>Sleep Cycle Optimizer</h3>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="rec-sleep-hrs">Last Night Sleep (hrs)</label>
              <input
                id="rec-sleep-hrs"
                type="number"
                step="0.5"
                min={3}
                max={12}
                value={todayCheckin.sleepHours}
                onChange={(e) => onSaveCheckin({ sleepHours: Math.min(12, Math.max(3, Number(e.target.value) || 7)) })}
              />
            </div>

            <div className="field">
              <label htmlFor="rec-wake-time">Target Wake Time</label>
              <input
                id="rec-wake-time"
                type="time"
                value={profile.wakeTime || "06:30"}
                onChange={(e) => onUpdateWakeTime(e.target.value)}
              />
            </div>
          </div>

          <div>
            <span className="muted" style={{ display: "block", fontSize: "0.78rem", marginBottom: "0.35rem" }}>
              Sleep Quality (1 Poor - 5 Peak CNS)
            </span>
            <div style={{ display: "flex", gap: "0.4rem" }}>
              {([1, 2, 3, 4, 5] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  className={`mini-pill ${todayCheckin.sleepQuality === q ? "is-active" : ""}`}
                  onClick={() => onSaveCheckin({ sleepQuality: q })}
                >
                  {q}/5
                </button>
              ))}
            </div>
          </div>

          <div className="sleep-cycles-box">
            <div>
              <span>5 Cycles (7h 45m)</span>
              <strong>{sleepPlan.bedtime5Cycles}</strong>
            </div>
            <div>
              <span>6 Cycles (9h 15m Peak)</span>
              <strong style={{ color: "var(--fa-green)" }}>{sleepPlan.bedtime6Cycles}</strong>
            </div>
            <div>
              <span>Lights &amp; Phone Off</span>
              <strong>{sleepPlan.windDownStart}</strong>
            </div>
          </div>

          <div style={{ display: "grid", gap: "0.45rem" }}>
            <strong style={{ fontSize: "0.84rem" }}>Tonight's Recovery Checklist</strong>
            {SLEEP_HABIT_CHECKLIST.map((hab) => {
              const checked = todayCheckin.completedHabits.includes(hab.id);
              return (
                <label key={hab.id} className="consent-check" style={{ fontSize: "0.82rem" }}>
                  <input type="checkbox" checked={checked} onChange={() => toggleHabit(hab.id)} />
                  <span>{hab.label}</span>
                </label>
              );
            })}
          </div>
        </section>

        {/* Nutrition & Hydration Engine */}
        <section className="dcard" style={{ display: "grid", gap: "0.9rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Icon name="flame" size={18} />
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>Jump Fueling &amp; Macros</h3>
            </div>
            <span className="muted" style={{ fontFamily: "var(--fa-mono)", fontSize: "0.78rem" }}>
              For {profile.weightKg} kg athlete
            </span>
          </div>

          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            {(
              [
                { id: "jump", label: "Jump / Heavy Day" },
                { id: "conditioning", label: "Court Scrimmage" },
                { id: "rest", label: "Rest Day" },
              ] as const
            ).map((dt) => (
              <button
                key={dt.id}
                type="button"
                className={`mini-pill ${dayType === dt.id ? "is-active" : ""}`}
                onClick={() => setDayType(dt.id)}
              >
                {dt.label}
              </button>
            ))}
          </div>

          <div className="macro-grid">
            <div>
              <span>Calories</span>
              <strong>{nutritionPlan.calories} kcal</strong>
            </div>
            <div>
              <span>Protein</span>
              <strong style={{ color: "var(--fa-green)" }}>{nutritionPlan.proteinGrams}g</strong>
            </div>
            <div>
              <span>Carbs</span>
              <strong>{nutritionPlan.carbsGrams}g</strong>
            </div>
            <div>
              <span>Fats</span>
              <strong>{nutritionPlan.fatsGrams}g</strong>
            </div>
            <div>
              <span>Target Fluid</span>
              <strong>{nutritionPlan.waterLiters} L</strong>
            </div>
          </div>

          <div className="field">
            <label htmlFor="rec-hydration">Logged Water Today ({todayCheckin.hydrationLiters.toFixed(1)} L)</label>
            <input
              id="rec-hydration"
              type="range"
              min={0.5}
              max={5.0}
              step={0.1}
              value={todayCheckin.hydrationLiters}
              onChange={(e) => onSaveCheckin({ hydrationLiters: Number(e.target.value) })}
              style={{ width: "100%", accentColor: "#22c55e" }}
            />
          </div>

          <div>
            {nutritionPlan.meals.map((meal) => (
              <div key={meal.slot} className="meal-card">
                <strong style={{ display: "block", fontSize: "0.92rem" }}>
                  <span style={{ color: "var(--fa-green)", marginRight: "0.4rem" }}>{meal.slot}</span>
                  {meal.title}
                </strong>
                <p className="muted" style={{ margin: "0.18rem 0 0", fontSize: "0.82rem", lineHeight: 1.45 }}>
                  {meal.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Recent Sleep & Readiness Trend Strip */}
      {recentCheckins.length > 0 && (
        <section className="dcard">
          <strong style={{ display: "block", marginBottom: "0.65rem", fontSize: "0.9rem" }}>
            14-Day Check-In History
          </strong>
          <div className="trend-strip">
            {recentCheckins.slice(-14).map((c) => (
              <div key={c.id} className="trend-strip__item">
                <span>{c.manilaDate.slice(5)}</span>
                <strong style={{ color: c.tendonStatus === "red" ? "#ef4444" : c.tendonStatus === "amber" ? "#f59e0b" : "var(--fa-green)" }}>
                  {c.readinessScore}%
                </strong>
                <small>{c.sleepHours}h</small>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
