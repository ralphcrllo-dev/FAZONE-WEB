import { useEffect, useState } from "react";
import {
  clearRoboflowConfig,
  getRoboflowConfig,
  maskRoboflowKey,
  saveRoboflowConfig,
  testRoboflowConnection,
  type RoboflowConfig,
  type RoboflowEndpointMode,
} from "../cv/roboflowAdapter";
import {
  RECOMMENDED_STACK_SUMMARY,
  ROBOFLOW_BENCHMARK_MODELS,
  type RoboflowBenchmarkModel,
  type VisionTaskKey,
} from "../data/roboflowBenchmarks";
import { Icon } from "./Icons";

type TaskFilter = "all" | VisionTaskKey;

function getLicenseSeverity(model: RoboflowBenchmarkModel): "safe" | "warn" | "danger" {
  if (model.commercialSafe) return "safe";
  const lic = model.license.toLowerCase();
  if (lic.includes("agpl")) return "danger";
  return "warn";
}

function getLicenseShortLabel(model: RoboflowBenchmarkModel): string {
  if (model.commercialSafe) return "Apache 2.0 · Commercial Safe";
  const lic = model.license.toLowerCase();
  if (lic.includes("agpl")) return "AGPL-3.0 · Do Not Bundle";
  if (lic.includes("pml")) return "PML 1.0 · Hosted Only";
  if (lic.includes("non-commercial")) return "Non-Commercial Weights";
  return "Restricted License";
}

function formatTaskLabel(task: VisionTaskKey): string {
  if (task === "lift_vbt") return "Lift VBT";
  if (task === "jump_rsi") return "Jump & RSI";
  return "Sprint";
}

