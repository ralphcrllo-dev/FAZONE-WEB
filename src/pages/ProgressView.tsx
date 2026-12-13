import { useState } from "react";
import { VALID_JUMP_PROTOCOLS, type EquipmentTrack, type JumpProtocol } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import { cmToInches, formatHeightUnit, formatWeightUnit } from "../data/jumpPhysics";
import { buildMomentumBars, EQUIPMENT_TRACK_LABELS, filterMeasurementsByProtocol, PROTOCOL_LABELS } from "../data/programSystem";
import {
  deleteMediaBlobById,
  exportBackupJson,
  importBackupJson,
  type AthleteProfileLocal,
  type JumpMeasurementRecord,
  type LengthUnit,
  type MediaBlobRecord,
  type WeightUnit,
  type WorkoutSessionRecord,
} from "../db/fazoneDb";
import type { PublicAthleteAccount } from "../lib/api";

export default function ProgressView({
  account,
  profile,
  workouts,
  measurements,
  mediaBlobs,
  weightUnit,
  lengthUnit,
  onUpdateProfile,
  onToggleWeightUnit,
  onToggleLengthUnit,
  onOpenMeasure,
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
  onUpdateProfile: (patch: Partial<Omit<AthleteProfileLocal, "id" | "accountId">>) => void;
  onToggleWeightUnit: () => void;
  onToggleLengthUnit: () => void;
  onOpenMeasure: () => void;
  onRefreshData: () => Promise<void>;
  onSignOut: () => void;
}) {
  const [selectedProtocol, setSelectedProtocol] = useState<JumpProtocol>("cmj");
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [playingBlobUrl, setPlayingBlobUrl] = useState<{ id: string; url: string } | null>(null);

  // Compare Matching Tests Only (New Gen Performance integrity rule)
  const matchedMeasurements = filterMeasurementsByProtocol(measurements, selectedProtocol);
  const momentumBars = buildMomentumBars(matchedMeasurements, 8);
  const startingTest = matchedMeasurements[0] ?? null;
  const latestTest = matchedMeasurements[matchedMeasurements.length - 1] ?? null;
  const deltaCm =
    startingTest && latestTest ? Math.round((latestTest.heightCm - startingTest.heightCm) * 10) / 10 : 0;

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
      setBackupNotice("Exported offline JSON backup cleanly.");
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
        `Restored ${res.workoutsImported} workouts, ${res.jumpsImported} jump tests, and ${res.checkinsImported} recovery check-ins.`
      );
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "Invalid FA Zone JSON backup file.");
    }
  };

  return (
    <div className="app-section progress-layout">
      {/* Compare Matching Tests Protocol Selector */}
      <section className="dcard">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.85rem" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 800 }}>
              {PROTOCOL_LABELS[selectedProtocol].label}
            </h2>
            <span className="muted" style={{ fontSize: "0.82rem" }}>Compare matching tests only</span>
          </div>

          <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={onOpenMeasure}>
            <Icon name="plus" size={14} /> Log New Test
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

        {/* Summary Metrics Row */}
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

        {/* GymVerse-inspired 8-Bar Momentum Chart */}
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

      {/* Consistency Matrix */}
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

      {/* Clip Vault + Profile & Backup Grid */}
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
              Record live jump videos in the Analyzer tab or attach form clips inside Workouts to watch them offline anytime.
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
