import { useEffect, useState } from "react";
import type { BookingPassSummary } from "./lib/api";

// Privacy-safe client session store:
// Holds ONLY a scrubbed pass summary for `#/success` refresh continuity plus local preview toggles.
// Portal login sessions stay inside an HttpOnly signed cookie; zero phone/email/injury PII or credentials live in sessionStorage.

const LAST_TICKET_KEY = "fa_zone_last_ticket_v1";
const LEGACY_PORTAL_AUTH_KEY = "fa_zone_portal_auth_v1";
const PREVIEW_STATE_KEY = "fa_zone_preview_v1";

export interface PreviewState {
  completedDrills: string[];
  morningPainScore: number;
  activePainTrackId: "healthy" | "patellar" | "achilles";
  lastTicket: BookingPassSummary | null;
}

const DEFAULT_PREVIEW: PreviewState = {
  completedDrills: [],
  morningPainScore: 0,
  activePainTrackId: "healthy",
  lastTicket: null,
};

function sanitizePassForStorage(ticket: BookingPassSummary | null | undefined): BookingPassSummary | null {
  if (!ticket || !ticket.bookingNumber) return null;
  return {
    bookingNumber: ticket.bookingNumber,
    programId: ticket.programId,
    programName: ticket.programName,
    date: ticket.date,
    time: ticket.time,
    coachId: ticket.coachId,
    paymentMethod: ticket.paymentMethod,
    paymentReference: ticket.paymentReference,
    totalAmountPhp: ticket.totalAmountPhp,
    status: ticket.status,
    athleteName: ticket.athleteName,
    age: ticket.age,
    sport: ticket.sport,
    takeoffStyle: ticket.takeoffStyle,
    sourceChannel: ticket.sourceChannel,
    socialHandle: ticket.socialHandle,
    portalEntitled: Boolean(ticket.portalEntitled),
  };
}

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
  try {
    window.sessionStorage.removeItem(LEGACY_PORTAL_AUTH_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
  const savedPreview = readSessionJson<Partial<PreviewState>>(PREVIEW_STATE_KEY);
  const rawTicket = readSessionJson<BookingPassSummary>(LAST_TICKET_KEY);
  const lastTicket = sanitizePassForStorage(rawTicket);
  if (rawTicket && lastTicket) {
    writeSessionJson(LAST_TICKET_KEY, lastTicket);
  }
  return {
    completedDrills: Array.isArray(savedPreview?.completedDrills) ? savedPreview.completedDrills : [],
    morningPainScore: typeof savedPreview?.morningPainScore === "number" ? savedPreview.morningPainScore : 0,
    activePainTrackId:
      savedPreview?.activePainTrackId === "patellar" || savedPreview?.activePainTrackId === "achilles"
        ? savedPreview.activePainTrackId
        : "healthy",
    lastTicket,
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
  writeSessionJson(LAST_TICKET_KEY, sanitizePassForStorage(next.lastTicket));
  listeners.forEach((fn) => fn());
}

export function useSessionStore(): PreviewState {
  const [snap, setSnap] = useState(state);
  useEffect(() => {
    const sub = () => setSnap(state);
    listeners.add(sub);
    return () => {
      listeners.delete(sub);
    };
  }, []);
  return snap;
}

export function togglePreviewDrill(drillId: string) {
  const exists = state.completedDrills.includes(drillId);
  emit({
    ...state,
    completedDrills: exists
      ? state.completedDrills.filter((d) => d !== drillId)
      : [...state.completedDrills, drillId],
  });
}

export function setPreviewPain(score: number, trackId?: "healthy" | "patellar" | "achilles") {
  emit({
    ...state,
    morningPainScore: Math.max(0, Math.min(10, Math.round(score))),
    activePainTrackId: trackId ?? state.activePainTrackId,
  });
}

export function saveOwnSessionTicket(ticket: BookingPassSummary) {
  emit({
    ...state,
    lastTicket: sanitizePassForStorage(ticket),
  });
}

export function clearOwnSessionTicket() {
  emit({
    ...state,
    lastTicket: null,
  });
}
