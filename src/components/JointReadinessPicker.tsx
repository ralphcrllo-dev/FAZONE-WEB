import { useState } from "react";
import { JOINT_ZONES } from "../data/recoveryEngine";
import type { JointZoneId } from "../db/fazoneDb";

const ZONE_COORDS: Record<"front" | "back", { id: JointZoneId; cx: number; cy: number; labelX: number; labelY: number }[]> = {
  front: [
    { id: "hips", cx: 110, cy: 116, labelX: 175, labelY: 108 },
    { id: "quads", cx: 92, cy: 152, labelX: 28, labelY: 148 },
    { id: "knees", cx: 127, cy: 176, labelX: 176, labelY: 174 },
    { id: "ankles", cx: 93, cy: 224, labelX: 28, labelY: 222 },
  ],
  back: [
    { id: "lower_back", cx: 110, cy: 96, labelX: 174, labelY: 94 },
    { id: "hips", cx: 110, cy: 122, labelX: 30, labelY: 120 },
    { id: "hamstrings", cx: 127, cy: 156, labelX: 175, labelY: 154 },
    { id: "achilles", cx: 93, cy: 214, labelX: 30, labelY: 212 },
  ],
};

function zoneColor(score: number): string {
  if (score >= 6) return "#ef4444";
  if (score >= 3) return "#f59e0b";
  return "#22c55e";
}