export default function VisionModelDrawer({
  open,
  onClose,
  onConfigChange,
}: {
  open: boolean;
  onClose: () => void;
  onConfigChange?: (config: RoboflowConfig) => void;
}) {
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("all");
  const [commercialOnly, setCommercialOnly] = useState(false);

  const [savedConfig, setSavedConfig] = useState<RoboflowConfig>(() => getRoboflowConfig());
  const [enabledInput, setEnabledInput] = useState<boolean>(savedConfig.enabled);
  const [keyInput, setKeyInput] = useState<string>("");
  const [modelIdInput, setModelIdInput] = useState<string>(savedConfig.modelId);
  const [endpointMode, setEndpointMode] = useState<RoboflowEndpointMode>(savedConfig.endpointMode);
  const [confidenceInput, setConfidenceInput] = useState<number>(savedConfig.confidence);

  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const latest = getRoboflowConfig();
    setSavedConfig(latest);
    setEnabledInput(latest.enabled);
    setKeyInput("");
    setModelIdInput(latest.modelId);
    setEndpointMode(latest.endpointMode);
    setConfidenceInput(latest.confidence);
    setFeedback(null);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const maskedSavedKey = savedConfig.publishableKey
    ? maskRoboflowKey(savedConfig.publishableKey)
    : "";

  const filteredModels = ROBOFLOW_BENCHMARK_MODELS.filter((m) => {
    if (taskFilter !== "all" && !m.bestFor.includes(taskFilter)) return false;
    if (commercialOnly && !m.commercialSafe) return false;
    return true;
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const effectiveKey = keyInput.trim() || savedConfig.publishableKey;
    const res = saveRoboflowConfig({
      enabled: enabledInput,
      publishableKey: effectiveKey,
      modelId: modelIdInput.trim(),
      endpointMode,
      confidence: confidenceInput,
    });
    if (!res.ok) {
      setFeedback({ kind: "err", text: res.error });
      return;
    }
    setSavedConfig(res.config);
    setKeyInput("");
    onConfigChange?.(res.config);
    setFeedback({
      kind: "ok",
      text: res.config.enabled
        ? `Saved locally (${maskRoboflowKey(res.config.publishableKey)} · ${res.config.modelId}).`
        : "Saved locally (Offline Canvas2D remains default).",
    });
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const effectiveKey = keyInput.trim() || savedConfig.publishableKey;
      const res = await testRoboflowConnection({
        enabled: true,
        publishableKey: effectiveKey,
        modelId: modelIdInput.trim(),
        endpointMode,
        confidence: confidenceInput,
      });
      if (res.ok) {
        setFeedback({
          kind: "ok",
          text: `Connected to ${res.modelUsed} in ${res.latencyMs} ms (HTTP ${res.statusCode ?? 200}).`,
        });
      } else {
        setFeedback({
          kind: "err",
          text: res.fallbackReason ?? "Connection failed — auto-falling back to local offline CV.",
        });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleClear = () => {
    clearRoboflowConfig();
    const reset = getRoboflowConfig();
    setSavedConfig(reset);
    setEnabledInput(false);
    setKeyInput("");
    setModelIdInput("");
    setEndpointMode("serverless");
    setConfidenceInput(0.4);
    onConfigChange?.(reset);
    setFeedback({ kind: "ok", text: "Cleared local Roboflow key. Local Offline CV active." });
  };

  return (
    <div
      className="cvd-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cvd-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cvd-drawer-title"
      >
        <div className="cvd-head">
          <div className="cvd-title-group">
            <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
              <Icon name="cpu" size={20} />
              <h2 id="cvd-drawer-title" style={{ margin: 0 }}>
                Vision &amp; CV Models
              </h2>
              <span
                className={`cvd-active-pill ${savedConfig.enabled ? "is-cloud" : "is-offline"}`}
              >
                {savedConfig.enabled
                  ? `Seed: ${savedConfig.modelId}`
                  : "Active: Offline Canvas2D CV"}
              </span>
            </div>
            <p className="muted" style={{ fontSize: "0.82rem", margin: 0 }}>
              Verified Roboflow Playground benchmark matrix, commercial license audit, and optional local-only connector.
            </p>
          </div>
          <button
            type="button"
            className="cvd-close-btn"
            onClick={onClose}
            aria-label="Close Vision Model drawer"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        {/* Recommended Stack Summary */}
        <section className="cvd-section">
          <h3 className="cvd-section-title">Recommended Architecture</h3>
          <p className="muted" style={{ fontSize: "0.82rem", lineHeight: 1.5 }}>
            {RECOMMENDED_STACK_SUMMARY.headline}
          </p>
          <div className="cvd-stack-grid">
            {RECOMMENDED_STACK_SUMMARY.tiers.map((tier) => (
              <div key={tier.tier} className="cvd-tier-card">
                <span className="cvd-tier-badge">{tier.tier.replace("_", " ").toUpperCase()}</span>
                <strong>{tier.label}</strong>
                <p>{tier.role}</p>
                <small>{tier.bundleImpact} · Offline: {tier.offlineSupport}</small>
              </div>
            ))}
          </div>
          <ul className="cvd-guardrail-list">
            {RECOMMENDED_STACK_SUMMARY.licensingGuardrails.slice(0, 4).map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </section>

        {/* Optional Local-Only Roboflow Connector */}
        <section className="cvd-section">
          <h3 className="cvd-section-title">Optional Roboflow Serverless Connector (Device-Local)</h3>
          <form className="cvd-connector-card" onSubmit={handleSave}>
            <div className="cvd-disclosure">
              <Icon name="shield" size={16} />
              <span>
                Stored locally on this device only (browser localStorage), never synced to your account or database. Never use a Private API Key — only an <code>rf_</code> Publishable Key is accepted. Auto-falls back to local offline Canvas2D CV whenever offline, unconfigured, or timed out (max 1 seed call/clip).
              </span>
            </div>

            {maskedSavedKey && (
              <div className="cvd-key-status">
                <span>
                  Saved key: <code>{maskedSavedKey}</code>
                  {savedConfig.modelId ? ` · Model: ${savedConfig.modelId}` : ""}
                </span>
                <span className={`mlab-flag ${savedConfig.enabled ? "is-good" : "is-neutral"}`}>
                  {savedConfig.enabled ? "Enabled (1-shot seed)" : "Saved (Disabled)"}
                </span>
              </div>
            )}

            <div className="cvd-form-grid">
              <label className="cvd-field">
                <span>Publishable Key (rf_ only)</span>
                <input
                  type="password"
                  autoComplete="off"
                  placeholder={maskedSavedKey || "rf_xxxxxxxxxxxxxxxx"}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                />
              </label>

              <label className="cvd-field">
                <span>Model ID (workspace/slug/version)</span>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder="my-workspace/bumper-plate/1"
                  value={modelIdInput}
                  onChange={(e) => setModelIdInput(e.target.value)}
                />
              </label>

              <label className="cvd-field">
                <span>Confidence Threshold ({Math.round(confidenceInput * 100)}%)</span>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={confidenceInput}
                  onChange={(e) => setConfidenceInput(Number(e.target.value))}
                />
              </label>

              <label className="cvd-field">
                <span>Endpoint Mode</span>
                <select
                  value={endpointMode}
                  onChange={(e) => setEndpointMode(e.target.value as RoboflowEndpointMode)}
                >
                  <option value="serverless">Serverless REST (serverless.roboflow.com)</option>
                  <option value="inferencejs">inferencejs (not bundled · falls back offline)</option>
                </select>
              </label>
            </div>

            <label className="cvd-check-toggle">
              <input
                type="checkbox"
                checked={enabledInput}
                onChange={(e) => setEnabledInput(e.target.checked)}
              />
              <span>Enable 1-shot Roboflow seeding on uploaded/recorded clips when online</span>
            </label>

            <div className="cvd-actions">
              <button type="submit" className="fa-btn fa-btn--primary fa-btn--small">
                Save Config
              </button>
              <button
                type="button"
                className="fa-btn fa-btn--ghost fa-btn--small"
                disabled={testing}
                onClick={() => void handleTest()}
              >
                {testing ? "Testing..." : "Test Connection"}
              </button>
              <button
                type="button"
                className="fa-btn fa-btn--danger-ghost fa-btn--small"
                onClick={handleClear}
              >
                Clear Key
              </button>
            </div>

            {feedback && (
              <p className={`cvd-feedback ${feedback.kind === "ok" ? "is-ok" : "is-err"}`}>
                {feedback.text}
              </p>
            )}
          </form>
        </section>

        {/* Verified Benchmark Matrix */}
        <section className="cvd-section">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <h3 className="cvd-section-title" style={{ margin: 0 }}>
              Benchmark Matrix ({filteredModels.length} / {ROBOFLOW_BENCHMARK_MODELS.length})
            </h3>
            <label className="cvd-check-toggle">
              <input
                type="checkbox"
                checked={commercialOnly}
                onChange={(e) => setCommercialOnly(e.target.checked)}
              />
              <span>Apache 2.0 safe only</span>
            </label>
          </div>

          <div className="cvd-filter-bar" role="tablist" aria-label="Filter models by task">
            {(
              [
                ["all", "All"],
                ["jump_rsi", "Jump"],
                ["lift_vbt", "Lift VBT"],
                ["sprint", "Sprint"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                role="tab"
                aria-selected={taskFilter === val}
                className={`cvd-filter-pill ${taskFilter === val ? "is-active" : ""}`}
                onClick={() => setTaskFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="cvd-table-wrap">
            <table className="cvd-table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>License</th>
                  <th>Accuracy (mAP / PCK)</th>
                  <th>Latency</th>
                  <th>ONNX / Artifact Size</th>
                  <th>Tasks</th>
                </tr>
              </thead>
              <tbody>
                {filteredModels.map((model) => {
                  const licSev = getLicenseSeverity(model);
                  return (
                    <tr key={model.id}>
                      <td>
                        <strong>{model.name}</strong>
                        <small>{model.family.toUpperCase()}{model.offlinePwaReady ? " · Opt-in PWA" : ""}</small>
                      </td>
                      <td>
                        <span className={`cvd-license-badge is-${licSev}`}>
                          {getLicenseShortLabel(model)}
                        </span>
                      </td>
                      <td>
                        <span>{model.cocoMapOrMetric}</span>
                        {model.inputSizePx && <small>{model.inputSizePx} px input</small>}
                      </td>
                      <td>
                        <span>{model.latencyMs !== null ? `${model.latencyMs} ms` : "Unpublished"}</span>
                        <small>{model.latencyHardware}</small>
                      </td>
                      <td>
                        <span>{model.onnxSizeMb !== null ? `${model.onnxSizeMb} MB` : "Range / Unverified"}</span>
                        <small>{model.artifactFootprint}</small>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.25rem" }}>
                          {model.bestFor.map((t) => (
                            <span key={t} className="cvd-task-chip">
                              {formatTaskLabel(t)}
                            </span>
                          ))}
                          {model.offlinePwaReady && (
                            <span className="cvd-offline-chip">Offline-ready</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: "0.75rem", margin: 0 }}>
            Note: PCK@0.2 (MediaPipe) and COCO OKS mAP (MoveNet) are distinct scales and are not directly interchangeable. Record at &gt;=120 fps for Drop Jump RSI and Sprint GCT precision.
          </p>
        </section>
      </div>
    </div>
  );
}
