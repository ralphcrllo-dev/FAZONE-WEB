// Zero-secret optional Roboflow Serverless BYO-key adapter (Phase 1 slice #6).
// - Stores config ONLY in browser localStorage under "fazone.cv.roboflow.v1" (never synced to DB/Supabase).
// - Hard-rejects any non-`rf_` key (never accepts or persists Private API Keys client-side).
// - Uses https://serverless.roboflow.com (detect.roboflow.com is deprecated).
// - Enforces 4000 ms AbortController timeout, rate-limit guards, and zero thrown exceptions.

export const ROBOFLOW_STORAGE_KEY = "fazone.cv.roboflow.v1";
export const ROBOFLOW_SERVERLESS_ORIGIN = "https://serverless.roboflow.com";
export const ROBOFLOW_REQUEST_TIMEOUT_MS = 4000;
export const ROBOFLOW_TEST_MIN_INTERVAL_MS = 5000;
export const ROBOFLOW_DETECT_MIN_INTERVAL_MS = 1000;

export const ROBOFLOW_KEY_REGEX = /^rf_[A-Za-z0-9_-]{4,128}$/;
export const ROBOFLOW_MODEL_ID_REGEX = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*(\/[1-9][0-9]*)?$/i;

// Minimal valid 1x1 PNG (base64, no data URL header) used only by testRoboflowConnection
const PROBE_IMAGE_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export type RoboflowEndpointMode = "serverless" | "inferencejs";

export interface RoboflowConfig {
  enabled: boolean;
  publishableKey: string;
  modelId: string;
  endpointMode: RoboflowEndpointMode;
  confidence: number;
  updatedAt: number;
}

export interface RoboflowPrediction {
  /** Center X in pixels (Roboflow format). */
  x: number;
  /** Center Y in pixels (Roboflow format). */
  y: number;
  width: number;
  height: number;
  confidence: number;
  class: string;
  class_id?: number;
  detection_id?: string;
}

export interface RoboflowDetectResult {
  ok: boolean;
  predictions: RoboflowPrediction[];
  modelUsed: string;
  latencyMs: number;
  fallbackReason?: string;
}

export interface RoboflowTestResult {
  ok: boolean;
  statusCode: number | null;
  latencyMs: number;
  modelUsed: string;
  fallbackReason?: string;
}

export type SaveRoboflowConfigResult =
  | { ok: true; config: RoboflowConfig }
  | { ok: false; error: string };

const DEFAULT_CONFIG: RoboflowConfig = {
  enabled: false,
  publishableKey: "",
  modelId: "",
  endpointMode: "serverless",
  confidence: 0.4,
  updatedAt: 0,
};

// Module-local rate-limit timestamps (protects user's 10 free credits/month)
let lastTestCallAtMs = 0;
let lastDetectCallAtMs = 0;

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function clampRoboflowConfidence(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CONFIG.confidence;
  return Math.min(0.95, Math.max(0.1, Math.round(value * 100) / 100));
}

export function isValidRoboflowPublishableKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return ROBOFLOW_KEY_REGEX.test(trimmed);
}

export function isValidRoboflowModelId(modelId: string): boolean {
  const trimmed = modelId.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("?") || trimmed.includes("#")) {
    return false;
  }
  return ROBOFLOW_MODEL_ID_REGEX.test(trimmed);
}

/**
 * Masks a Roboflow Publishable Key for safe UI display: `rf_••••last4`.
 * Never echoes raw non-`rf_` strings so pasted private keys cannot leak visually.
 */
export function maskRoboflowKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (!trimmed.startsWith("rf_")) return "invalid-non-rf-key";
  const suffix = trimmed.slice(3);
  if (suffix.length <= 4) {
    return `rf_••••${suffix.slice(-2)}`;
  }
  return `rf_••••${suffix.slice(-4)}`;
}

/**
 * Reads and validates the device-local Roboflow configuration.
 * Never throws; returns a disabled default when absent or corrupted.
 */
