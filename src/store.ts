import { useEffect, useState } from "react";
import type { BookingRecord } from "./lib/api";

// Privacy-safe client session store:
// Holds ONLY the active visitor's own ticket pass (in sessionStorage so page refresh keeps
// `#/success`), local UI preview checklists, and active Portal login credentials (in sessionStorage).
// ZERO sample client names, phone numbers, emails, or admin data live in client storage.

const LAST_TICKET_KEY = "fa_zone_last_ticket_v1";
const PORTAL_AUTH_KEY = "fa_zone_portal_auth_v1";
const PREVIEW_STATE_KEY = "fa_zone_preview_v1";

export interface PortalAuthCredentials {
  bookingNumber: string;
  contactVerify: string;
}

export interface PreviewState {
  completedDrills: string[];
  morningPainScore: number;
  activePainTrackId: "healthy" | "patellar" | "achilles";
  lastTicket: BookingRecord | null;
  portalAuth: PortalAuthCredentials | null;
}

const DEFAULT_PREVIEW: PreviewState = {
  completedDrills: [],
  morningPainScore: 0,
  activePainTrackId: "healthy",
  lastTicket: null,
  portalAuth: null,
};

function readSessionJson<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeSessionJson(key: string, value: unknown) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore restricted webview storage errors
  }
}

function loadInitialPreview(): PreviewState {
  if (typeof window === "undefined") return DEFAULT_PREVIEW;
  const savedPreview = readSessionJson<Partial<PreviewState>>(PREVIEW_STATE_KEY);
  const lastTicket = readSessionJson<BookingRecord>(LAST_TICKET_KEY);
  const portalAuth = readSessionJson<PortalAuthCredentials>(PORTAL_AUTH_KEY);
  return {
    completedDrills: Array.isArray(savedPreview?.completedDrills) ? savedPreview.completedDrills : [],
    morningPainScore: typeof savedPreview?.morningPainScore === "number" ? savedPreview.morningPainScore : 0,
    activePainTrackId:
      savedPreview?.activePainTrackId === "patellar" || savedPreview?.activePainTrackId === "achilles"
        ? savedPreview.activePainTrackId
        : "healthy",
    lastTicket,
    portalAuth,
  };
}

let state: PreviewState = loadInitialPreview();
const listeners = new Set<() => void>();

function emit(next: PreviewState) {
  state = next;
  writeSessionJson(PREVIEW_STATE_KEY, {
    completedDrills: next.completedDrills,
    morningPainScore: next.morningPainScore,
    activePainTrackId: next.activePainTrackId,
  });
  writeSessionJson(LAST_TICKET_KEY, next.lastTicket);
  writeSessionJson(PORTAL_AUTH_KEY, next.portalAuth);
  listeners.forEach((fn) => fn());
}

export function useSessionStore(): PreviewState {
  const [snap, setSnap] = useState<PreviewState>(state);
  useEffect(() => {
    const onChange = () => setSnap(state);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);
  return snap;
}

export function saveOwnSessionTicket(record: BookingRecord, contactVerify?: string) {
  emit({
    ...state,
    lastTicket: record,
    portalAuth: {
      bookingNumber: record.bookingNumber,
      contactVerify: contactVerify || record.email,
    },
  });
}

export function savePortalAuth(creds: PortalAuthCredentials | null) {
  emit({
    ...state,
    portalAuth: creds,
  });
}

export function togglePreviewDrill(drillId: string) {
  const exists = state.completedDrills.includes(drillId);
  const completedDrills = exists
    ? state.completedDrills.filter((d) => d !== drillId)
    : [...state.completedDrills, drillId];
  emit({
    ...state,
    completedDrills,
  });
}

export function setPreviewPain(score: number, trackId?: "healthy" | "patellar" | "achilles") {
  const clamped = Math.min(10, Math.max(0, Math.round(score)));
  const resolvedTrack =
    trackId ??
    (clamped >= 3
      ? state.activePainTrackId === "achilles"
        ? "achilles"
        : "patellar"
      : "healthy");
  emit({
    ...state,
    morningPainScore: clamped,
    activePainTrackId: resolvedTrack,
  });
}
