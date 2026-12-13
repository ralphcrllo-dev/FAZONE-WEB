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
  | "PENDING_PAYMENT"
  | "PAID_CONFIRMED"
  | "CASH_HOLD"
  | "CHECKED_IN"
  | "CANCELLED"
  | "EXPIRED";

export interface PublicAthleteAccount {
  id: string;
  email: string;
  fullName: string;
  age: number;
  phone: string;
  guardianConsent: boolean;
  guardianName: string;
  guardianPhone: string;
  consentAcceptedAt: string | null;
  hasPaidAccess: boolean;
  paidProgramId: string | null;
  paidAt: string | null;
  pendingBookingNumber?: string | null;
  pendingPaymentRef?: string | null;
  pendingPaymentMethod?: PayMethodId | null;
  trainingState: Record<string, unknown>;
  recoveryState: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  account: PublicAthleteAccount | null;
  ok?: boolean;
  message?: string;
}

export interface BookingRecord {
  id: string;
  bookingNumber: string;
  accountId?: string | null;
  paymentReference: string;
  programId: ProgramId;
  programName: string;
  date: string;
  time: string;
  athleteName: string;
  age: number;
  guardianConsent: boolean;
  guardianName?: string;
  guardianPhone?: string;
  consentAcceptedAt?: string;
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
  coachVerified?: boolean;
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
  guardianName?: string;
  guardianPhone?: string;
  consentAcceptedAt?: string;
  phone: string;
  email: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  interest: string;
  message: string;
  createdAt: string;
  resolved: boolean;
}

export interface HealthResponse {
  ok: boolean;
  turnstileEnabled: boolean;
  paymentMode: "manual" | "paymongo";
  emailConfigured: boolean;
  portalAuthMode: "otp" | "credentials";
  programId: ProgramId;
  programPricePhp: number;
}

export interface BookingPassSummary {
  bookingNumber: string;
  programId: ProgramId;
  programName: string;
  date: string;
  time: string;
  coachId: CoachId;
  paymentMethod: PayMethodId;
  paymentReference: string;
  totalAmountPhp: number;
  status: BookingRecordStatus;
  athleteName: string;
  age: number;
  sport: string;
  takeoffStyle: string;
  sourceChannel: SourceChannelId;
  socialHandle: string;
  portalEntitled: boolean;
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
  hasMoreBookings?: boolean;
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

export async function fetchHealthStatus(): Promise<HealthResponse> {
  return apiJson<HealthResponse>("/api/health", { method: "GET" });
}

export async function authGetSession(): Promise<AuthSessionResponse> {
  return apiJson<AuthSessionResponse>("/api/auth", { method: "GET" });
}

export async function authPostAction<T = AuthSessionResponse>(payload: Record<string, unknown>): Promise<T> {
  return apiJson<T>("/api/auth", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createBookingOnServer(
  payload: Record<string, unknown>
): Promise<{ booking: BookingPassSummary; ticketToken?: string | null }> {
  return apiJson<{ booking: BookingPassSummary; ticketToken?: string | null }>("/api/bookings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createPaymongoCheckoutOnServer(payload: Record<string, unknown>): Promise<{
  booking: BookingPassSummary;
  ticketToken?: string | null;
  checkoutSessionId: string;
  checkoutUrl: string;
}> {
  return apiJson("/api/checkout", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchTicketStatus(
  bookingNumber: string,
  token: string
): Promise<{ pass: BookingPassSummary }> {
  const qs = new URLSearchParams({ bookingNumber });
  return apiJson<{ pass: BookingPassSummary }>(`/api/bookings?${qs.toString()}`, {
    method: "GET",
    headers: {
      "X-Ticket-Token": token,
    },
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

export async function portalApiCall<T = Record<string, unknown>>(payload: Record<string, unknown>): Promise<T> {
  return apiJson<T>("/api/portal", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function adminCheckSession(limit = 250, offset = 0): Promise<AdminSnapshotResponse> {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  return apiJson<AdminSnapshotResponse>(`/api/admin?${qs.toString()}`, { method: "GET" });
}

export async function adminPostAction(payload: Record<string, unknown>): Promise<AdminSnapshotResponse> {
  return apiJson<AdminSnapshotResponse>("/api/admin", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || "";
