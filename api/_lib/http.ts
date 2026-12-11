import type { IncomingMessage, ServerResponse } from "node:http";

const DEFAULT_MAX_BODY_BYTES = 32 * 1024; // 32 KB strict cap blocks payload flood DoS

export type ApiRequest = IncomingMessage & {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
};

export type ApiResponse = ServerResponse;

export function getClientIp(req: ApiRequest): string {
  const vercelIp = req.headers["x-vercel-forwarded-for"];
  if (typeof vercelIp === "string" && vercelIp.trim()) {
    return vercelIp.split(",")[0]?.trim() || "unknown";
  }
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0]?.trim() || "unknown";
  }
  if (Array.isArray(fwd) && fwd[0]) {
    return fwd[0].split(",")[0]?.trim() || "unknown";
  }
  return req.socket?.remoteAddress || "127.0.0.1";
}

export function verifySameOriginRequest(req: ApiRequest): { ok: true } | { ok: false; error: string } {
  const fetchSite = req.headers["sec-fetch-site"];
  if (typeof fetchSite === "string" && fetchSite.toLowerCase() === "cross-site") {
    return { ok: false, error: "Cross-site state-changing request rejected." };
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin === "string" && origin.trim() && typeof host === "string" && host.trim()) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host.toLowerCase()) {
        return { ok: false, error: "Request origin mismatch." };
      }
    } catch {
      return { ok: false, error: "Invalid request origin header." };
    }
  }
  const ct = req.headers["content-type"];
  if (typeof ct === "string" && ct.trim() && !ct.toLowerCase().includes("application/json")) {
    return { ok: false, error: "Expected application/json content type." };
  }
  return { ok: true };
}

export function getQueryMap(req: ApiRequest): URLSearchParams {
  const rawUrl = req.url || "";
  const qIdx = rawUrl.indexOf("?");
  if (qIdx >= 0) {
    return new URLSearchParams(rawUrl.slice(qIdx + 1));
  }
  const params = new URLSearchParams();
  if (req.query) {
    for (const [k, v] of Object.entries(req.query)) {
      if (typeof v === "string") params.set(k, v);
      else if (Array.isArray(v) && v[0]) params.set(k, v[0]);
    }
  }
  return params;
}

export async function readRawBody(
  req: ApiRequest,
  maxBytes = DEFAULT_MAX_BODY_BYTES
): Promise<{ ok: true; raw: string } | { ok: false; error: string }> {
  if (typeof req.body === "string") {
    if (Buffer.byteLength(req.body, "utf8") > maxBytes) {
      return { ok: false, error: `Payload exceeds ${Math.round(maxBytes / 1024)} KB limit.` };
    }
    return { ok: true, raw: req.body };
  }
  if (Buffer.isBuffer(req.body)) {
    if (req.body.byteLength > maxBytes) {
      return { ok: false, error: `Payload exceeds ${Math.round(maxBytes / 1024)} KB limit.` };
    }
    return { ok: true, raw: req.body.toString("utf8") };
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on("data", (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        settled = true;
        resolve({ ok: false, error: `Payload exceeds ${Math.round(maxBytes / 1024)} KB limit.` });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve({ ok: true, raw: Buffer.concat(chunks).toString("utf8") });
    });

    req.on("error", () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, error: "Failed to read request body." });
    });
  });
}

export async function readJsonBody(req: ApiRequest): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const declaredLen = Number(req.headers["content-length"]);
  if (Number.isFinite(declaredLen) && declaredLen > DEFAULT_MAX_BODY_BYTES) {
    return { ok: false, error: `Payload exceeds ${Math.round(DEFAULT_MAX_BODY_BYTES / 1024)} KB limit.` };
  }

  if (req.body !== undefined && typeof req.body !== "string" && !Buffer.isBuffer(req.body)) {
    if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
      const serializedBytes = Buffer.byteLength(JSON.stringify(req.body), "utf8");
      if (serializedBytes > DEFAULT_MAX_BODY_BYTES) {
        return { ok: false, error: `Payload exceeds ${Math.round(DEFAULT_MAX_BODY_BYTES / 1024)} KB limit.` };
      }
      return { ok: true, data: req.body as Record<string, unknown> };
    }
    return { ok: false, error: "Request body must be a JSON object." };
  }

  const rawRes = await readRawBody(req, DEFAULT_MAX_BODY_BYTES);
  if (!rawRes.ok) return rawRes;

  const raw = rawRes.raw.trim();
  if (!raw) {
    return { ok: false, error: "Empty request body." };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Expected JSON object." };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, error: "Malformed JSON body." };
  }
}

export function sendJson(res: ApiResponse, statusCode: number, payload: unknown, extraHeaders?: Record<string, string>) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.end(JSON.stringify(payload));
}

export function parseCookies(req: ApiRequest): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    try {
      out[name] = decodeURIComponent(val);
    } catch {
      out[name] = val;
    }
  }
  return out;
}

export function buildCookieHeader(name: string, value: string, maxAgeSec: number, isProd: boolean): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProd) {
    parts.push("Secure");
  }
  return parts.join("; ");
}
