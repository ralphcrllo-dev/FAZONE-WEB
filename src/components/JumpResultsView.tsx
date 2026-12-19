import { useEffect, useState } from "react";
import {
  cmToInches,
  groupRsiByBoxHeight,
  groupVerticalDailyAverages,
} from "../data/jumpPhysics";
import {
  computeEur,
  computeSingleLegAsymmetry,
  FAST_SSC_MAX_GCT_MS,
} from "../data/metricPhysics";
import { PROTOCOL_LABELS } from "../data/programSystem";
import {
  getManilaDateKey,
  type JumpMeasurementRecord,
  type JumpSubProtocol,
  type LengthUnit,
} from "../db/fazoneDb";
import { Icon } from "./Icons";

interface ChartPoint {
  dateIso: string;
  label: string;
  value: number;
  count: number;
  unitSuffix: string;
}

function recordTagLabel(rec: JumpMeasurementRecord): string {
  if (rec.subProtocol === "squat_jump") return "SJ";
  if (rec.subProtocol === "single_leg_left" || rec.side === "left") return "SL-L";
  if (rec.subProtocol === "single_leg_right" || rec.side === "right") return "SL-R";
  if (rec.subProtocol === "repeat_rsi_10_5") return "10/5 RSI";
  return PROTOCOL_LABELS[rec.protocol].shortLabel;
}

function AreaLineChart({
  points,
  accentColor,
  fillId,
  decimals = 1,
  emptyLabel,
}: {
  points: ChartPoint[];
  accentColor: string;
  fillId: string;
  decimals?: number;
  emptyLabel: string;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number>(Math.max(0, points.length - 1));

  useEffect(() => {
    setSelectedIdx(Math.max(0, points.length - 1));
  }, [points.length]);

  if (points.length === 0) {
    return (
      <div className="ja-chart-empty">
        <span className="muted">{emptyLabel}</span>
      </div>
    );
  }

  const width = 580;
  const height = 188;
  const padL = 44;
  const padR = 18;
  const padT = 16;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const rawMin = Math.min(...points.map((p) => p.value));
  const rawMax = Math.max(...points.map((p) => p.value));
  const span = Math.max(decimals >= 2 ? 0.4 : 4, rawMax - rawMin);
  const yMin = Math.max(0, rawMin - span * 0.25);
  const yMax = rawMax + span * 0.22;
  const yMid = (yMin + yMax) / 2;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padL + innerW / 2
        : padL + (idx / (points.length - 1)) * innerW;
    const normY = (p.value - yMin) / Math.max(0.001, yMax - yMin);
    const y = padT + (1 - normY) * innerH;
    return { x, y, point: p, idx };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const baselineY = padT + innerH;
  const firstCoord = coords[0]!;
  const lastCoord = coords[coords.length - 1]!;
  const areaPath =
    coords.length === 1
      ? `M${(firstCoord.x - 24).toFixed(1)},${baselineY} L${firstCoord.x.toFixed(1)},${firstCoord.y.toFixed(1)} L${(firstCoord.x + 24).toFixed(1)},${baselineY} Z`
      : `${linePath} L${lastCoord.x.toFixed(1)},${baselineY} L${firstCoord.x.toFixed(1)},${baselineY} Z`;

  const activeCoord = coords[Math.min(selectedIdx, coords.length - 1)] ?? lastCoord;
  const xLabels =
    coords.length <= 3
      ? coords
      : [coords[0]!, coords[Math.floor((coords.length - 1) / 2)]!, coords[coords.length - 1]!];

  return (
    <div className="ja-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="ja-chart-svg"
        role="img"
        aria-label="Jump performance trend chart"
      >
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.34" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[yMax, yMid, yMin].map((val, i) => {
          const yPos = padT + (i / 2) * innerH;
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={yPos}
                x2={width - padR}
                y2={yPos}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={yPos + 4}
                textAnchor="end"
                fill="rgba(220,224,218,0.52)"
                fontSize="11"
                fontFamily="var(--fa-mono)"
              >
                {val.toFixed(decimals)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#${fillId})`} />
        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke={accentColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c) => {
          const isSelected = c.idx === activeCoord.idx;
          return (
            <g
              key={c.point.dateIso}
              style={{ cursor: "pointer" }}
              onClick={() => setSelectedIdx(c.idx)}
              onMouseEnter={() => setSelectedIdx(c.idx)}
            >
              <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
              {isSelected && (
                <line
                  x1={c.x}
                  y1={padT}
                  x2={c.x}
                  y2={baselineY}
                  stroke={accentColor}
                  strokeOpacity="0.3"
                  strokeDasharray="3 3"
                />
              )}
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? "5" : "3.5"}
                fill={isSelected ? "#ffffff" : accentColor}
                stroke={accentColor}
                strokeWidth="2"
              />
            </g>
          );
        })}

        {xLabels.map((c) => (
          <text
            key={`x-${c.idx}`}
            x={c.x}
            y={height - 6}
            textAnchor="middle"
            fill="rgba(220,224,218,0.55)"
            fontSize="11"
          >
            {c.point.label}
          </text>
        ))}
      </svg>

      <div className="ja-chart-caption">
        <span>
          {activeCoord.point.label} daily avg:{" "}
          <strong style={{ color: accentColor, fontFamily: "var(--fa-mono)" }}>
            {activeCoord.point.value.toFixed(decimals)}
            {activeCoord.point.unitSuffix}
          </strong>{" "}
          · {activeCoord.point.count} {activeCoord.point.count === 1 ? "attempt" : "attempts"}
        </span>
      </div>
    </div>
  );
}