export default function JointReadinessPicker({
  sorenessMap,
  onChange,
  compact = false,
}: {
  sorenessMap: Record<JointZoneId, number>;
  onChange: (next: Record<JointZoneId, number>) => void;
  compact?: boolean;
}) {
  const [bodyView, setBodyView] = useState<"front" | "back">("front");
  const [selectedZone, setSelectedZone] = useState<JointZoneId>("knees");

  const activeScore = sorenessMap[selectedZone] ?? 0;
  const activeMeta = JOINT_ZONES.find((z) => z.id === selectedZone) ?? JOINT_ZONES[0]!;
  const visibleMarkers = ZONE_COORDS[bodyView];

  const updateZoneScore = (zoneId: JointZoneId, nextVal: number) => {
    const clean = Math.max(0, Math.min(10, Math.round(nextVal)));
    onChange({
      ...sorenessMap,
      [zoneId]: clean,
    });
  };

  return (
    <div className={`joint-picker ${compact ? "is-compact" : ""}`}>
      <div className="joint-picker__header">
        <div>
          <span className="joint-picker__kicker">Anatomical Joint Readiness</span>
          <strong className="joint-picker__headline">Tap a zone to report stiffness or pain</strong>
        </div>
        <div className="joint-picker__toggle" role="tablist" aria-label="Anatomical side toggle">
          <button
            type="button"
            role="tab"
            aria-selected={bodyView === "front"}
            className={`mini-pill ${bodyView === "front" ? "is-active" : ""}`}
            onClick={() => setBodyView("front")}
          >
            Front Chain
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={bodyView === "back"}
            className={`mini-pill ${bodyView === "back" ? "is-active" : ""}`}
            onClick={() => setBodyView("back")}
          >
            Posterior Chain
          </button>
        </div>
      </div>

      <div className="joint-picker__grid">
        <div className="joint-picker__canvas">
          <svg
            viewBox="0 0 220 250"
            className="joint-picker__svg"
            role="img"
            aria-label={`Anatomical ${bodyView} lower body readiness map`}
          >
            {/* Clean Athlete Silhouette */}
            <g fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.18)" strokeWidth="1.4">
              <circle cx="110" cy="24" r="14" />
              <path d="M84,46 C86,40 134,40 136,46 L142,88 L134,122 L86,122 L78,88 Z" />
              <path d="M86,122 L106,122 L102,174 L98,230 L85,230 L86,174 Z" />
              <path d="M114,122 L134,122 L134,174 L135,230 L122,230 L118,174 Z" />
              <path d="M78,52 L64,104 L73,107 L85,68 Z" />
              <path d="M142,52 L156,104 L147,107 L135,68 Z" />
            </g>

            {/* Zone Hotspots */}
            {visibleMarkers.map((m) => {
              const score = sorenessMap[m.id] ?? 0;
              const col = zoneColor(score);
              const isSelected = selectedZone === m.id;
              const meta = JOINT_ZONES.find((z) => z.id === m.id);

              return (
                <g
                  key={m.id}
                  onClick={() => setSelectedZone(m.id)}
                  style={{ cursor: "pointer" }}
                >
                  <line
                    x1={m.cx}
                    y1={m.cy}
                    x2={m.labelX}
                    y2={m.labelY}
                    stroke={isSelected ? col : "rgba(255,255,255,0.22)"}
                    strokeWidth={isSelected ? "1.6" : "1"}
                    strokeDasharray="2 2"
                  />
                  <circle
                    cx={m.cx}
                    cy={m.cy}
                    r={isSelected ? "9" : "6.5"}
                    fill={col}
                    fillOpacity={score >= 3 ? 0.38 : 0.22}
                    stroke={col}
                    strokeWidth={isSelected ? "2" : "1.4"}
                  />
                  <circle cx={m.cx} cy={m.cy} r="3" fill={col} />
                  <g transform={`translate(${m.labelX - 30}, ${m.labelY - 11})`}>
                    <rect
                      x="0"
                      y="0"
                      width="60"
                      height="21"
                      rx="10"
                      fill={isSelected ? "#181d16" : "rgba(17,18,16,0.92)"}
                      stroke={isSelected ? col : "rgba(255,255,255,0.14)"}
                    />
                    <text
                      x="30"
                      y="13.5"
                      textAnchor="middle"
                      fill={score >= 3 ? col : "#e6ece4"}
                      fontSize="8.5"
                      fontWeight="700"
                    >
                      {meta?.shortLabel ?? m.id} {score > 0 ? score : ""}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="joint-picker__panel">
          <div className="joint-picker__chips">
            {JOINT_ZONES.map((z) => {
              const s = sorenessMap[z.id] ?? 0;
              const isSelected = selectedZone === z.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => {
                    setSelectedZone(z.id);
                    if (z.bodySide !== "both") setBodyView(z.bodySide);
                  }}
                  className={`joint-chip ${isSelected ? "is-selected" : ""}`}
                  style={{ borderColor: isSelected ? zoneColor(s) : undefined }}
                >
                  <span className="joint-chip__dot" style={{ background: zoneColor(s) }} />
                  <span>{z.shortLabel}</span>
                  <strong style={{ fontFamily: "var(--fa-mono)" }}>{s}/10</strong>
                </button>
              );
            })}
          </div>

          <div className="joint-picker__slider-box">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
              <label htmlFor={`soreness-${selectedZone}`} style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                {activeMeta.label}
              </label>
              <strong
                style={{
                  fontFamily: "var(--fa-mono)",
                  color: zoneColor(activeScore),
                  fontSize: "0.95rem",
                }}
              >
                {activeScore}/10
              </strong>
            </div>

            <input
              id={`soreness-${selectedZone}`}
              type="range"
              min={0}
              max={10}
              step={1}
              value={activeScore}
              onChange={(e) => updateZoneScore(selectedZone, Number(e.target.value))}
              style={{ width: "100%", accentColor: zoneColor(activeScore) }}
            />

            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
              {[0, 2, 4, 7].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`mini-pill ${activeScore === preset ? "is-active" : ""}`}
                  onClick={() => updateZoneScore(selectedZone, preset)}
                >
                  {preset === 0 ? "0 Fresh" : preset === 2 ? "2 Tight" : preset === 4 ? "4 Tendon Swap" : "7 Iso Only"}
                </button>
              ))}
            </div>

            <p className="muted" style={{ margin: 0, fontSize: "0.78rem", lineHeight: 1.45 }}>
              {activeScore >= 3
                ? "Pain >= 3/10 triggers automatic tendon-safe isometric holds inside Today & Workouts."
                : "Green zone: cleared for explosive plyometrics and full jump intensity."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
