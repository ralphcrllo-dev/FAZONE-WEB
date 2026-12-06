// Typed client bridge calling hardened Vercel `/api/*` endpoints.
// Zero raw database credentials live in the browser bundle.

import type {
  CoachId,
  PainTrackId,
  PayMethodId,
  ProgramId,
  SourceChannelId,
} from "../../shared/catalog";

export type BookingRecordStatus =
  | "PENDING_VERIFICATION"
  | "PAID_CONFIRMED"
  | "CASH_HOLD"
  | "CHECKED_IN"
  | "CANCELLED";

export interface BookingRecord {
  id: string;
  bookingNumber: string;
  paymentReference: string;
  programId: ProgramId;
  programName: string;
  date: string;
  time: string;
  athleteName: string;
  age: number;
  guardianConsent: boolean;
  sport: string;
  phone: string;
  email: string;
  heightCm: number;
  weightKg: number;
  standingReachCm: number;
  baselineVerticalIn: number;
  currentVerticalIn: number;
  rimStatus: string;
  takeoffStyle: string;
  injuryNotes: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  coachId: CoachId;
  paymentMethod: PayMethodId;
  baseAmountPhp: number;
  feeAmountPhp: number;
  totalAmountPhp: number;
  status: BookingRecordStatus;
  completedDrills: string[];
  activePainTrackId: PainTrackId;
  morningPainScore: number;
  createdAt: string;
}

export interface JumpLogRecord {
  id: string;
  bookingNumber: string;
  athleteName: string;
  weekLabel: string;
  recordedDate: string;
  standingReachCm: number;
  verticalInches: number;
  coachId: CoachId;
  coachNote: string;
}

export interface VideoSubmissionRecord {
  id: string;
  bookingNumber: string;
  athleteName: string;
  clipTitle: string;
  videoUrlOrNote: string;
  coachId: CoachId;
  coachFeedback: string;
  status: "REVIEWED" | "PENDING_REVIEW";
  submittedAt: string;
}

export interface InquiryRecord {
  id: string;
  name: string;
  age: string;
  phone: string;
  email: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  interest: string;
  message: string;
  createdAt: string;
  resolved: boolean;
}

export interface SlotAvailabilityResponse {
  closed: boolean;
  maxCapacity: number;
  slots: Record<string, { booked: number; remaining: number; blockedBy?: string }>;
}

export interface PortalDataResponse {
  booking: BookingRecord;
  jumpLogs: JumpLogRecord[];
  videoSubmissions: VideoSubmissionRecord[];
}

export interface CatalogSyncSummary {
  mode: "supabase" | "local_memory";
  status: "synced" | "skipped_local_memory" | "error";
  syncedCount: number;
  deactivatedIds: string[];
  lastSyncedAt: string | null;
  error?: string;
}

export interface AdminSnapshotResponse {
  authenticated: boolean;
  storageMode: "supabase" | "local_memory";
  catalogSync?: CatalogSyncSummary;
  bookings: BookingRecord[];
  jumpLogs: JumpLogRecord[];
  videoSubmissions: VideoSubmissionRecord[];
  inquiries: InquiryRecord[];
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const body = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) {
    throw new Error(body.error || `Request failed (${resp.status}).`);
  }
  return body;
}

export async function fetchPublicSlots(dateIso: string, programId: ProgramId): Promise<SlotAvailabilityResponse> {
  const qs = new URLSearchParams({ date: dateIso, programId });
  return apiJson<SlotAvailabilityResponse>(`/api/slots?${qs.toString()}`, { method: "GET" });
}

export async function createBookingOnServer(payload: Record<string, unknown>): Promise<{ booking: BookingRecord }> {
  return apiJson<{ booking: BookingRecord }>("/api/bookings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createInquiryOnServer(payload: Record<string, unknown>): Promise<{
  inquiry: {
    id: string;
    name: string;
    sourceChannel: SourceChannelId;
    interest: string;
    createdAt: string;
  };
}> {
  return apiJson("/api/inquiries", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function portalApiCall(payload: Record<string, unknown>): Promise<PortalDataResponse> {
  return apiJson<PortalDataResponse>("/api/portal", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function adminCheckSession(): Promise<AdminSnapshotResponse> {
  return apiJson<AdminSnapshotResponse>("/api/admin", { method: "GET" });
}

export async function adminPostAction(payload: Record<string, unknown>): Promise<AdminSnapshotResponse> {
  return apiJson<AdminSnapshotResponse>("/api/admin", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || "";