export function getRoboflowConfig(): RoboflowConfig {
  const storage = getSafeLocalStorage();
  if (!storage) return { ...DEFAULT_CONFIG };

  try {
    const raw = storage.getItem(ROBOFLOW_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_CONFIG };

    const rec = parsed as Record<string, unknown>;
    const rawKey = typeof rec.publishableKey === "string" ? rec.publishableKey.trim() : "";
    const publishableKey = isValidRoboflowPublishableKey(rawKey) ? rawKey : "";
    const rawModelId = typeof rec.modelId === "string" ? rec.modelId.trim() : "";
    const modelId = isValidRoboflowModelId(rawModelId) ? rawModelId : "";
    const endpointMode: RoboflowEndpointMode =
      rec.endpointMode === "inferencejs" ? "inferencejs" : "serverless";
    const confidence = clampRoboflowConfidence(
      typeof rec.confidence === "number" ? rec.confidence : DEFAULT_CONFIG.confidence
    );
    const updatedAt =
      typeof rec.updatedAt === "number" && Number.isFinite(rec.updatedAt) ? rec.updatedAt : 0;
    const enabled = Boolean(rec.enabled) && Boolean(publishableKey) && Boolean(modelId);

    return {
      enabled,
      publishableKey,
      modelId,
      endpointMode,
      confidence,
      updatedAt,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/**
 * Validates and saves the optional Roboflow config solely to device-local localStorage.
 * Hard-rejects any key that does not match /^rf_[A-Za-z0-9_-]{4,128}$/.
 */
export function saveRoboflowConfig(
  input: Partial<Omit<RoboflowConfig, "updatedAt">>
): SaveRoboflowConfigResult {
  const current = getRoboflowConfig();
  const nextKey = (input.publishableKey ?? current.publishableKey).trim();
  const nextModelId = (input.modelId ?? current.modelId).trim();
  const nextMode: RoboflowEndpointMode =
    input.endpointMode === "inferencejs" || input.endpointMode === "serverless"
      ? input.endpointMode
      : current.endpointMode;
  const nextConfidence = clampRoboflowConfidence(input.confidence ?? current.confidence);
  const nextEnabled = input.enabled ?? current.enabled;

  // Hard-reject any non-rf_ key (prevents Private API Key persistence)
  if (nextKey.length > 0 && !isValidRoboflowPublishableKey(nextKey)) {
    return {
      ok: false,
      error:
        "Rejected key: enter a Roboflow Publishable Key starting with rf_ (never a Private API Key).",
    };
  }

  if (nextModelId.length > 0 && !isValidRoboflowModelId(nextModelId)) {
    return {
      ok: false,
      error:
        "Invalid Model ID format. Expected workspace/model-slug or workspace/model-slug/version (no URLs or query strings).",
    };
  }

  if (nextEnabled && (!nextKey || !nextModelId)) {
    return {
      ok: false,
      error: "Both a valid rf_ Publishable Key and Model ID are required to enable Roboflow seeding.",
    };
  }

  const saved: RoboflowConfig = {
    enabled: nextEnabled,
    publishableKey: nextKey,
    modelId: nextModelId,
    endpointMode: nextMode,
    confidence: nextConfidence,
    updatedAt: Date.now(),
  };

  const storage = getSafeLocalStorage();
  if (!storage) {
    return { ok: false, error: "Browser localStorage is unavailable on this device." };
  }

  try {
    storage.setItem(ROBOFLOW_STORAGE_KEY, JSON.stringify(saved));
    return { ok: true, config: saved };
  } catch {
    return { ok: false, error: "Failed to save Roboflow settings to device localStorage." };
  }
}

/**
 * Removes all locally stored Roboflow credentials and resets rate-limit state.
 */
export function clearRoboflowConfig(): void {
  lastTestCallAtMs = 0;
  lastDetectCallAtMs = 0;
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(ROBOFLOW_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors in restricted webviews
  }
}

function buildSafeServerlessUrl(modelId: string, confidence: number): string {
  const safePath = modelId
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const confidencePct = Math.round(clampRoboflowConfidence(confidence) * 100);
  // api_key is deliberately sent in POST body JSON (never URL query string)
  return `${ROBOFLOW_SERVERLESS_ORIGIN}/${safePath}?confidence=${confidencePct}&format=json`;
}

function parsePredictions(raw: unknown, minConfidence: number): RoboflowPrediction[] {
  if (!raw || typeof raw !== "object") return [];
  const list = (raw as Record<string, unknown>).predictions;
  if (!Array.isArray(list)) return [];

  const out: RoboflowPrediction[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const p = item as Record<string, unknown>;
    const x = typeof p.x === "number" ? p.x : Number.NaN;
    const y = typeof p.y === "number" ? p.y : Number.NaN;
    const width = typeof p.width === "number" ? p.width : Number.NaN;
    const height = typeof p.height === "number" ? p.height : Number.NaN;
    const confidence = typeof p.confidence === "number" ? p.confidence : Number.NaN;
    const label = typeof p.class === "string" ? p.class : "object";
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      !Number.isFinite(confidence) ||
      width <= 0 ||
      height <= 0 ||
      confidence < minConfidence
    ) {
      continue;
    }

    const pred: RoboflowPrediction = { x, y, width, height, confidence, class: label };
    if (typeof p.class_id === "number" && Number.isFinite(p.class_id)) {
      pred.class_id = p.class_id;
    }
    if (typeof p.detection_id === "string") {
      pred.detection_id = p.detection_id;
    }
    out.push(pred);
  }
  return out;
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractBase64FromCanvas(canvas: HTMLCanvasElement): string | null {
  try {
    if (typeof canvas.toDataURL !== "function") return null;
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    const commaIdx = dataUrl.indexOf(",");
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
  } catch {
    return null;
  }
}

/**
 * Tests connectivity and key acceptance against https://serverless.roboflow.com.
 * Rate-limited to 1 request per 5 s; zero thrown exceptions.
 */
export async function testRoboflowConnection(
  override?: Partial<Omit<RoboflowConfig, "updatedAt">>
): Promise<RoboflowTestResult> {
  const current = getRoboflowConfig();
  const publishableKey = (override?.publishableKey ?? current.publishableKey).trim();
  const modelId = (override?.modelId ?? current.modelId).trim();
  const endpointMode: RoboflowEndpointMode = override?.endpointMode ?? current.endpointMode;
  const confidence = clampRoboflowConfidence(override?.confidence ?? current.confidence);

  if (!isValidRoboflowPublishableKey(publishableKey)) {
    return {
      ok: false,
      statusCode: null,
      latencyMs: 0,
      modelUsed: "offline-canvas2d",
      fallbackReason: "Enter a valid rf_ Publishable Key before testing.",
    };
  }

  if (!isValidRoboflowModelId(modelId)) {
    return {
      ok: false,
      statusCode: null,
      latencyMs: 0,
      modelUsed: "offline-canvas2d",
      fallbackReason: "Invalid Model ID (expected workspace/model-slug or workspace/model-slug/version).",
    };
  }

  if (endpointMode === "inferencejs") {
    return {
      ok: false,
      statusCode: null,
      latencyMs: 0,
      modelUsed: "offline-canvas2d",
      fallbackReason:
        "inferencejs browser runtime is not bundled in this offline-first build; switch to serverless mode or use the local Canvas2D tracker.",
    };
  }

  if (isOffline()) {
    return {
      ok: false,
      statusCode: null,
      latencyMs: 0,
      modelUsed: "offline-canvas2d",
      fallbackReason: "Device is offline — local Canvas2D tracker active.",
    };
  }

  const ts = nowMs();
  if (lastTestCallAtMs > 0 && ts - lastTestCallAtMs < ROBOFLOW_TEST_MIN_INTERVAL_MS) {
    const waitSec = Math.ceil((ROBOFLOW_TEST_MIN_INTERVAL_MS - (ts - lastTestCallAtMs)) / 1000);
    return {
      ok: false,
      statusCode: null,
      latencyMs: 0,
      modelUsed: "offline-canvas2d",
      fallbackReason: `Rate limit guard: wait ${waitSec}s before testing again.`,
    };
  }
  lastTestCallAtMs = ts;

  const startedAt = nowMs();
  try {
    const res = await fetchWithTimeout(
      buildSafeServerlessUrl(modelId, confidence),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: publishableKey,
          image: { type: "base64", value: PROBE_IMAGE_BASE64 },
        }),
      },
      ROBOFLOW_REQUEST_TIMEOUT_MS
    );
    const latencyMs = Math.round(nowMs() - startedAt);

    if (res.ok) {
      return {
        ok: true,
        statusCode: res.status,
        latencyMs,
        modelUsed: `roboflow:${modelId}`,
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        statusCode: res.status,
        latencyMs,
        modelUsed: "offline-canvas2d",
        fallbackReason: `HTTP ${res.status}: Roboflow Serverless rejected the rf_ key (note: Serverless REST endpoints may require a server-proxied Private Key). Using local Canvas2D tracker.`,
      };
    }

    return {
      ok: false,
      statusCode: res.status,
      latencyMs,
      modelUsed: "offline-canvas2d",
      fallbackReason: `Roboflow Serverless returned HTTP ${res.status}; falling back to local Canvas2D tracker.`,
    };
  } catch (err) {
    const latencyMs = Math.round(nowMs() - startedAt);
    const isAbort = err instanceof DOMException && err.name === "AbortError";
    return {
      ok: false,
      statusCode: null,
      latencyMs,
      modelUsed: "offline-canvas2d",
      fallbackReason: isAbort
        ? `Request timed out after ${ROBOFLOW_REQUEST_TIMEOUT_MS} ms — using local Canvas2D tracker.`
        : "Network/CORS/CSP blocked Roboflow Serverless — using local Canvas2D tracker.",
    };
  }
}

