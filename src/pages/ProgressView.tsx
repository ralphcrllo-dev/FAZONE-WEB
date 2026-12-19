import { useMemo, useState } from "react";
import { VALID_JUMP_PROTOCOLS, type EquipmentTrack, type JumpProtocol } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import {
  computeStackStreakDays,
  getDatesRange,
  getMondayOfWeek,
  shiftManilaDate,
} from "../components/TrainingStackCalendar";
import { cmToInches, formatHeightUnit, formatWeightUnit } from "../data/jumpPhysics";
import {
  computeEur,
  computeSingleLegAsymmetry,
  EXERCISE_VBT_PROFILES,
  SPRINT_DRILL_SPECS,
  type LiftExerciseKey,
  type SprintDrillKey,
} from "../data/metricPhysics";
import {
  buildMomentumBars,
  EQUIPMENT_TRACK_LABELS,
  filterMeasurementsByProtocol,
  PROTOCOL_LABELS,
} from "../data/programSystem";
import {
  deleteMediaBlobById,
  exportBackupJson,
  getManilaDateKey,
  importBackupJson,
  type AthleteProfileLocal,
  type JumpMeasurementRecord,
  type LengthUnit,
  type LiftVbtSessionRecord,
  type MediaBlobRecord,
  type SprintSessionRecord,
  type StackPlanEntryRecord,
  type WeightUnit,
  type WorkoutSessionRecord,
} from "../db/fazoneDb";
import type { PublicAthleteAccount } from "../lib/api";

type ProgressPillar = "jump" | "lift" | "sprint" | "stack";

function formatExerciseLabel(key: string): string {
  const known = EXERCISE_VBT_PROFILES[key as LiftExerciseKey];
  if (known) return known.label;
  return key
    .split("_")
    .map((p) => (p ? p[0]!.toUpperCase() + p.slice(1) : ""))
    .join(" ");
}

function formatDrillLabel(key: string): string {
  const known = SPRINT_DRILL_SPECS[key as SprintDrillKey];
  if (known) return known.label;
  return key.toUpperCase();
}

