import { useEffect, useState } from "react";
import {
  cmToInches,
  groupRsiByBoxHeight,
  groupVerticalDailyAverages,
} from "../data/jumpPhysics";
import { PROTOCOL_LABELS } from "../data/programSystem";
import {
  getManilaDateKey,
  type JumpMeasurementRecord,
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
  onStartTest: (kind: "vertical" | "rsi", boxHeightCm?: number) => void;
}) {
  const [subTab, setSubTab] = useState<"vertical" | "rsi">("vertical");
  const [expandedBoxes, setExpandedBoxes] = useState<Record<number, boolean>>({});

  const todayIso = getManilaDateKey();
  const verticalRecords = measurements
    .filter((m) => m.protocol !== "drop_rsi")
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  const rsiRecords = measurements
    .filter((m) => m.protocol === "drop_rsi" && typeof m.rsi === "number" && m.rsi > 0)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  const formatVertVal = (cm: number): string =>
    lengthUnit === "in" ? `${cmToInches(cm).toFixed(1)} in` : `${cm.toFixed(1)} cm`;

  const formatBoxLabel = (cm: number): string =>
    lengthUnit === "in" ? `${Math.round(cm / 2.54)} in box` : `${cm} cm box`;

  // Vertical summary metrics
  const verticalBestCm = verticalRecords.length > 0 ? Math.max(...verticalRecords.map((r) => r.heightCm)) : null;
  const verticalLatest = verticalRecords[verticalRecords.length - 1] ?? null;
  const verticalToday = verticalRecords.filter((r) => r.manilaDate === todayIso);
  const verticalTodayAvgCm =
    verticalToday.length > 0
      ? verticalToday.reduce((sum, r) => sum + r.heightCm, 0) / verticalToday.length
      : null;

  const verticalDaily = groupVerticalDailyAverages(verticalRecords).map((d) => ({
    dateIso: d.dateIso,
    label: d.label,
    value: lengthUnit === "in" ? d.avgIn : d.avgCm,
    count: d.count,
    unitSuffix: lengthUnit === "in" ? " in" : " cm",
  }));

  // RSI summary metrics & like-for-like box groups
  const rsiBest = rsiRecords.length > 0 ? Math.max(...rsiRecords.map((r) => r.rsi ?? 0)) : null;
  const rsiLatest = rsiRecords[rsiRecords.length - 1] ?? null;
  const rsiToday = rsiRecords.filter((r) => r.manilaDate === todayIso);
  const rsiTodayAvg =
    rsiToday.length > 0 ? rsiToday.reduce((sum, r) => sum + (r.rsi ?? 0), 0) / rsiToday.length : null;
  const rsiBoxGroups = groupRsiByBoxHeight(rsiRecords);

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
          RSI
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
              <small>{verticalRecords.length > 0 ? `${verticalRecords.length} total` : "no attempts"}</small>
            </div>
            <div className="ja-stat-card">
              <span>LATEST</span>
              <strong>{verticalLatest ? formatVertVal(verticalLatest.heightCm) : "—"}</strong>
              <small>{verticalLatest ? PROTOCOL_LABELS[verticalLatest.protocol].shortLabel : "no attempts"}</small>
            </div>
            <div className="ja-stat-card">
              <span>TODAY</span>
              <strong>{verticalTodayAvgCm !== null ? formatVertVal(verticalTodayAvgCm) : "—"}</strong>
              <small>{verticalToday.length > 0 ? `${verticalToday.length} attempts` : "no attempts"}</small>
            </div>
          </div>

          <div className="dcard ja-chart-card">
            <div className="ja-chart-head">
              <strong>DAILY AVERAGE</strong>
              <span className="muted" style={{ fontSize: "0.78rem" }}>
                {lengthUnit === "in" ? "inches" : "centimetres"}
              </span>
            </div>
            <AreaLineChart
              points={verticalDaily}
              accentColor="#f97316"
              fillId="jaVertAreaGrad"
              decimals={1}
              emptyLabel="No saved vertical attempts yet. Run a Vertical Test to chart your daily progress."
            />
          </div>

          {verticalRecords.length === 0 ? (
            <div className="dcard" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <span className="muted" style={{ fontSize: "0.86rem" }}>
                Measure your takeoff and landing frames to track vertical height over time.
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
                  .slice(0, 12)
                  .map((rec) => (
                    <div key={rec.id} className="ja-attempt-row">
                      <div>
                        <strong>{formatVertVal(rec.heightCm)}</strong>
                        <span>
                          {PROTOCOL_LABELS[rec.protocol].shortLabel} · {Math.round(rec.flightTimeSec * 1000)} ms flight · {rec.fps} fps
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
              <span>BEST</span>
              <strong style={{ color: "var(--fa-green)" }}>
                {rsiBest !== null ? rsiBest.toFixed(2) : "—"}
              </strong>
              <small>{rsiRecords.length > 0 ? `${rsiRecords.length} total` : "no attempts"}</small>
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

          <p className="muted" style={{ margin: "0.1rem 0", fontSize: "0.82rem" }}>
            RSI only compares like for like, so every box height charts on its own.
          </p>

          {rsiBoxGroups.length === 0 ? (
            <div className="dcard" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <span className="muted" style={{ fontSize: "0.86rem" }}>
                No saved depth jump (RSI) attempts yet. Pick your box height and run Test RSI.
              </span>
              <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => onStartTest("rsi", 30)}>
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
                  unitSuffix: " RSI",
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
                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                          <span className="ja-box-dot" />
                          <strong style={{ fontSize: "0.98rem" }}>{formatBoxLabel(group.boxHeightCm)}</strong>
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
                          {group.attempts.slice(0, 8).map((rec) => (
                            <div key={rec.id} className="ja-attempt-row">
                              <div>
                                <strong style={{ color: "var(--fa-green)" }}>
                                  RSI {rec.rsi?.toFixed(2) ?? "—"}
                                </strong>
                                <span>
                                  GCT {rec.gctSec ? `${Math.round(rec.gctSec * 1000)} ms` : "—"} · Flight{" "}
                                  {Math.round(rec.flightTimeSec * 1000)} ms · {formatVertVal(rec.heightCm)}
                                </span>
                              </div>
                              <small className="muted">{rec.manilaDate}</small>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