export default function JumpResultsView({
  measurements,
  lengthUnit,
  onStartTest,
}: {
  measurements: JumpMeasurementRecord[];
  lengthUnit: LengthUnit;
  onStartTest: (kind: "vertical" | "rsi", boxHeightCm?: number, subProtocol?: JumpSubProtocol) => void;
}) {
  const [subTab, setSubTab] = useState<"vertical" | "rsi">("vertical");
  const [expandedBoxes, setExpandedBoxes] = useState<Record<number, boolean>>({});

  const todayIso = getManilaDateKey();
  const verticalRecords = measurements
    .filter((m) => m.protocol !== "drop_rsi")
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  const bilateralVerticalRecords = verticalRecords.filter(
    (m) =>
      m.side !== "left" &&
      m.side !== "right" &&
      m.subProtocol !== "single_leg_left" &&
      m.subProtocol !== "single_leg_right"
  );

  const dropRsiRecords = measurements
    .filter(
      (m) =>
        m.protocol === "drop_rsi" &&
        m.subProtocol !== "repeat_rsi_10_5" &&
        typeof m.rsi === "number" &&
        m.rsi > 0
    )
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  const repeatRsiRecords = measurements
    .filter(
      (m) =>
        m.subProtocol === "repeat_rsi_10_5" &&
        typeof m.rsi === "number" &&
        m.rsi > 0
    )
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  const formatVertVal = (cm: number): string =>
    lengthUnit === "in" ? `${cmToInches(cm).toFixed(1)} in` : `${cm.toFixed(1)} cm`;

  const formatBoxLabel = (cm: number): string =>
    lengthUnit === "in" ? `${Math.round(cm / 2.54)} in box` : `${cm} cm box`;

  // Vertical summary metrics (bilateral so single-leg hops don't skew vertical trend)
  const verticalBestCm =
    bilateralVerticalRecords.length > 0
      ? Math.max(...bilateralVerticalRecords.map((r) => r.heightCm))
      : null;
  const verticalLatest = bilateralVerticalRecords[bilateralVerticalRecords.length - 1] ?? null;
  const verticalToday = bilateralVerticalRecords.filter((r) => r.manilaDate === todayIso);
  const verticalTodayAvgCm =
    verticalToday.length > 0
      ? verticalToday.reduce((sum, r) => sum + r.heightCm, 0) / verticalToday.length
      : null;

  const verticalDaily = groupVerticalDailyAverages(bilateralVerticalRecords).map((d) => ({
    dateIso: d.dateIso,
    label: d.label,
    value: lengthUnit === "in" ? d.avgIn : d.avgCm,
    count: d.count,
    unitSuffix: lengthUnit === "in" ? " in" : " cm",
  }));

  // EUR (CMJ / SJ Ratio)
  const cmjRecords = bilateralVerticalRecords.filter(
    (m) => m.protocol === "cmj" && (!m.subProtocol || m.subProtocol === "cmj")
  );
  const sjRecords = bilateralVerticalRecords.filter((m) => m.subProtocol === "squat_jump");
  const bestCmjCm = cmjRecords.length > 0 ? Math.max(...cmjRecords.map((r) => r.heightCm)) : null;
  const bestSjCm = sjRecords.length > 0 ? Math.max(...sjRecords.map((r) => r.heightCm)) : null;
  const eurResult =
    bestCmjCm !== null && bestSjCm !== null ? computeEur(bestCmjCm, bestSjCm) : null;

  // Single-Leg L/R Asymmetry %
  const leftRecords = verticalRecords.filter(
    (m) => m.side === "left" || m.subProtocol === "single_leg_left"
  );
  const rightRecords = verticalRecords.filter(
    (m) => m.side === "right" || m.subProtocol === "single_leg_right"
  );
  const bestLeftCm = leftRecords.length > 0 ? Math.max(...leftRecords.map((r) => r.heightCm)) : null;
  const bestRightCm =
    rightRecords.length > 0 ? Math.max(...rightRecords.map((r) => r.heightCm)) : null;
  const asymResult =
    bestLeftCm !== null && bestRightCm !== null
      ? computeSingleLegAsymmetry(bestLeftCm, bestRightCm)
      : null;

  // RSI summary metrics & like-for-like box groups (FT/GCT explicit)
  const rsiBest =
    dropRsiRecords.length > 0 ? Math.max(...dropRsiRecords.map((r) => r.rsi ?? 0)) : null;
  const rsiLatest = dropRsiRecords[dropRsiRecords.length - 1] ?? null;
  const rsiToday = dropRsiRecords.filter((r) => r.manilaDate === todayIso);
  const rsiTodayAvg =
    rsiToday.length > 0
      ? rsiToday.reduce((sum, r) => sum + (r.rsi ?? 0), 0) / rsiToday.length
      : null;
  const rsiBoxGroups = groupRsiByBoxHeight(dropRsiRecords);

  const repeatBest =
    repeatRsiRecords.length > 0 ? Math.max(...repeatRsiRecords.map((r) => r.rsi ?? 0)) : null;
  const repeatLatest = repeatRsiRecords[repeatRsiRecords.length - 1] ?? null;

  return (
    <div className="ja-results">
      <div className="ja-segmented" role="tablist" aria-label="Results category">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "vertical"}
          className={`ja-segmented__btn ${subTab === "vertical" ? "is-active" : ""}`}
          onClick={() => setSubTab("vertical")}
        >
          Vertical
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "rsi"}
          className={`ja-segmented__btn ${subTab === "rsi" ? "is-active" : ""}`}
          onClick={() => setSubTab("rsi")}
        >
          RSI (FT/GCT)
        </button>
      </div>

      {subTab === "vertical" ? (
        <>
          <div className="ja-stat-trio">
            <div className="ja-stat-card">
              <span>BEST</span>
              <strong style={{ color: "#f97316" }}>
                {verticalBestCm !== null ? formatVertVal(verticalBestCm) : "—"}
              </strong>
              <small>
                {bilateralVerticalRecords.length > 0
                  ? `${bilateralVerticalRecords.length} bilateral`
                  : "no attempts"}
              </small>
            </div>
            <div className="ja-stat-card">
              <span>LATEST</span>
              <strong>{verticalLatest ? formatVertVal(verticalLatest.heightCm) : "—"}</strong>
              <small>{verticalLatest ? recordTagLabel(verticalLatest) : "no attempts"}</small>
            </div>
            <div className="ja-stat-card">
              <span>TODAY</span>
              <strong>{verticalTodayAvgCm !== null ? formatVertVal(verticalTodayAvgCm) : "—"}</strong>
              <small>{verticalToday.length > 0 ? `${verticalToday.length} attempts` : "no attempts"}</small>
            </div>
          </div>

          {/* EUR (CMJ / SJ) + Single-Leg L/R Asymmetry Cards */}
          <div className="mlab-insight-grid">
            <div className="dcard mlab-insight-card">
              <div className="mlab-insight-card__head">
                <strong>EUR (CMJ / SJ)</strong>
                <span
                  className={`mlab-flag ${
                    !eurResult
                      ? "is-neutral"
                      : eurResult.band === "well_trained_ssc"
                        ? "is-good"
                        : "is-warn"
                  }`}
                >
                  {eurResult ? eurResult.label : "Needs CMJ + SJ"}
                </span>
              </div>

              {eurResult && eurResult.ratio !== null && bestCmjCm !== null && bestSjCm !== null ? (
                <>
                  <div className="mlab-insight-card__value">
                    <strong>{eurResult.ratio.toFixed(2)}</strong>
                    <span>
                      {eurResult.pctDiff !== null && eurResult.pctDiff >= 0 ? "+" : ""}
                      {eurResult.pctDiff?.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mlab-insight-card__meta">
                    <span>Best CMJ: <strong>{formatVertVal(bestCmjCm)}</strong></span>
                    <span>Best SJ: <strong>{formatVertVal(bestSjCm)}</strong></span>
                  </div>
                  {eurResult.warning && (
                    <small className="muted" style={{ fontSize: "0.74rem", lineHeight: 1.4 }}>
                      {eurResult.warning}
                    </small>
                  )}
                </>
              ) : (
                <div style={{ display: "grid", gap: "0.5rem" }}>
                  <p className="muted" style={{ fontSize: "0.8rem", margin: 0 }}>
                    Log both a CMJ ({bestCmjCm !== null ? formatVertVal(bestCmjCm) : "missing"}) and a Squat Jump ({bestSjCm !== null ? formatVertVal(bestSjCm) : "missing"}) to compute your Eccentric Utilization Ratio.
                  </p>
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                    {bestCmjCm === null && (
                      <button
                        type="button"
                        className="mini-pill"
                        onClick={() => onStartTest("vertical", undefined, "cmj")}
                      >
                        Test CMJ
                      </button>
                    )}
                    {bestSjCm === null && (
                      <button
                        type="button"
                        className="mini-pill"
                        onClick={() => onStartTest("vertical", undefined, "squat_jump")}
                      >
                        Test SJ
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="dcard mlab-insight-card">
              <div className="mlab-insight-card__head">
                <strong>SINGLE-LEG ASYMMETRY</strong>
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
                  {asymResult ? asymResult.label : "Needs L + R"}
                </span>
              </div>

              {asymResult && asymResult.asymmetryPct !== null && bestLeftCm !== null && bestRightCm !== null ? (
                <>
                  <div className="mlab-insight-card__value">
                    <strong>{asymResult.asymmetryPct.toFixed(1)}%</strong>
                    <span>
                      {asymResult.dominantSide === "left"
                        ? "Left Dom"
                        : asymResult.dominantSide === "right"
                          ? "Right Dom"
                          : "Even"}
                    </span>
                  </div>
                  <div className="mlab-insight-card__meta">
                    <span>Left: <strong>{formatVertVal(bestLeftCm)}</strong></span>
                    <span>Right: <strong>{formatVertVal(bestRightCm)}</strong></span>
                    {asymResult.diffCm !== null && (
                      <span>Δ {formatVertVal(asymResult.diffCm)}</span>
                    )}
                  </div>
                  <small className="muted" style={{ fontSize: "0.74rem", lineHeight: 1.4 }}>
                    Flags: &gt;=10% monitor · &gt;=15% return-to-sport review.
                  </small>
                </>
              ) : (
                <div style={{ display: "grid", gap: "0.5rem" }}>
                  <p className="muted" style={{ fontSize: "0.8rem", margin: 0 }}>
                    Log Left ({bestLeftCm !== null ? formatVertVal(bestLeftCm) : "missing"}) and Right ({bestRightCm !== null ? formatVertVal(bestRightCm) : "missing"}) single-leg jumps to track limb symmetry.
                  </p>
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                    {bestLeftCm === null && (
                      <button
                        type="button"
                        className="mini-pill"
                        onClick={() => onStartTest("vertical", undefined, "single_leg_left")}
                      >
                        Test Left
                      </button>
                    )}
                    {bestRightCm === null && (
                      <button
                        type="button"
                        className="mini-pill"
                        onClick={() => onStartTest("vertical", undefined, "single_leg_right")}
                      >
                        Test Right
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="dcard ja-chart-card">
            <div className="ja-chart-head">
              <strong>BILATERAL DAILY AVERAGE</strong>
              <span className="muted" style={{ fontSize: "0.78rem" }}>
                {lengthUnit === "in" ? "inches" : "centimetres"}
              </span>
            </div>
            <AreaLineChart
              points={verticalDaily}
              accentColor="#f97316"
              fillId="jaVertAreaGrad"
              decimals={1}
              emptyLabel="No saved bilateral vertical attempts yet. Run a Vertical Test to chart your daily progress."
            />
          </div>

          {verticalRecords.length === 0 ? (
            <div className="dcard" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <span className="muted" style={{ fontSize: "0.86rem" }}>
                Run CMJ, Squat Jump, or Single-Leg tests to track vertical height, EUR, and asymmetry over time.
              </span>
              <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => onStartTest("vertical")}>
                Test Vertical Now →
              </button>
            </div>
          ) : (
            <div className="dcard" style={{ display: "grid", gap: "0.55rem" }}>
              <strong style={{ fontSize: "0.88rem" }}>Saved Vertical Attempts</strong>
              <div className="ja-attempt-list">
                {[...verticalRecords]
                  .reverse()
                  .slice(0, 14)
                  .map((rec) => (
                    <div key={rec.id} className="ja-attempt-row">
                      <div>
                        <strong>{formatVertVal(rec.heightCm)}</strong>
                        <span>
                          {recordTagLabel(rec)} · {Math.round(rec.flightTimeSec * 1000)} ms flight · {rec.fps} fps
                          {rec.detectorModel ? ` · ${rec.detectorModel}` : ""}
                        </span>
                      </div>
                      <small className="muted">{rec.manilaDate}</small>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="ja-stat-trio">
            <div className="ja-stat-card">
              <span>BEST (FT/GCT)</span>
              <strong style={{ color: "var(--fa-green)" }}>
                {rsiBest !== null ? rsiBest.toFixed(2) : "—"}
              </strong>
              <small>{dropRsiRecords.length > 0 ? `${dropRsiRecords.length} depth jumps` : "no attempts"}</small>
            </div>
            <div className="ja-stat-card">
              <span>LATEST</span>
              <strong>{rsiLatest?.rsi ? rsiLatest.rsi.toFixed(2) : "—"}</strong>
              <small>{rsiLatest?.boxHeightCm ? formatBoxLabel(rsiLatest.boxHeightCm) : "no attempts"}</small>
            </div>
            <div className="ja-stat-card">
              <span>TODAY</span>
              <strong>{rsiTodayAvg !== null ? rsiTodayAvg.toFixed(2) : "—"}</strong>
              <small>{rsiToday.length > 0 ? `${rsiToday.length} attempts` : "no attempts"}</small>
            </div>
          </div>

          <div className="mlab-warning-banner">
            <span>
              Formula: <strong>FT/GCT</strong> (Flight Time ÷ Ground Contact Time, dimensionless). Adult Drop Jump normative bands (&lt;1.50 / 1.50–2.00 / 2.00–2.50 / &gt;2.50 m/s) belong to <strong>JH/GCT</strong> and are intentionally not mixed here. Every box height charts separately.
            </span>
          </div>

          {rsiBoxGroups.length === 0 ? (
            <div className="dcard" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <span className="muted" style={{ fontSize: "0.86rem" }}>
                No saved depth jump (RSI) attempts yet. Pick your box height and run Depth Jump RSI.
              </span>
              <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => onStartTest("rsi", 30, "drop_rsi")}>
                Test RSI Now →
              </button>
            </div>
          ) : (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              {rsiBoxGroups.map((group, gIdx) => {
                const isOpen = expandedBoxes[group.boxHeightCm] ?? gIdx === 0;
                const rsiPoints = group.dailySeries.map((d) => ({
                  dateIso: d.dateIso,
                  label: d.label,
                  value: d.avgRsi,
                  count: d.count,
                  unitSuffix: " FT/GCT",
                }));
                return (
                  <div key={group.boxHeightCm} className="dcard ja-box-card">
                    <button
                      type="button"
                      className="ja-box-card__head"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpandedBoxes((prev) => ({
                          ...prev,
                          [group.boxHeightCm]: !isOpen,
                        }))
                      }
                    >
                      <div style={{ display: "grid", gap: "0.25rem", textAlign: "left" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                          <span className="ja-box-dot" />
                          <strong style={{ fontSize: "0.98rem" }}>{formatBoxLabel(group.boxHeightCm)}</strong>
                          <span className="mlab-formula-pill is-neutral">FT/GCT</span>
                        </div>
                        <span className="muted" style={{ fontSize: "0.78rem" }}>
                          {group.totalAttempts} {group.totalAttempts === 1 ? "attempt" : "attempts"}
                        </span>
                        <div className="ja-box-badges">
                          <span>
                            BEST <strong>{group.bestRsi.toFixed(2)}</strong>
                          </span>
                          <span>
                            LATEST <strong>{group.latestRsi.toFixed(2)}</strong>
                          </span>
                        </div>
                      </div>
                      <Icon
                        name="chevron"
                        size={18}
                        className={isOpen ? "ja-chevron is-open" : "ja-chevron"}
                      />
                    </button>

                    {isOpen && (
                      <div style={{ display: "grid", gap: "0.75rem", paddingTop: "0.65rem" }}>
                        <AreaLineChart
                          points={rsiPoints}
                          accentColor="#22c55e"
                          fillId={`jaRsiArea_${group.boxHeightCm}`}
                          decimals={2}
                          emptyLabel="No RSI data for this box height yet."
                        />

                        <div className="ja-attempt-list">
                          {group.attempts.slice(0, 8).map((rec) => {
                            const gctMs = rec.gctSec ? Math.round(rec.gctSec * 1000) : null;
                            const isFast = rec.fastSscValid ?? (gctMs !== null ? gctMs <= FAST_SSC_MAX_GCT_MS : undefined);
                            return (
                              <div key={rec.id} className="ja-attempt-row">
                                <div>
                                  <strong style={{ color: "var(--fa-green)" }}>
                                    RSI {rec.rsi?.toFixed(2) ?? "—"} <small style={{ opacity: 0.72, fontSize: "0.72rem" }}>FT/GCT</small>
                                  </strong>
                                  <span>
                                    GCT {gctMs !== null ? `${gctMs} ms` : "—"}
                                    {isFast === true ? " (Fast SSC)" : isFast === false ? " (>250 ms)" : ""} · Flight{" "}
                                    {Math.round(rec.flightTimeSec * 1000)} ms · {formatVertVal(rec.heightCm)}
                                  </span>
                                </div>
                                <small className="muted">{rec.manilaDate}</small>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Repeat 10/5 RSI Section */}
          {repeatRsiRecords.length > 0 && (
            <div className="dcard" style={{ display: "grid", gap: "0.65rem" }}>
              <div className="ja-chart-head">
                <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                  <strong>REPEAT 10/5 RSI</strong>
                  <span className="mlab-formula-pill is-neutral">FT/GCT · Top 5 Avg</span>
                </div>
                <span className="muted" style={{ fontSize: "0.75rem" }}>
                  Best {repeatBest?.toFixed(2) ?? "—"} · Latest {repeatLatest?.rsi?.toFixed(2) ?? "—"}
                </span>
              </div>
              <div className="ja-attempt-list">
                {[...repeatRsiRecords]
                  .reverse()
                  .slice(0, 8)
                  .map((rec) => {
                    const gctMs = rec.gctSec ? Math.round(rec.gctSec * 1000) : null;
                    const isFast = rec.fastSscValid ?? (gctMs !== null ? gctMs <= FAST_SSC_MAX_GCT_MS : undefined);
                    return (
                      <div key={rec.id} className="ja-attempt-row">
                        <div>
                          <strong style={{ color: "#38bdf8" }}>
                            RSI {rec.rsi?.toFixed(2) ?? "—"} (FT/GCT)
                          </strong>
                          <span>
                            GCT {gctMs !== null ? `${gctMs} ms` : "—"}
                            {isFast === true ? " · Fast SSC" : isFast === false ? " · Slow SSC (>250 ms)" : ""} ·{" "}
                            {formatVertVal(rec.heightCm)} · {rec.fps} fps
                          </span>
                        </div>
                        <small className="muted">{rec.manilaDate}</small>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