/**
 * Runs a single optional inference request on a canvas frame using https://serverless.roboflow.com.
 * Designed strictly for 1-shot setup seeding (never per-frame 60 fps loops). Zero thrown exceptions.
 */
export async function detectFrameWithRoboflow(
  canvas: HTMLCanvasElement,
  configOverride?: RoboflowConfig
): Promise<RoboflowDetectResult> {
  const cfg = configOverride ?? getRoboflowConfig();

  if (!cfg.enabled) {
    return {
      ok: false,
      predictions: [],
      modelUsed: "offline-canvas2d",
      latencyMs: 0,
      fallbackReason: "Roboflow seeding disabled — local Canvas2D tracker active.",
    };
  }

  if (!isValidRoboflowPublishableKey(cfg.publishableKey)) {
    return {
      ok: false,
      predictions: [],
      modelUsed: "offline-canvas2d",
      latencyMs: 0,
      fallbackReason: "Missing or invalid rf_ Publishable Key — local Canvas2D tracker active.",
    };
  }

  if (!isValidRoboflowModelId(cfg.modelId)) {
    return {
      ok: false,
      predictions: [],
      modelUsed: "offline-canvas2d",
      latencyMs: 0,
      fallbackReason: "Invalid Roboflow Model ID — local Canvas2D tracker active.",
    };
  }

  if (cfg.endpointMode === "inferencejs") {
    return {
      ok: false,
      predictions: [],
      modelUsed: "offline-canvas2d",
      latencyMs: 0,
      fallbackReason: "inferencejs not installed in offline-first build — using local Canvas2D tracker.",
    };
  }

  if (isOffline()) {
    return {
      ok: false,
      predictions: [],
      modelUsed: "offline-canvas2d",
      latencyMs: 0,
      fallbackReason: "Offline mode — local Canvas2D tracker active.",
    };
  }

  const ts = nowMs();
  if (lastDetectCallAtMs > 0 && ts - lastDetectCallAtMs < ROBOFLOW_DETECT_MIN_INTERVAL_MS) {
    return {
      ok: false,
      predictions: [],
      modelUsed: "offline-canvas2d",
      latencyMs: 0,
      fallbackReason: "Rate limit guard (max 1 req/s) — using local Canvas2D tracker.",
    };
  }
  lastDetectCallAtMs = ts;

  const base64 = extractBase64FromCanvas(canvas);
  if (!base64) {
    return {
      ok: false,
      predictions: [],
      modelUsed: "offline-canvas2d",
      latencyMs: 0,
      fallbackReason: "Could not encode canvas frame (tainted canvas or unsupported) — using local Canvas2D tracker.",
    };
  }

  const minConf = clampRoboflowConfidence(cfg.confidence);
  const startedAt = nowMs();

  try {
    const res = await fetchWithTimeout(
      buildSafeServerlessUrl(cfg.modelId, minConf),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: cfg.publishableKey,
          image: { type: "base64", value: base64 },
        }),
      },
      ROBOFLOW_REQUEST_TIMEOUT_MS
    );
    const latencyMs = Math.round(nowMs() - startedAt);

    if (!res.ok) {
      return {
        ok: false,
        predictions: [],
        modelUsed: "offline-canvas2d",
        latencyMs,
        fallbackReason:
          res.status === 401 || res.status === 403
            ? `HTTP ${res.status} auth rejected by Roboflow Serverless — local Canvas2D tracker active.`
            : `HTTP ${res.status} from Roboflow Serverless — local Canvas2D tracker active.`,
      };
    }

    const payload: unknown = await res.json();
    const predictions = parsePredictions(payload, minConf);

    return {
      ok: true,
      predictions,
      modelUsed: `roboflow:${cfg.modelId}`,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Math.round(nowMs() - startedAt);
    const isAbort = err instanceof DOMException && err.name === "AbortError";
    return {
      ok: false,
      predictions: [],
      modelUsed: "offline-canvas2d",
      latencyMs,
      fallbackReason: isAbort
        ? `Roboflow timeout (${ROBOFLOW_REQUEST_TIMEOUT_MS} ms) — local Canvas2D tracker active.`
        : "Offline/CORS/CSP error calling Roboflow — local Canvas2D tracker active.",
    };
  }
}