function TrendLineSvg({
  points,
  stroke,
  unit,
  ariaLabel,
  invertNote,
}: {
  points: { label: string; value: number }[];
  stroke: string;
  unit: string;
  ariaLabel: string;
  invertNote?: string;
}) {
  if (points.length === 0) return null;
  const w = 420;
  const h = 152;
  const padX = 34;
  const padTop = 22;
  const padBot = 28;
  const vals = points.map((p) => p.value);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = Math.max(rawMax - rawMin, rawMax === 0 ? 1 : Math.abs(rawMax) * 0.12);
  const minV = rawMin - span * 0.25;
  const maxV = rawMax + span * 0.25;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBot;

  const coords = points.map((pt, i) => {
    const x = points.length === 1 ? padX + plotW / 2 : padX + (i / (points.length - 1)) * plotW;
    const norm = (pt.value - minV) / (maxV - minV || 1);
    const y = padTop + plotH * (1 - norm);
    return { x, y, label: pt.label, value: pt.value };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  return (
    <div className="prog-svg-wrap">
      <svg viewBox={`0 0 ${w} ${h}`} className="ja-chart-svg" role="img" aria-label={ariaLabel}>
        {[0, 0.5, 1].map((t) => {
          const gy = padTop + plotH * (1 - t);
          const labelVal = minV + (maxV - minV) * t;
          return (
            <g key={t}>
              <line x1={padX} x2={w - padX} y1={gy} y2={gy} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
              <text x={padX - 6} y={gy + 4} textAnchor="end" fill="#9ca3af" fontSize="9.5" fontFamily="var(--fa-mono)">
                {labelVal.toFixed(unit === "s" ? 2 : unit === "m/s" ? 2 : 0)}
              </text>
            </g>
          );
        })}
        {coords.length >= 2 && (
          <polyline
            fill="none"
            stroke={stroke}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle cx={c.x} cy={c.y} r={4} fill={stroke} stroke="#0b0d0a" strokeWidth={1.5} />
            <text
              x={c.x}
              y={c.y - 9}
              textAnchor="middle"
              fill="#f5f5f4"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="var(--fa-mono)"
            >
              {c.value.toFixed(unit === "s" ? 2 : unit === "m/s" ? 2 : 1)}
            </text>
            <text x={c.x} y={h - 8} textAnchor="middle" fill="#9ca3af" fontSize="9" fontFamily="var(--fa-mono)">
              {c.label}
            </text>
          </g>
        ))}
      </svg>
      {invertNote && <p className="ja-chart-caption">{invertNote}</p>}
    </div>
  );
}

export default function ProgressView({
  account,
  profile,
  workouts,
  measurements,
  mediaBlobs,
  weightUnit,
  lengthUnit,
  liftSessions = [],
  sprintSessions = [],
  stackPlans = [],
  onUpdateProfile,
  onToggleWeightUnit,
  onToggleLengthUnit,
  onOpenMeasure,
  onOpenLabSuite,
  onOpenPlanner,
  onRefreshData,
  onSignOut,
}: {
  account: PublicAthleteAccount;
  profile: AthleteProfileLocal;
  workouts: WorkoutSessionRecord[];
  measurements: JumpMeasurementRecord[];
  mediaBlobs: MediaBlobRecord[];
  weightUnit: WeightUnit;
  lengthUnit: LengthUnit;
  liftSessions?: LiftVbtSessionRecord[];
  sprintSessions?: SprintSessionRecord[];
  stackPlans?: StackPlanEntryRecord[];
  onUpdateProfile: (patch: Partial<Omit<AthleteProfileLocal, "id" | "accountId">>) => void;
  onToggleWeightUnit: () => void;
  onToggleLengthUnit: () => void;
  onOpenMeasure: () => void;
  onOpenLabSuite?: (suite: "jump" | "lift" | "sprint") => void;
  onOpenPlanner?: () => void;
  onRefreshData: () => Promise<void>;
  onSignOut: () => void;
}) {
  const [pillar, setPillar] = useState<ProgressPillar>("jump");
  const [selectedProtocol, setSelectedProtocol] = useState<JumpProtocol>("cmj");
  const [liftFilter, setLiftFilter] = useState<string>("all");
  const [sprintFilter, setSprintFilter] = useState<string>("all");
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [playingBlobUrl, setPlayingBlobUrl] = useState<{ id: string; url: string } | null>(null);

  const launchSuite = (suite: "jump" | "lift" | "sprint") => {
    if (onOpenLabSuite) {
      onOpenLabSuite(suite);
    } else {
      onOpenMeasure();
    }
  };

  // --- Pillar 1: Jump & RSI + EUR + Single-Leg Asymmetry ---
  const matchedMeasurements = filterMeasurementsByProtocol(measurements, selectedProtocol);
  const momentumBars = buildMomentumBars(matchedMeasurements, 8);
  const startingTest = matchedMeasurements[0] ?? null;
  const latestTest = matchedMeasurements[matchedMeasurements.length - 1] ?? null;
  const deltaCm =
    startingTest && latestTest ? Math.round((latestTest.heightCm - startingTest.heightCm) * 10) / 10 : 0;

  const sortedJumpsNewest = useMemo(
    () => [...measurements].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [measurements]
  );

  const latestCmj = useMemo(
    () => sortedJumpsNewest.find((j) => j.protocol === "cmj" && (!j.subProtocol || j.subProtocol === "cmj")) ?? null,
    [sortedJumpsNewest]
  );
  const latestSj = useMemo(
    () => sortedJumpsNewest.find((j) => j.subProtocol === "squat_jump") ?? null,
    [sortedJumpsNewest]
  );
  const eurResult = useMemo(
    () => (latestCmj && latestSj ? computeEur(latestCmj.heightCm, latestSj.heightCm) : null),
    [latestCmj, latestSj]
  );

  const latestLeft = useMemo(
    () => sortedJumpsNewest.find((j) => j.side === "left" || j.subProtocol === "single_leg_left") ?? null,
    [sortedJumpsNewest]
  );
  const latestRight = useMemo(
    () => sortedJumpsNewest.find((j) => j.side === "right" || j.subProtocol === "single_leg_right") ?? null,
    [sortedJumpsNewest]
  );
  const asymResult = useMemo(
    () => (latestLeft && latestRight ? computeSingleLegAsymmetry(latestLeft.heightCm, latestRight.heightCm) : null),
    [latestLeft, latestRight]
  );

  // --- Pillar 2: Lift VBT Analytics ---
  const liftExercises = useMemo(
    () => Array.from(new Set(liftSessions.map((s) => s.exercise))),
    [liftSessions]
  );
  const filteredLifts = useMemo(
    () =>
      (liftFilter === "all" ? liftSessions : liftSessions.filter((s) => s.exercise === liftFilter)).slice(),
    [liftSessions, liftFilter]
  );
  const liftsChrono = useMemo(
    () => [...filteredLifts].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    [filteredLifts]
  );
  const latestLift = filteredLifts[0] ?? null;
  const bestMeanVel = filteredLifts.length > 0 ? Math.max(...filteredLifts.map((l) => l.bestMeanVelMs)) : null;
  const bestPeakVel = filteredLifts.length > 0 ? Math.max(...filteredLifts.map((l) => l.peakVelMs)) : null;
  const avgVelLoss =
    filteredLifts.length > 0
      ? Math.round((filteredLifts.reduce((sum, l) => sum + l.velocityLossPct, 0) / filteredLifts.length) * 10) / 10
      : null;
  const e1RmEntries = liftsChrono.filter((l) => l.estimated1RmKg !== null && l.estimated1RmKg > 0);
  const bestE1RmKg = e1RmEntries.length > 0 ? Math.max(...e1RmEntries.map((l) => l.estimated1RmKg ?? 0)) : null;

  const liftTrendPoints = useMemo(() => {
    if (e1RmEntries.length > 0) {
      return e1RmEntries.slice(-8).map((l) => ({
        label: l.manilaDate.slice(5),
        value: weightUnit === "lb" ? Math.round((l.estimated1RmKg ?? 0) * 2.20462 * 10) / 10 : (l.estimated1RmKg ?? 0),
      }));
    }
    return liftsChrono.slice(-8).map((l) => ({
      label: l.manilaDate.slice(5),
      value: l.bestMeanVelMs,
    }));
  }, [e1RmEntries, liftsChrono, weightUnit]);

  // --- Pillar 3: Sprint & Speed Analytics ---
  const sprintDrills = useMemo(
    () => Array.from(new Set(sprintSessions.map((s) => s.drill))),
    [sprintSessions]
  );
  const filteredSprints = useMemo(
    () =>
      (sprintFilter === "all" ? sprintSessions : sprintSessions.filter((s) => s.drill === sprintFilter)).slice(),
    [sprintSessions, sprintFilter]
  );
  const sprintsChrono = useMemo(
    () => [...filteredSprints].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    [filteredSprints]
  );
  const bestSprintTime = filteredSprints.length > 0 ? Math.min(...filteredSprints.map((s) => s.totalSec)) : null;
  const peakSprintKmh = filteredSprints.length > 0 ? Math.max(...filteredSprints.map((s) => s.peakSpeedKmh)) : null;
  const peakSprintMs = filteredSprints.length > 0 ? Math.max(...filteredSprints.map((s) => s.peakSpeedMs)) : null;
  const maxSprintAccel = filteredSprints.length > 0 ? Math.max(...filteredSprints.map((s) => s.maxAccelMs2)) : null;
  const avgCadence =
    filteredSprints.length > 0
      ? Math.round((filteredSprints.reduce((a, s) => a + s.cadenceSps, 0) / filteredSprints.length) * 100) / 100
      : null;
  const avgStride =
    filteredSprints.length > 0
      ? Math.round((filteredSprints.reduce((a, s) => a + s.avgStrideLengthM, 0) / filteredSprints.length) * 100) / 100
      : null;
  const gctRows = filteredSprints.filter((s) => s.avgGctMs !== null && s.avgGctMs > 0);
  const avgGct =
    gctRows.length > 0
      ? Math.round(gctRows.reduce((a, s) => a + (s.avgGctMs ?? 0), 0) / gctRows.length)
      : null;
  const anyGctLowConf = gctRows.some((s) => s.gctLowConfidence);

  const sprintTrendPoints = useMemo(() => {
    const showTime = sprintFilter !== "all" || sprintDrills.length === 1;
    return sprintsChrono.slice(-8).map((s) => ({
      label: s.manilaDate.slice(5),
      value: showTime ? s.totalSec : s.peakSpeedKmh,
    }));
  }, [sprintsChrono, sprintFilter, sprintDrills.length]);

  // --- Pillar 4: Stack Compliance (Last 4 Weeks) ---
  const todayKey = useMemo(() => getManilaDateKey(), []);
  const currentWeekStart = useMemo(() => getMondayOfWeek(todayKey), [todayKey]);
  const fourWeekBuckets = useMemo(() => {
    return [-3, -2, -1, 0].map((wOffset, idx) => {
      const start = shiftManilaDate(currentWeekStart, wOffset * 7);
      const dates = new Set(getDatesRange(start, 7));
      const wkItems = stackPlans.filter((p) => dates.has(p.manilaDate));
      const done = wkItems.filter((p) => p.completed).length;
      const planned = wkItems.length;
      return {
        key: start,
        label: wOffset === 0 ? "This Wk" : `W-${3 - idx}`,
        range: start.slice(5),
        planned,
        done,
        pct: planned > 0 ? Math.round((done / planned) * 100) : 0,
      };
    });
  }, [currentWeekStart, stackPlans]);

  const maxBucketPlanned = Math.max(1, ...fourWeekBuckets.map((b) => b.planned));
  const last28Start = useMemo(() => shiftManilaDate(todayKey, -27), [todayKey]);
  const last28Items = useMemo(
    () => stackPlans.filter((p) => p.manilaDate >= last28Start && p.manilaDate <= todayKey),
    [stackPlans, last28Start, todayKey]
  );
  const gameDays28 = last28Items.filter((p) => p.category === "game_day").length;
  const recovery28 = last28Items.filter((p) => p.category === "recovery").length;
  const done28 = last28Items.filter((p) => p.completed).length;
  const compliance28 = last28Items.length > 0 ? Math.round((done28 / last28Items.length) * 100) : null;
  const stackStreakDays = useMemo(() => computeStackStreakDays(stackPlans, todayKey), [stackPlans, todayKey]);

  const totalContactsAllTime = workouts.reduce((a, w) => a + w.completedContacts, 0);

  const handleExport = async () => {
    setBackupError(null);
    setBackupNotice(null);
    try {
      const jsonStr = await exportBackupJson(profile.id);
      const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fazone-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupNotice("Exported offline JSON backup cleanly (includes lifts, sprints & stack plans).");
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "Could not export backup.");
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBackupError(null);
    setBackupNotice(null);
    try {
      const text = await file.text();
      const res = await importBackupJson(profile.id, text);
      await onRefreshData();
      setBackupNotice(
        `Restored ${res.workoutsImported} workouts, ${res.jumpsImported} jumps, ${res.checkinsImported} check-ins, ${res.liftVbtImported} lifts, ${res.sprintImported} sprints & ${res.stackPlansImported} stack plans.`
      );
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "Invalid FA Zone JSON backup file.");
    }
  };

  return (
    <div className="app-section progress-layout">
      {/* Unified 4-Pillar Analytics Tab Strip */}
      <nav className="prog-pillar-tabs" role="tablist" aria-label="Progress analytics pillars">
        {(
          [
            { id: "jump", label: "Jump & RSI", icon: "jump" },
            { id: "lift", label: "Lift VBT", icon: "dumbbell" },
            { id: "sprint", label: "Sprint & Speed", icon: "activity" },
            { id: "stack", label: "Stack Compliance", icon: "calendar" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={pillar === tab.id}
            className={`prog-pillar-tab ${pillar === tab.id ? "is-active" : ""}`}
            onClick={() => setPillar(tab.id)}
          >
            <Icon name={tab.icon} size={15} />
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {/* PILLAR 1: JUMP & RSI */}
      {pillar === "jump" && (
        <>
          <section className="dcard">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.85rem" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 800 }}>
                  {PROTOCOL_LABELS[selectedProtocol].label}
                </h2>
                <span className="muted" style={{ fontSize: "0.82rem" }}>Compare matching tests only</span>
              </div>

              <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => launchSuite("jump")}>
                <Icon name="plus" size={14} /> Log Jump Test
              </button>
            </div>

            <div className="tablist-row" role="tablist" aria-label="Jump protocol comparison">
              {VALID_JUMP_PROTOCOLS.map((prot) => (
                <button
                  key={prot}
                  type="button"
                  role="tab"
                  aria-selected={selectedProtocol === prot}
                  className="underline-tab"
                  onClick={() => setSelectedProtocol(prot)}
                >
                  {PROTOCOL_LABELS[prot].shortLabel}
                </button>
              ))}
            </div>

            <div className="recap-stats" style={{ marginBottom: "1.1rem" }}>
              <div>
                <span>Baseline</span>
                <strong>{startingTest ? formatHeightUnit(startingTest.heightCm, lengthUnit) : "-"}</strong>
              </div>
              <div>
                <span>Latest Result</span>
                <strong style={{ color: "var(--fa-green)" }}>
                  {latestTest ? formatHeightUnit(latestTest.heightCm, lengthUnit) : "-"}
                </strong>
              </div>
              <div>
                <span>Net Gain</span>
                <strong style={{ color: deltaCm > 0 ? "var(--fa-green)" : undefined }}>
                  {matchedMeasurements.length >= 2
                    ? `${deltaCm >= 0 ? "+" : ""}${lengthUnit === "in" ? `${cmToInches(deltaCm).toFixed(1)} in` : `${deltaCm} cm`}`
                    : "Log 2 tests"}
                </strong>
              </div>
            </div>

            <div className="momentum-chart" role="img" aria-label="Last 8 jump test momentum bars">
              {momentumBars.map((bar) => (
                <div key={bar.id} className="momentum-bar-col">
                  <span className="momentum-bar-val">
                    {bar.isMeasured ? (lengthUnit === "in" ? `${cmToInches(bar.valueCm)}` : `${bar.valueCm}`) : ""}
                  </span>
                  <div className="momentum-bar-track">
                    <div
                      className={`momentum-bar-fill ${bar.isRecentOrPr && bar.isMeasured ? "is-pr" : ""} ${!bar.isMeasured ? "is-empty" : ""}`}
                      style={{ height: `${bar.heightPct}%` }}
                    />
                  </div>
                  <span className="momentum-bar-lbl">{bar.label}</span>
                </div>
              ))}
            </div>
          </section>

          {/* EUR (CMJ / SJ) & Single-Leg L/R Asymmetry Cards */}
          <div className="mlab-insight-grid">
            <section className="dcard mlab-insight-card">
              <div className="mlab-insight-card__head">
                <strong>EUR (CMJ / SJ Ratio)</strong>
                <span
                  className={`mlab-flag ${
                    !eurResult
                      ? "is-neutral"
                      : eurResult.band === "well_trained_ssc"
                        ? "is-good"
                        : eurResult.band === "high_ssc" || eurResult.band === "minimal_ssc"
                          ? "is-warn"
                          : "is-neutral"
                  }`}
                >
                  {eurResult ? eurResult.label : "Needs CMJ + SJ"}
                </span>
              </div>
              {eurResult && eurResult.ratio !== null && latestCmj && latestSj ? (
                <>
                  <div className="mlab-insight-card__value">{eurResult.ratio.toFixed(2)}</div>
                  <p className="mlab-insight-card__meta">
                    CMJ: <strong>{formatHeightUnit(latestCmj.heightCm, lengthUnit)}</strong> · SJ:{" "}
                    <strong>{formatHeightUnit(latestSj.heightCm, lengthUnit)}</strong>
                    {eurResult.pctDiff !== null ? ` (${eurResult.pctDiff >= 0 ? "+" : ""}${eurResult.pctDiff}%)` : ""}
                  </p>
                  {eurResult.warning && <p className="mlab-warning-banner">{eurResult.warning}</p>}
                </>
              ) : (
                <p className="muted" style={{ fontSize: "0.84rem" }}>
                  Log both a Countermovement Jump (CMJ) and a Squat Jump (SJ) in Jump Lab to compute your Eccentric Utilization Ratio.
                </p>
              )}
            </section>

            <section className="dcard mlab-insight-card">
              <div className="mlab-insight-card__head">
                <strong>Single-Leg L/R Asymmetry</strong>
                <span
                  className={`mlab-flag ${
                    !asymResult
                      ? "is-neutral"
                      : asymResult.severity === "high"
                        ? "is-high"
                        : asymResult.severity === "monitor"
                          ? "is-warn"
                          : "is-good"
                  }`}
                >
                  {asymResult ? asymResult.label : "Needs L + R tests"}
                </span>
              </div>
              {asymResult && asymResult.asymmetryPct !== null && latestLeft && latestRight ? (
                <>
                  <div className="mlab-insight-card__value">{asymResult.asymmetryPct.toFixed(1)}%</div>
                  <p className="mlab-insight-card__meta">
                    L: <strong>{formatHeightUnit(latestLeft.heightCm, lengthUnit)}</strong> · R:{" "}
                    <strong>{formatHeightUnit(latestRight.heightCm, lengthUnit)}</strong> · Dominant:{" "}
                    <strong>{asymResult.dominantSide ? asymResult.dominantSide.toUpperCase() : "—"}</strong>
                  </p>
                  {asymResult.diffCm !== null && (
                    <span className="muted" style={{ fontSize: "0.76rem" }}>
                      Difference: {formatHeightUnit(asymResult.diffCm, lengthUnit)}
                      {asymResult.asymmetryPct >= 15
                        ? " · >=15% historical RTS flag"
                        : asymResult.asymmetryPct >= 10
                          ? " · >=10% monitor threshold"
                          : " · Balanced (<10%)"}
                    </span>
                  )}
                </>
              ) : (
                <p className="muted" style={{ fontSize: "0.84rem" }}>
                  Log Single-Leg Left and Single-Leg Right jumps in Jump Lab to track bilateral balance.
                </p>
              )}
            </section>
          </div>
        </>
      )}

      {/* PILLAR 2: LIFT VBT */}
      {pillar === "lift" && (
        <section className="dcard prog-pillar-card">
          <div className="prog-pillar-head">
            <div>
              <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 800 }}>Lift VBT Progression</h2>
              <span className="muted" style={{ fontSize: "0.82rem" }}>
                Barbell velocity, fatigue drop &amp; e1RM trend
              </span>
            </div>
            <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => launchSuite("lift")}>
              <Icon name="plus" size={14} /> Open Lift VBT
            </button>
          </div>

          {liftSessions.length === 0 ? (
            <div className="prog-empty">
              <p className="muted">No Lift VBT sessions logged yet. Record a lift or run the calibrated 5-rep demo in Lab.</p>
              <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => launchSuite("lift")}>
                Launch Lift VBT Lab →
              </button>
            </div>
          ) : (
            <>
              <div className="prog-filter-row">
                <button
                  type="button"
                  className={`mini-pill ${liftFilter === "all" ? "is-active" : ""}`}
                  onClick={() => setLiftFilter("all")}
                >
                  All ({liftSessions.length})
                </button>
                {liftExercises.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className={`mini-pill ${liftFilter === ex ? "is-active" : ""}`}
                    onClick={() => setLiftFilter(ex)}
                  >
                    {formatExerciseLabel(ex)}
                  </button>
                ))}
              </div>

              <div className="recap-stats">
                <div>
                  <span>Best Mean Vel</span>
                  <strong style={{ color: "var(--fa-green)" }}>
                    {bestMeanVel !== null ? `${bestMeanVel.toFixed(2)} m/s` : "—"}
                  </strong>
                </div>
                <div>
                  <span>Latest Mean Vel</span>
                  <strong>{latestLift ? `${latestLift.bestMeanVelMs.toFixed(2)} m/s` : "—"}</strong>
                </div>
                <div>
                  <span>Peak Vel</span>
                  <strong style={{ color: "#38bdf8" }}>
                    {bestPeakVel !== null ? `${bestPeakVel.toFixed(2)} m/s` : "—"}
                  </strong>
                </div>
                <div>
                  <span>Avg Vel Loss</span>
                  <strong style={{ color: (avgVelLoss ?? 0) >= 26 ? "#f97316" : undefined }}>
                    {avgVelLoss !== null ? `${avgVelLoss}%` : "—"}
                  </strong>
                </div>
                <div>
                  <span>Best e1RM</span>
                  <strong>{bestE1RmKg !== null ? formatWeightUnit(bestE1RmKg, weightUnit) : "N/A"}</strong>
                </div>
              </div>

              <TrendLineSvg
                points={liftTrendPoints}
                stroke={e1RmEntries.length > 0 ? "#22c55e" : "#f97316"}
                unit={e1RmEntries.length > 0 ? weightUnit : "m/s"}
                ariaLabel={e1RmEntries.length > 0 ? "Estimated 1RM trend chart" : "Mean velocity trend chart"}
                invertNote={
                  e1RmEntries.length > 0
                    ? `Estimated 1RM trend (${weightUnit.toUpperCase()}) across recent sessions`
                    : "Best mean concentric velocity (m/s) across recent ballistic/unprofiled sets"
                }
              />

              <div className="prog-history-list">
                {filteredLifts.slice(0, 10).map((s) => (
                  <div key={s.id} className="vbt-history-row">
                    <div>
                      <strong>{formatExerciseLabel(s.exercise)}</strong>
                      <span className="muted">
                        {s.manilaDate} · {formatWeightUnit(s.loadKg, weightUnit)} · {s.repCount} reps · {s.fatigueZone}
                      </span>
                    </div>
                    <div className="prog-history-metrics">
                      <span style={{ color: "var(--fa-green)" }}>{s.bestMeanVelMs.toFixed(2)} m/s</span>
                      <span className="muted">Loss {s.velocityLossPct.toFixed(1)}%</span>
                      {s.estimated1RmKg !== null && (
                        <span>e1RM {formatWeightUnit(s.estimated1RmKg, weightUnit)}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* PILLAR 3: SPRINT & SPEED */}
      {pillar === "sprint" && (
        <section className="dcard prog-pillar-card">
          <div className="prog-pillar-head">
            <div>
              <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 800 }}>Sprint &amp; Speed Progression</h2>
              <span className="muted" style={{ fontSize: "0.82rem" }}>
                Total time, peak speed, accel &amp; stride mechanics
              </span>
            </div>
            <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => launchSuite("sprint")}>
              <Icon name="plus" size={14} /> Open Sprint Lab
            </button>
          </div>

          {sprintSessions.length === 0 ? (
            <div className="prog-empty">
              <p className="muted">No Sprint or Agility sessions logged yet. Run a sideline gate test or demo in Lab.</p>
              <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => launchSuite("sprint")}>
                Launch Sprint Lab →
              </button>
            </div>
          ) : (
            <>
              <div className="prog-filter-row">
                <button
                  type="button"
                  className={`mini-pill ${sprintFilter === "all" ? "is-active" : ""}`}
                  onClick={() => setSprintFilter("all")}
                >
                  All ({sprintSessions.length})
                </button>
                {sprintDrills.map((dr) => (
                  <button
                    key={dr}
                    type="button"
                    className={`mini-pill ${sprintFilter === dr ? "is-active" : ""}`}
                    onClick={() => setSprintFilter(dr)}
                  >
                    {formatDrillLabel(dr)}
                  </button>
                ))}
              </div>

              <div className="recap-stats">
                <div>
                  <span>Best Total Time</span>
                  <strong style={{ color: "#38bdf8" }}>
                    {bestSprintTime !== null ? `${bestSprintTime.toFixed(2)} s` : "—"}
                  </strong>
                </div>
                <div>
                  <span>Peak Speed</span>
                  <strong style={{ color: "var(--fa-green)" }}>
                    {peakSprintKmh !== null ? `${peakSprintKmh.toFixed(1)} km/h` : "—"}
                  </strong>
                </div>
                <div>
                  <span>Peak m/s</span>
                  <strong>{peakSprintMs !== null ? `${peakSprintMs.toFixed(2)} m/s` : "—"}</strong>
                </div>
                <div>
                  <span>Max Accel</span>
                  <strong>{maxSprintAccel !== null ? `${maxSprintAccel.toFixed(2)} m/s²` : "—"}</strong>
                </div>
              </div>

              <div className="prog-mech-strip">
                <div>
                  <span>Avg Cadence</span>
                  <strong>{avgCadence !== null ? `${avgCadence.toFixed(2)} steps/s` : "—"}</strong>
                </div>
                <div>
                  <span>Avg Stride</span>
                  <strong>{avgStride !== null ? `${avgStride.toFixed(2)} m` : "—"}</strong>
                </div>
                <div>
                  <span>Avg GCT</span>
                  <strong>{avgGct !== null ? `${avgGct} ms` : "—"}</strong>
                  {anyGctLowConf && <span className="spr-gct-warn">&lt;120 fps est.</span>}
                </div>
              </div>

              <TrendLineSvg
                points={sprintTrendPoints}
                stroke="#38bdf8"
                unit={sprintFilter !== "all" || sprintDrills.length === 1 ? "s" : "km/h"}
                ariaLabel="Sprint progression chart"
                invertNote={
                  sprintFilter !== "all" || sprintDrills.length === 1
                    ? "Total time (seconds — lower is faster)"
                    : "Peak speed (km/h) across mixed drills"
                }
              />

              <div className="prog-history-list">
                {filteredSprints.slice(0, 10).map((s) => (
                  <div key={s.id} className="spr-history-row">
                    <div>
                      <strong>{formatDrillLabel(s.drill)}</strong>
                      <span className="muted">
                        {s.manilaDate} · {s.distanceM.toFixed(0)}m · {s.detectorModel}
                      </span>
                    </div>
                    <div className="prog-history-metrics">
                      <span style={{ color: "#38bdf8" }}>{s.totalSec.toFixed(2)} s</span>
                      <span style={{ color: "var(--fa-green)" }}>{s.peakSpeedKmh.toFixed(1)} km/h</span>
                      <span className="muted">{s.maxAccelMs2.toFixed(2)} m/s²</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* PILLAR 4: STACK COMPLIANCE */}
      {pillar === "stack" && (
        <>
          <section className="dcard prog-pillar-card">
            <div className="prog-pillar-head">
              <div>
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 800 }}>Last 4 Weeks Compliance</h2>
                <span className="muted" style={{ fontSize: "0.82rem" }}>
                  Scheduled vs completed Training Stack sessions
                </span>
              </div>
              {onOpenPlanner && (
                <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={onOpenPlanner}>
                  <Icon name="calendar" size={14} /> Open Stack Plan
                </button>
              )}
            </div>

            <div className="recap-stats">
              <div>
                <span>28-Day Compliance</span>
                <strong style={{ color: "var(--fa-green)" }}>
                  {compliance28 !== null ? `${compliance28}%` : "—"}
                </strong>
              </div>
              <div>
                <span>Current Streak</span>
                <strong>{stackStreakDays} days</strong>
              </div>
              <div>
                <span>Game Days (28d)</span>
                <strong style={{ color: "#f59e0b" }}>{gameDays28}</strong>
              </div>
              <div>
                <span>Recovery Days (28d)</span>
                <strong style={{ color: "#a78bfa" }}>{recovery28}</strong>
              </div>
            </div>

            <div className="stk-compliance-chart" role="img" aria-label="4-week planned versus completed bar chart">
              {fourWeekBuckets.map((b) => {
                const plannedPct = Math.round((b.planned / maxBucketPlanned) * 100);
                const donePct = b.planned > 0 ? Math.round((b.done / maxBucketPlanned) * 100) : 0;
                return (
                  <div key={b.key} className="stk-comp-col">
                    <span className="stk-comp-val">
                      {b.done}/{b.planned}
                    </span>
                    <div className="stk-comp-track">
                      <div className="stk-comp-bar is-planned" style={{ height: `${b.planned > 0 ? Math.max(8, plannedPct) : 0}%` }} />
                      <div className="stk-comp-bar is-done" style={{ height: `${b.done > 0 ? Math.max(8, donePct) : 0}%` }} />
                    </div>
                    <span className="stk-comp-lbl">{b.label}</span>
                    <small className="muted" style={{ fontSize: "0.68rem" }}>{b.range}</small>
                  </div>
                );
              })}
            </div>

            <div className="stk-comp-legend">
              <span><i className="is-planned" /> Planned</span>
              <span><i className="is-done" /> Completed</span>
              <span>
                Game vs Recovery Balance:{" "}
                <strong>
                  {gameDays28 === 0
                    ? `${recovery28} recovery / 0 games`
                    : `${(recovery28 / gameDays28).toFixed(1)} recovery per game`}
                </strong>
              </span>
            </div>
          </section>

          {/* Existing 4-Week 3-Tier Workout Consistency Matrix */}
          <section className="dcard">
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem" }}>
              <div>
                <strong style={{ fontSize: "1rem" }}>Training Consistency ({profile.tier.toUpperCase()} Track)</strong>
                <p className="muted" style={{ margin: "0.15rem 0 0", fontSize: "0.8rem" }}>
                  {workouts.length} workouts logged · {totalContactsAllTime} total plyometric contacts
                </p>
              </div>
              <span className="meta-pill">Week {profile.currentWeek}/4 · Day {profile.currentDay}/5</span>
            </div>

            <div className="heatmap-grid">
              {([1, 2, 3, 4] as const).map((wk) => (
                <div key={wk} className="heatmap-row">
                  <span className="heatmap-wk">W{wk}</span>
                  <div className="heatmap-cells">
                    {([1, 2, 3, 4, 5] as const).map((dy) => {
                      const key = `${profile.tier}-w${wk}-d${dy}`;
                      const done = profile.completedDayKeys.includes(key);
                      return (
                        <div key={key} className={`heatmap-cell ${done ? "is-done" : ""}`}>
                          D{dy}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Permanent Clip Vault + Profile & Backup Grid */}
      <div className="recovery-two-col">
        <section className="dcard" style={{ display: "grid", gap: "0.75rem" }}>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>Offline Recorded Jump Clip Vault</h3>
          {playingBlobUrl && (
            <div className="motion-player__video-wrap">
              <video src={playingBlobUrl.url} controls playsInline className="motion-player__video" />
              <button
                type="button"
                className="fa-btn fa-btn--ghost fa-btn--small"
                onClick={() => {
                  URL.revokeObjectURL(playingBlobUrl.url);
                  setPlayingBlobUrl(null);
                }}
              >
                Close player
              </button>
            </div>
          )}

          {mediaBlobs.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: "0.84rem" }}>
              Record live jump videos in the Lab tab or attach form clips inside Workouts to watch them offline anytime.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "0.5rem" }}>
              {mediaBlobs.map((m) => (
                <div key={m.id} className="vault-item">
                  <div>
                    <strong style={{ fontSize: "0.86rem" }}>{m.label}</strong>
                    <span className="muted" style={{ display: "block", fontSize: "0.74rem" }}>
                      {(m.blob.size / (1024 * 1024)).toFixed(2)} MB · {m.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: "0.35rem" }}>
                    <button
                      type="button"
                      className="mini-pill is-active"
                      onClick={() => {
                        if (playingBlobUrl) URL.revokeObjectURL(playingBlobUrl.url);
                        setPlayingBlobUrl({ id: m.id, url: URL.createObjectURL(m.blob) });
                      }}
                    >
                      Play
                    </button>
                    <button
                      type="button"
                      className="mini-pill"
                      onClick={async () => {
                        await deleteMediaBlobById(m.id);
                        await onRefreshData();
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="dcard" style={{ display: "grid", gap: "0.85rem" }}>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>Athlete Profile, Units &amp; Backup</h3>

          <div className="field-row">
            <div className="field">
              <label htmlFor="prof-weight">Bodyweight ({weightUnit.toUpperCase()})</label>
              <input
                id="prof-weight"
                type="number"
                value={weightUnit === "lb" ? Math.round(profile.weightKg * 2.20462) : profile.weightKg}
                onChange={(e) => {
                  const val = Math.max(15, Number(e.target.value) || 65);
                  onUpdateProfile({
                    weightKg: weightUnit === "lb" ? Math.round((val / 2.20462) * 10) / 10 : val,
                  });
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="prof-reach">Standing Reach (cm)</label>
              <input
                id="prof-reach"
                type="number"
                value={profile.standingReachCm}
                onChange={(e) => onUpdateProfile({ standingReachCm: Math.max(110, Number(e.target.value) || 225) })}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="prof-gear">Default Equipment Setup</label>
            <select
              id="prof-gear"
              value={profile.equipmentTrack}
              onChange={(e) => onUpdateProfile({ equipmentTrack: e.target.value as EquipmentTrack })}
            >
              {Object.entries(EQUIPMENT_TRACK_LABELS).map(([k, meta]) => (
                <option key={k} value={k}>{meta.label}</option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <button type="button" className="mini-pill" onClick={onToggleWeightUnit}>
              Weight: {formatWeightUnit(profile.weightKg, weightUnit)}
            </button>
            <button type="button" className="mini-pill" onClick={onToggleLengthUnit}>
              Height Unit: {lengthUnit.toUpperCase()}
            </button>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={handleExport}>
              <Icon name="download" size={14} /> Export JSON Backup
            </button>
            <label className="fa-btn fa-btn--ghost fa-btn--small" style={{ cursor: "pointer" }}>
              Restore JSON
              <input type="file" accept="application/json,.json" onChange={handleImport} style={{ display: "none" }} />
            </label>
          </div>

          {backupNotice && <p role="status" style={{ margin: 0, color: "var(--fa-green)", fontSize: "0.82rem" }}>{backupNotice}</p>}
          {backupError && <p role="alert" className="field-error" style={{ margin: 0 }}>{backupError}</p>}

          <div style={{ borderTop: "1px solid var(--fa-border)", paddingTop: "0.75rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
            <span className="muted" style={{ fontSize: "0.78rem" }}>
              Signed in: {account.email} (Paid Pass Active)
            </span>
            <button type="button" className="fa-btn fa-btn--danger-ghost fa-btn--small" onClick={onSignOut}>
              Sign Out
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
