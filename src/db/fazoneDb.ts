// Zero-dependency IndexedDB persistence layer for FA Zone Dual Online/Offline App
// Stores account verification metadata, multi-tier profiles, completed workouts,
// jump analyzer measurements, recovery check-ins, local camera clips, and sync queue.

import { VALID_EQUIPMENT_TRACKS, type AthleteTier, type EquipmentTrack, type JumpProtocol } from "../../shared/catalog";

export type WeightUnit = "kg" | "lb";
export type LengthUnit = "cm" | "in";

export type JointZoneId =
  | "knees"
  | "achilles"
  | "quads"
  | "hamstrings"
  | "hips"
  | "ankles"
  | "lower_back";

export interface CachedAccountSession {
  key: "account";
  accountId: string;
  email: string;
  fullName: string;
  age: number;
  hasPaidAccess: boolean;
  paidProgramId: string | null;
  paidAt: string | null;
  pendingBookingNumber: string | null;
  pendingPaymentRef: string | null;
  lastVerifiedAt: string;
}

export interface AppPreferencesRecord {
  key: "prefs";
  activeProfileId: string | null;
  weightUnit: WeightUnit;
  lengthUnit: LengthUnit;
  gameDayActive: boolean;
  gameDayDate: string | null;
  lastSyncedAt: string | null;
}

export interface OfflineSyncQueueRecord {
  key: "sync_queue";
  pendingCount: number;
  lastQueuedAt: string | null;
  dirtyTraining: boolean;
  dirtyRecovery: boolean;
}

export interface AthleteProfileLocal {
  id: string;
  accountId: string;
  fullName: string;
  age: number;
  heightCm: number;
  weightKg: number;
  standingReachCm: number;
  tier: AthleteTier;
  equipmentTrack: EquipmentTrack;
  currentWeek: 1 | 2 | 3 | 4;
  currentDay: 1 | 2 | 3 | 4 | 5;
  completedDayKeys: string[]; // e.g. "beginner-w1-d1"
  wakeTime: string; // HH:mm
  recallLevels: Record<string, 1 | 2 | 3>;
  customSwaps: Record<string, string>;
  updatedAt: string;
}

export interface LoggedSetEntry {
  setNumber: number;
  reps: number;
  loadKg: number;
  rpe: number;
}

export interface LoggedExerciseRecord {
  exerciseId: string;
  title: string;
  levelPerformed: 1 | 2 | 3;
  swappedFromId?: string | null;
  painSwapped?: boolean;
  sets: LoggedSetEntry[];
}

export interface WorkoutSessionRecord {
  id: string;
  profileId: string;
  manilaDate: string; // YYYY-MM-DD in Asia/Manila
  tier: AthleteTier;
  equipmentTrack: EquipmentTrack;
  week: 1 | 2 | 3 | 4;
  day: 1 | 2 | 3 | 4 | 5;
  dayTitle: string;
  durationSec: number;
  completedContacts: number;
  gameDayAdjusted: boolean;
  exercises: LoggedExerciseRecord[];
  completedAt: string;
  syncStatus: "pending" | "synced";
}

export type JumpSubProtocol =
  | "cmj"
  | "squat_jump"
  | "single_leg_left"
  | "single_leg_right"
  | "drop_rsi"
  | "repeat_rsi_10_5";

export type JumpSide = "bilateral" | "left" | "right";
export type RsiFormula = "ft_div_gct" | "jh_div_gct";

export interface JumpMeasurementRecord {
  id: string;
  profileId: string;
  manilaDate: string;
  protocol: JumpProtocol;
  boxHeightCm?: number | null;
  heightCm: number;
  heightIn: number;
  flightTimeSec: number;
  gctSec: number | null;
  rsi: number | null;
  peakPowerW: number | null;
  fps: number;
  clipId: string | null;
  note: string;
  createdAt: string;
  syncStatus: "pending" | "synced";
  subProtocol?: JumpSubProtocol;
  side?: JumpSide;
  rsiFormula?: RsiFormula;
  fastSscValid?: boolean;
  detectorModel?: string;
  confidence?: number;
}

export interface LiftVbtRepSummary {
  repNumber: number;
  meanVelMs: number;
  peakVelMs: number;
  romCm: number;
  eccSec?: number;
  pauseSec?: number;
  concSec?: number;
  velocityLossPct?: number;
}

export interface BarPathPoint {
  x: number;
  y: number;
  v: number;
}

export interface LiftVbtSessionRecord {
  id: string;
  profileId: string;
  manilaDate: string;
  exercise: string;
  loadKg: number;
  plateMm: number;
  repCount: number;
  bestMeanVelMs: number;
  avgMeanVelMs: number;
  peakVelMs: number;
  velocityLossPct: number;
  fatigueZone: string;
  avgRomCm: number;
  estimated1RmKg: number | null;
  reps: LiftVbtRepSummary[];
  barPathPreview: BarPathPoint[];
  detectorModel: string;
  createdAt: string;
  syncStatus: "pending" | "synced";
}

export interface SprintSplitSummary {
  distanceM: number;
  timeSec: number;
  speedMs: number;
}

export interface SprintSessionRecord {
  id: string;
  profileId: string;
  manilaDate: string;
  drill: string;
  distanceM: number;
  totalSec: number;
  peakSpeedMs: number;
  peakSpeedKmh: number;
  maxAccelMs2: number;
  cadenceSps: number;
  avgStrideLengthM: number;
  avgGctMs: number | null;
  gctLowConfidence?: boolean;
  splits: SprintSplitSummary[];
  detectorModel: string;
  createdAt: string;
  syncStatus: "pending" | "synced";
}

export type StackPlanCategory =
  | "strength_vbt"
  | "plyo_jump"
  | "sprint_speed"
  | "game_day"
  | "recovery";

export interface StackPlanCustomBlock {
  name: string;
  sets: number;
  reps: string;
  loadKg?: number;
  targetRpe?: number;
  targetVelMs?: number;
}

export interface StackPlanEntryRecord {
  id: string;
  profileId: string;
  manilaDate: string;
  category: StackPlanCategory;
  title: string;
  targetRpe: number | null;
  targetVelMs: number | null;
  targetZone: string | null;
  lowerBodyHeavy?: boolean;
  completed: boolean;
  notes: string;
  customBlocks: StackPlanCustomBlock[];
  updatedAt: string;
  syncStatus: "pending" | "synced";
}

export interface RecoveryCheckinRecord {
  id: string; // `${profileId}:${manilaDate}`
  profileId: string;
  manilaDate: string;
  sleepHours: number;
  sleepQuality: 1 | 2 | 3 | 4 | 5;
  hydrationLiters: number;
  sorenessMap: Record<JointZoneId, number>;
  readinessScore: number;
  tendonStatus: "green" | "amber" | "red";
  completedHabits: string[];
  updatedAt: string;
  syncStatus: "pending" | "synced";
}

export interface MediaBlobRecord {
  id: string;
  profileId: string;
  kind: "jump_clip" | "exercise_video";
  label: string;
  exerciseId?: string;
  mimeType: string;
  blob: Blob;
  createdAt: string;
}

export function getManilaDateKey(dateInput: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(dateInput);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function createDefaultSorenessMap(): Record<JointZoneId, number> {
  return {
    knees: 0,
    achilles: 0,
    quads: 0,
    hamstrings: 0,
    hips: 0,
    ankles: 0,
    lower_back: 0,
  };
}

const DB_NAME = "fazone-offline-db";
const DB_VERSION = 2;
const STORE_NAMES = [
  "app_session",
  "athlete_profiles",
  "workout_sessions",
  "jump_measurements",
  "lift_vbt_sessions",
  "sprint_sessions",
  "stack_plans",
  "recovery_checkins",
  "media_blobs",
] as const;
type StoreName = (typeof STORE_NAMES)[number];

// In-memory mirror when running outside browser IndexedDB (e.g. Node unit tests)
const memoryFallback = new Map<StoreName, Map<string, unknown>>(
  STORE_NAMES.map((name) => [name, new Map<string, unknown>()])
);

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!hasIndexedDb()) {
    return Promise.reject(new Error("IndexedDB unavailable"));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("app_session")) {
        db.createObjectStore("app_session", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("athlete_profiles")) {
        db.createObjectStore("athlete_profiles", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("workout_sessions")) {
        db.createObjectStore("workout_sessions", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("jump_measurements")) {
        db.createObjectStore("jump_measurements", { keyPath: "id" });
      }
      const ensureProfileStore = (name: "lift_vbt_sessions" | "sprint_sessions" | "stack_plans") => {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: "id" });
          store.createIndex("profileId", "profileId", { unique: false });
        } else if (req.transaction) {
          const store = req.transaction.objectStore(name);
          if (!store.indexNames.contains("profileId")) {
            store.createIndex("profileId", "profileId", { unique: false });
          }
        }
      };
      ensureProfileStore("lift_vbt_sessions");
      ensureProfileStore("sprint_sessions");
      ensureProfileStore("stack_plans");
      if (!db.objectStoreNames.contains("recovery_checkins")) {
        db.createObjectStore("recovery_checkins", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("media_blobs")) {
        db.createObjectStore("media_blobs", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error("Could not open IndexedDB"));
    };
  });
  return dbPromise;
}

async function idbGet<T>(storeName: StoreName, key: string): Promise<T | null> {
  if (!hasIndexedDb()) {
    return (memoryFallback.get(storeName)?.get(key) as T | undefined) ?? null;
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryFallback.get(storeName)?.values() ?? []) as T[];
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAllByProfile<T extends { profileId: string }>(
  storeName: "lift_vbt_sessions" | "sprint_sessions" | "stack_plans",
  profileId: string
): Promise<T[]> {
  if (!hasIndexedDb()) {
    return (Array.from(memoryFallback.get(storeName)?.values() ?? []) as T[]).filter(
      (item) => item.profileId === profileId
    );
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    if (typeof IDBKeyRange !== "undefined" && store.indexNames.contains("profileId")) {
      const idx = store.index("profileId");
      const req = idx.getAll(IDBKeyRange.only(profileId));
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error);
      return;
    }
    const req = store.getAll();
    req.onsuccess = () =>
      resolve(((req.result as T[]) ?? []).filter((item) => item.profileId === profileId));
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T extends Record<string, unknown>>(
  storeName: StoreName,
  value: T,
  keyField: "key" | "id" = "id"
): Promise<void> {
  if (!hasIndexedDb()) {
    const k = String(value[keyField]);
    memoryFallback.get(storeName)?.set(k, value);
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: StoreName, key: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFallback.get(storeName)?.delete(key);
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedAccountSession(): Promise<CachedAccountSession | null> {
  return idbGet<CachedAccountSession>("app_session", "account");
}

export async function saveCachedAccountSession(session: Omit<CachedAccountSession, "key">): Promise<CachedAccountSession> {
  const full: CachedAccountSession = { key: "account", ...session };
  await idbPut("app_session", full as unknown as Record<string, unknown>, "key");
  return full;
}

export async function clearCachedAccountSession(): Promise<void> {
  await idbDelete("app_session", "account");
}

export async function getAppPreferences(): Promise<AppPreferencesRecord> {
  const stored = await idbGet<AppPreferencesRecord>("app_session", "prefs");
  const today = getManilaDateKey();
  if (!stored) {
    return {
      key: "prefs",
      activeProfileId: null,
      weightUnit: "kg",
      lengthUnit: "cm",
      gameDayActive: false,
      gameDayDate: today,
      lastSyncedAt: null,
    };
  }
  // Reset gameDayActive automatically when crossing midnight in Asia/Manila
  const gameDayActive = stored.gameDayDate === today ? stored.gameDayActive : false;
  return {
    ...stored,
    gameDayActive,
    gameDayDate: stored.gameDayDate === today ? stored.gameDayDate : today,
  };
}

export async function saveAppPreferences(patch: Partial<Omit<AppPreferencesRecord, "key">>): Promise<AppPreferencesRecord> {
  const current = await getAppPreferences();
  const next: AppPreferencesRecord = { ...current, ...patch, key: "prefs" };
  await idbPut("app_session", next as unknown as Record<string, unknown>, "key");
  return next;
}

export async function getSyncQueueState(): Promise<OfflineSyncQueueRecord> {
  const existing = await idbGet<OfflineSyncQueueRecord>("app_session", "sync_queue");
  return (
    existing ?? {
      key: "sync_queue",
      pendingCount: 0,
      lastQueuedAt: null,
      dirtyTraining: false,
      dirtyRecovery: false,
    }
  );
}

async function markSyncQueueDirty(kind: "training" | "recovery"): Promise<void> {
  const current = await getSyncQueueState();
  const next: OfflineSyncQueueRecord = {
    key: "sync_queue",
    pendingCount: current.pendingCount + 1,
    lastQueuedAt: new Date().toISOString(),
    dirtyTraining: current.dirtyTraining || kind === "training",
    dirtyRecovery: current.dirtyRecovery || kind === "recovery",
  };
  await idbPut("app_session", next as unknown as Record<string, unknown>, "key");
}

export async function ensureAthleteProfileForAccount(account: {
  accountId: string;
  fullName: string;
  age: number;
  trainingState?: Record<string, unknown>;
}): Promise<AthleteProfileLocal> {
  const all = await idbGetAll<AthleteProfileLocal>("athlete_profiles");
  const existing = all.find((p) => p.accountId === account.accountId || p.id === `profile-${account.accountId}`);
  const remoteProfile =
    account.trainingState?.profile && typeof account.trainingState.profile === "object"
      ? (account.trainingState.profile as Partial<AthleteProfileLocal>)
      : null;

  if (existing) {
    if (remoteProfile?.updatedAt && Date.parse(remoteProfile.updatedAt) > Date.parse(existing.updatedAt)) {
      const merged: AthleteProfileLocal = { ...existing, ...remoteProfile, id: existing.id, accountId: account.accountId };
      await idbPut("athlete_profiles", merged as unknown as Record<string, unknown>, "id");
      return merged;
    }
    return existing;
  }

  const fresh: AthleteProfileLocal = {
    id: `profile-${account.accountId}`,
    accountId: account.accountId,
    fullName: remoteProfile?.fullName || account.fullName || "FA Zone Athlete",
    age: remoteProfile?.age ?? account.age ?? 18,
    heightCm: remoteProfile?.heightCm ?? 175,
    weightKg: remoteProfile?.weightKg ?? 68,
    standingReachCm: remoteProfile?.standingReachCm ?? 228,
    tier: remoteProfile?.tier ?? "beginner",
    equipmentTrack: remoteProfile?.equipmentTrack ?? "court_bodyweight",
    currentWeek: remoteProfile?.currentWeek ?? 1,
    currentDay: remoteProfile?.currentDay ?? 1,
    completedDayKeys: Array.isArray(remoteProfile?.completedDayKeys) ? remoteProfile.completedDayKeys : [],
    wakeTime: remoteProfile?.wakeTime ?? "06:30",
    recallLevels: remoteProfile?.recallLevels ?? {},
    customSwaps: remoteProfile?.customSwaps ?? {},
    updatedAt: remoteProfile?.updatedAt ?? new Date().toISOString(),
  };
  await idbPut("athlete_profiles", fresh as unknown as Record<string, unknown>, "id");
  await saveAppPreferences({ activeProfileId: fresh.id });
  return fresh;
}

export async function updateAthleteProfileLocal(
  id: string,
  patch: Partial<Omit<AthleteProfileLocal, "id" | "accountId">>
): Promise<AthleteProfileLocal | null> {
  const current = await idbGet<AthleteProfileLocal>("athlete_profiles", id);
  if (!current) return null;
  const next: AthleteProfileLocal = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  await idbPut("athlete_profiles", next as unknown as Record<string, unknown>, "id");
  await markSyncQueueDirty("training");
  return next;
}

export async function listWorkoutSessions(profileId: string): Promise<WorkoutSessionRecord[]> {
  const all = await idbGetAll<WorkoutSessionRecord>("workout_sessions");
  return all
    .filter((w) => w.profileId === profileId)
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
}

export async function saveWorkoutSessionLocal(
  session: Omit<WorkoutSessionRecord, "syncStatus" | "manilaDate"> & { manilaDate?: string }
): Promise<WorkoutSessionRecord> {
  const full: WorkoutSessionRecord = {
    ...session,
    manilaDate: session.manilaDate || getManilaDateKey(),
    syncStatus: "pending",
  };
  await idbPut("workout_sessions", full as unknown as Record<string, unknown>, "id");
  await markSyncQueueDirty("training");
  return full;
}

export async function listJumpMeasurements(profileId: string): Promise<JumpMeasurementRecord[]> {
  const all = await idbGetAll<JumpMeasurementRecord>("jump_measurements");
  return all
    .filter((j) => j.profileId === profileId)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export async function saveJumpMeasurementLocal(
  item: Omit<JumpMeasurementRecord, "syncStatus" | "manilaDate"> & { manilaDate?: string }
): Promise<JumpMeasurementRecord> {
  const full: JumpMeasurementRecord = {
    ...item,
    manilaDate: item.manilaDate || getManilaDateKey(),
    syncStatus: "pending",
  };
  await idbPut("jump_measurements", full as unknown as Record<string, unknown>, "id");
  await markSyncQueueDirty("training");
  return full;
}

export async function listLiftVbtSessions(profileId: string): Promise<LiftVbtSessionRecord[]> {
  const items = await idbGetAllByProfile<LiftVbtSessionRecord>("lift_vbt_sessions", profileId);
  return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function saveLiftVbtSessionLocal(
  entry: Omit<LiftVbtSessionRecord, "syncStatus" | "manilaDate"> & { manilaDate?: string }
): Promise<LiftVbtSessionRecord> {
  const full: LiftVbtSessionRecord = {
    ...entry,
    manilaDate: entry.manilaDate || getManilaDateKey(),
    syncStatus: "pending",
  };
  await idbPut("lift_vbt_sessions", full as unknown as Record<string, unknown>, "id");
  await markSyncQueueDirty("training");
  return full;
}

export async function deleteLiftVbtSessionLocal(id: string): Promise<void> {
  const existing = await idbGet<LiftVbtSessionRecord>("lift_vbt_sessions", id);
  if (!existing) return;
  await idbDelete("lift_vbt_sessions", id);
  await markSyncQueueDirty("training");
}

export async function listSprintSessions(profileId: string): Promise<SprintSessionRecord[]> {
  const items = await idbGetAllByProfile<SprintSessionRecord>("sprint_sessions", profileId);
  return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function saveSprintSessionLocal(
  entry: Omit<SprintSessionRecord, "syncStatus" | "manilaDate"> & { manilaDate?: string }
): Promise<SprintSessionRecord> {
  const full: SprintSessionRecord = {
    ...entry,
    manilaDate: entry.manilaDate || getManilaDateKey(),
    syncStatus: "pending",
  };
  await idbPut("sprint_sessions", full as unknown as Record<string, unknown>, "id");
  await markSyncQueueDirty("training");
  return full;
}

export async function deleteSprintSessionLocal(id: string): Promise<void> {
  const existing = await idbGet<SprintSessionRecord>("sprint_sessions", id);
  if (!existing) return;
  await idbDelete("sprint_sessions", id);
  await markSyncQueueDirty("training");
}

export async function listStackPlanEntries(profileId: string): Promise<StackPlanEntryRecord[]> {
  const items = await idbGetAllByProfile<StackPlanEntryRecord>("stack_plans", profileId);
  return items.sort(
    (a, b) => a.manilaDate.localeCompare(b.manilaDate) || Date.parse(a.updatedAt) - Date.parse(b.updatedAt)
  );
}

export async function saveStackPlanEntryLocal(
  entry: Omit<StackPlanEntryRecord, "syncStatus" | "manilaDate" | "updatedAt"> & {
    manilaDate?: string;
    updatedAt?: string;
  }
): Promise<StackPlanEntryRecord> {
  const full: StackPlanEntryRecord = {
    ...entry,
    manilaDate: entry.manilaDate || getManilaDateKey(),
    updatedAt: entry.updatedAt || new Date().toISOString(),
    syncStatus: "pending",
  };
  await idbPut("stack_plans", full as unknown as Record<string, unknown>, "id");
  await markSyncQueueDirty("training");
  return full;
}

export async function deleteStackPlanEntryLocal(id: string): Promise<void> {
  const existing = await idbGet<StackPlanEntryRecord>("stack_plans", id);
  if (!existing) return;
  await idbDelete("stack_plans", id);
  await markSyncQueueDirty("training");
}

export async function listRecoveryCheckins(profileId: string): Promise<RecoveryCheckinRecord[]> {
  const all = await idbGetAll<RecoveryCheckinRecord>("recovery_checkins");
  return all
    .filter((r) => r.profileId === profileId)
    .sort((a, b) => a.manilaDate.localeCompare(b.manilaDate));
}

export async function getTodayRecoveryCheckin(profileId: string): Promise<RecoveryCheckinRecord> {
  const today = getManilaDateKey();
  const id = `${profileId}:${today}`;
  const existing = await idbGet<RecoveryCheckinRecord>("recovery_checkins", id);
  if (existing) return existing;
  return {
    id,
    profileId,
    manilaDate: today,
    sleepHours: 8,
    sleepQuality: 4,
    hydrationLiters: 2.8,
    sorenessMap: createDefaultSorenessMap(),
    readinessScore: 88,
    tendonStatus: "green",
    completedHabits: [],
    updatedAt: new Date().toISOString(),
    syncStatus: "synced",
  };
}

export async function saveRecoveryCheckinLocal(
  item: Omit<RecoveryCheckinRecord, "id" | "manilaDate" | "syncStatus" | "updatedAt"> & { manilaDate?: string }
): Promise<RecoveryCheckinRecord> {
  const manilaDate = item.manilaDate || getManilaDateKey();
  const full: RecoveryCheckinRecord = {
    ...item,
    id: `${item.profileId}:${manilaDate}`,
    manilaDate,
    updatedAt: new Date().toISOString(),
    syncStatus: "pending",
  };
  await idbPut("recovery_checkins", full as unknown as Record<string, unknown>, "id");
  await markSyncQueueDirty("recovery");
  return full;
}

export async function saveMediaBlobLocal(item: MediaBlobRecord): Promise<void> {
  await idbPut("media_blobs", item as unknown as Record<string, unknown>, "id");
}

export async function listMediaBlobs(profileId: string): Promise<MediaBlobRecord[]> {
  const all = await idbGetAll<MediaBlobRecord>("media_blobs");
  return all
    .filter((m) => m.profileId === profileId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function getMediaBlobById(id: string): Promise<MediaBlobRecord | null> {
  return idbGet<MediaBlobRecord>("media_blobs", id);
}

export async function deleteMediaBlobById(id: string): Promise<void> {
  await idbDelete("media_blobs", id);
}

const VALID_JUMP_SUB_PROTOCOLS = new Set<JumpSubProtocol>([
  "cmj",
  "squat_jump",
  "single_leg_left",
  "single_leg_right",
  "drop_rsi",
  "repeat_rsi_10_5",
]);
const VALID_JUMP_SIDES = new Set<JumpSide>(["bilateral", "left", "right"]);
const VALID_RSI_FORMULAS = new Set<RsiFormula>(["ft_div_gct", "jh_div_gct"]);
const VALID_STACK_CATEGORIES = new Set<StackPlanCategory>([
  "strength_vbt",
  "plyo_jump",
  "sprint_speed",
  "game_day",
  "recovery",
]);
const MANILA_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function cleanStr(v: unknown, maxLen: number): string {
  if (typeof v !== "string") return "";
  return v.trim().slice(0, maxLen);
}

function cleanId(v: unknown, maxLen = 80): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (!trimmed || trimmed.length > maxLen || CONTROL_CHAR_RE.test(trimmed)) return null;
  return trimmed;
}

function cleanManilaDate(v: unknown): string | null {
  return typeof v === "string" && MANILA_DATE_RE.test(v) ? v : null;
}

function cleanIsoTimestamp(v: unknown, fallback: string): string {
  if (typeof v !== "string" || v.length > 40) return fallback;
  return Number.isFinite(Date.parse(v)) ? v : fallback;
}

function cleanFiniteNum(v: unknown, min: number, max: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) return null;
  return v;
}

function roundNum(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

function isRemoteNewer(remoteIso: string, localIso: string): boolean {
  const remoteMs = Date.parse(remoteIso);
  if (!Number.isFinite(remoteMs)) return false;
  const localMs = Date.parse(localIso);
  if (!Number.isFinite(localMs)) return true;
  return remoteMs > localMs;
}

function sanitizeJumpOptionalFields(raw: Record<string, unknown>): Pick<
  JumpMeasurementRecord,
  "subProtocol" | "side" | "rsiFormula" | "fastSscValid" | "detectorModel" | "confidence"
> {
  const out: Pick<
    JumpMeasurementRecord,
    "subProtocol" | "side" | "rsiFormula" | "fastSscValid" | "detectorModel" | "confidence"
  > = {};
  if (typeof raw.subProtocol === "string" && VALID_JUMP_SUB_PROTOCOLS.has(raw.subProtocol as JumpSubProtocol)) {
    out.subProtocol = raw.subProtocol as JumpSubProtocol;
  }
  if (typeof raw.side === "string" && VALID_JUMP_SIDES.has(raw.side as JumpSide)) {
    out.side = raw.side as JumpSide;
  }
  if (typeof raw.rsiFormula === "string" && VALID_RSI_FORMULAS.has(raw.rsiFormula as RsiFormula)) {
    out.rsiFormula = raw.rsiFormula as RsiFormula;
  }
  if (typeof raw.fastSscValid === "boolean") {
    out.fastSscValid = raw.fastSscValid;
  }
  const detectorModel = cleanStr(raw.detectorModel, 60);
  if (detectorModel) {
    out.detectorModel = detectorModel;
  }
  const confidence = cleanFiniteNum(raw.confidence, 0, 1);
  if (confidence !== null) {
    out.confidence = roundNum(confidence, 3);
  }
  return out;
}

function sanitizeLiftVbtRep(raw: unknown): LiftVbtRepSummary | null {
  if (!isPlainObject(raw)) return null;
  const repNumber = cleanFiniteNum(raw.repNumber, 1, 100);
  const meanVelMs = cleanFiniteNum(raw.meanVelMs, 0, 5);
  const peakVelMs = cleanFiniteNum(raw.peakVelMs, 0, 8);
  const romCm = cleanFiniteNum(raw.romCm, 0, 200);
  if (repNumber === null || meanVelMs === null || peakVelMs === null || romCm === null) return null;
  const rep: LiftVbtRepSummary = {
    repNumber: Math.round(repNumber),
    meanVelMs,
    peakVelMs,
    romCm,
  };
  const eccSec = cleanFiniteNum(raw.eccSec, 0, 60);
  const pauseSec = cleanFiniteNum(raw.pauseSec, 0, 60);
  const concSec = cleanFiniteNum(raw.concSec, 0, 60);
  const velocityLossPct = cleanFiniteNum(raw.velocityLossPct, 0, 100);
  if (eccSec !== null) rep.eccSec = eccSec;
  if (pauseSec !== null) rep.pauseSec = pauseSec;
  if (concSec !== null) rep.concSec = concSec;
  if (velocityLossPct !== null) rep.velocityLossPct = velocityLossPct;
  return rep;
}

function sanitizeLiftVbtSession(
  raw: unknown,
  profileId: string,
  syncStatus: "pending" | "synced"
): LiftVbtSessionRecord | null {
  if (!isPlainObject(raw)) return null;
  const id = cleanId(raw.id);
  const manilaDate = cleanManilaDate(raw.manilaDate);
  const exercise = cleanStr(raw.exercise, 80);
  const loadKg = cleanFiniteNum(raw.loadKg, 0, 600);
  const plateMm = cleanFiniteNum(raw.plateMm, 100, 600);
  const repCount = cleanFiniteNum(raw.repCount, 0, 100);
  const bestMeanVelMs = cleanFiniteNum(raw.bestMeanVelMs, 0, 5);
  const avgMeanVelMs = cleanFiniteNum(raw.avgMeanVelMs, 0, 5);
  const peakVelMs = cleanFiniteNum(raw.peakVelMs, 0, 8);
  const velocityLossPct = cleanFiniteNum(raw.velocityLossPct, 0, 100);
  const avgRomCm = cleanFiniteNum(raw.avgRomCm, 0, 200);
  if (
    !id ||
    !manilaDate ||
    !exercise ||
    loadKg === null ||
    plateMm === null ||
    repCount === null ||
    bestMeanVelMs === null ||
    avgMeanVelMs === null ||
    peakVelMs === null ||
    velocityLossPct === null ||
    avgRomCm === null
  ) {
    return null;
  }
  const estimated1RmKg =
    raw.estimated1RmKg === null || raw.estimated1RmKg === undefined
      ? null
      : cleanFiniteNum(raw.estimated1RmKg, 0, 800);
  const reps = Array.isArray(raw.reps)
    ? raw.reps
        .slice(0, 50)
        .map(sanitizeLiftVbtRep)
        .filter((r): r is LiftVbtRepSummary => r !== null)
    : [];
  const barPathPreview: BarPathPoint[] = Array.isArray(raw.barPathPreview)
    ? raw.barPathPreview
        .slice(0, 120)
        .map((pt) => {
          if (!isPlainObject(pt)) return null;
          const x = cleanFiniteNum(pt.x, -10000, 10000);
          const y = cleanFiniteNum(pt.y, -10000, 10000);
          const v = cleanFiniteNum(pt.v, -10, 10);
          return x !== null && y !== null && v !== null ? { x, y, v } : null;
        })
        .filter((p): p is BarPathPoint => p !== null)
    : [];
  return {
    id,
    profileId,
    manilaDate,
    exercise,
    loadKg,
    plateMm: Math.round(plateMm),
    repCount: Math.round(repCount),
    bestMeanVelMs,
    avgMeanVelMs,
    peakVelMs,
    velocityLossPct,
    fatigueZone: cleanStr(raw.fatigueZone, 40) || "unclassified",
    avgRomCm,
    estimated1RmKg,
    reps,
    barPathPreview,
    detectorModel: cleanStr(raw.detectorModel, 60) || "tier0",
    createdAt: cleanIsoTimestamp(raw.createdAt, new Date().toISOString()),
    syncStatus,
  };
}

function sanitizeSprintSplit(raw: unknown): SprintSplitSummary | null {
  if (!isPlainObject(raw)) return null;
  const distanceM = cleanFiniteNum(raw.distanceM, 0.1, 500);
  const timeSec = cleanFiniteNum(raw.timeSec, 0.01, 300);
  const speedMs = cleanFiniteNum(raw.speedMs, 0, 16);
  if (distanceM === null || timeSec === null || speedMs === null) return null;
  return { distanceM, timeSec, speedMs };
}

function sanitizeSprintSession(
  raw: unknown,
  profileId: string,
  syncStatus: "pending" | "synced"
): SprintSessionRecord | null {
  if (!isPlainObject(raw)) return null;
  const id = cleanId(raw.id);
  const manilaDate = cleanManilaDate(raw.manilaDate);
  const drill = cleanStr(raw.drill, 80);
  const distanceM = cleanFiniteNum(raw.distanceM, 0.1, 500);
  const totalSec = cleanFiniteNum(raw.totalSec, 0.01, 300);
  const peakSpeedMs = cleanFiniteNum(raw.peakSpeedMs, 0, 16);
  const peakSpeedKmh = cleanFiniteNum(raw.peakSpeedKmh, 0, 60);
  const maxAccelMs2 = cleanFiniteNum(raw.maxAccelMs2, 0, 25);
  const cadenceSps = cleanFiniteNum(raw.cadenceSps, 0, 10);
  const avgStrideLengthM = cleanFiniteNum(raw.avgStrideLengthM, 0, 10);
  if (
    !id ||
    !manilaDate ||
    !drill ||
    distanceM === null ||
    totalSec === null ||
    peakSpeedMs === null ||
    peakSpeedKmh === null ||
    maxAccelMs2 === null ||
    cadenceSps === null ||
    avgStrideLengthM === null
  ) {
    return null;
  }
  const avgGctMs =
    raw.avgGctMs === null || raw.avgGctMs === undefined ? null : cleanFiniteNum(raw.avgGctMs, 20, 1000);
  const splits = Array.isArray(raw.splits)
    ? raw.splits
        .slice(0, 30)
        .map(sanitizeSprintSplit)
        .filter((s): s is SprintSplitSummary => s !== null)
    : [];
  const rec: SprintSessionRecord = {
    id,
    profileId,
    manilaDate,
    drill,
    distanceM,
    totalSec,
    peakSpeedMs,
    peakSpeedKmh,
    maxAccelMs2,
    cadenceSps,
    avgStrideLengthM,
    avgGctMs,
    splits,
    detectorModel: cleanStr(raw.detectorModel, 60) || "tier0",
    createdAt: cleanIsoTimestamp(raw.createdAt, new Date().toISOString()),
    syncStatus,
  };
  if (typeof raw.gctLowConfidence === "boolean") {
    rec.gctLowConfidence = raw.gctLowConfidence;
  }
  return rec;
}

function sanitizeStackPlanBlock(raw: unknown): StackPlanCustomBlock | null {
  if (!isPlainObject(raw)) return null;
  const name = cleanStr(raw.name, 80);
  const sets = cleanFiniteNum(raw.sets, 1, 30);
  const reps = cleanStr(raw.reps, 40);
  if (!name || sets === null || !reps) return null;
  const block: StackPlanCustomBlock = { name, sets: Math.round(sets), reps };
  const loadKg = cleanFiniteNum(raw.loadKg, 0, 600);
  const targetRpe = cleanFiniteNum(raw.targetRpe, 1, 10);
  const targetVelMs = cleanFiniteNum(raw.targetVelMs, 0.05, 5);
  if (loadKg !== null) block.loadKg = loadKg;
  if (targetRpe !== null) block.targetRpe = targetRpe;
  if (targetVelMs !== null) block.targetVelMs = targetVelMs;
  return block;
}

function sanitizeStackPlanEntry(
  raw: unknown,
  profileId: string,
  syncStatus: "pending" | "synced"
): StackPlanEntryRecord | null {
  if (!isPlainObject(raw)) return null;
  const id = cleanId(raw.id);
  const manilaDate = cleanManilaDate(raw.manilaDate);
  const title = cleanStr(raw.title, 100);
  if (
    !id ||
    !manilaDate ||
    !title ||
    typeof raw.category !== "string" ||
    !VALID_STACK_CATEGORIES.has(raw.category as StackPlanCategory)
  ) {
    return null;
  }
  const targetRpe =
    raw.targetRpe === null || raw.targetRpe === undefined ? null : cleanFiniteNum(raw.targetRpe, 1, 10);
  const targetVelMs =
    raw.targetVelMs === null || raw.targetVelMs === undefined
      ? null
      : cleanFiniteNum(raw.targetVelMs, 0.05, 5);
  const targetZoneRaw =
    raw.targetZone === null || raw.targetZone === undefined ? null : cleanStr(raw.targetZone, 40) || null;
  const customBlocks = Array.isArray(raw.customBlocks)
    ? raw.customBlocks
        .slice(0, 20)
        .map(sanitizeStackPlanBlock)
        .filter((b): b is StackPlanCustomBlock => b !== null)
    : [];
  const rec: StackPlanEntryRecord = {
    id,
    profileId,
    manilaDate,
    category: raw.category as StackPlanCategory,
    title,
    targetRpe,
    targetVelMs,
    targetZone: targetZoneRaw,
    completed: Boolean(raw.completed),
    notes: cleanStr(raw.notes, 500),
    customBlocks,
    updatedAt: cleanIsoTimestamp(raw.updatedAt, new Date().toISOString()),
    syncStatus,
  };
  if (typeof raw.lowerBodyHeavy === "boolean") {
    rec.lowerBodyHeavy = raw.lowerBodyHeavy;
  }
  return rec;
}

export async function hydrateFromRemoteAccount(
  profileId: string,
  account: {
    trainingState?: Record<string, unknown>;
    recoveryState?: Record<string, unknown>;
  }
): Promise<void> {
  const ts = account.trainingState ?? {};
  if (Array.isArray(ts.workouts)) {
    const existing = new Set((await listWorkoutSessions(profileId)).map((w) => w.id));
    for (const w of ts.workouts as WorkoutSessionRecord[]) {
      if (w && typeof w.id === "string" && !existing.has(w.id)) {
        await idbPut("workout_sessions", { ...w, profileId, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
      }
    }
  }
  if (Array.isArray(ts.jumps)) {
    const existing = new Set((await listJumpMeasurements(profileId)).map((j) => j.id));
    for (const j of ts.jumps as JumpMeasurementRecord[]) {
      if (j && typeof j.id === "string" && !existing.has(j.id)) {
        await idbPut("jump_measurements", { ...j, profileId, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
      }
    }
  }
  if (Array.isArray(ts.liftVbtSessions)) {
    const localMap = new Map((await listLiftVbtSessions(profileId)).map((l) => [l.id, l]));
    for (const raw of ts.liftVbtSessions) {
      const sanitized = sanitizeLiftVbtSession(raw, profileId, "synced");
      if (!sanitized) continue;
      const local = localMap.get(sanitized.id);
      if (local?.syncStatus === "pending") continue;
      if (!local || isRemoteNewer(sanitized.createdAt, local.createdAt)) {
        const merged: LiftVbtSessionRecord =
          local && local.barPathPreview.length > 0 && sanitized.barPathPreview.length === 0
            ? { ...sanitized, barPathPreview: local.barPathPreview }
            : sanitized;
        await idbPut("lift_vbt_sessions", merged as unknown as Record<string, unknown>, "id");
      }
    }
  }
  if (Array.isArray(ts.sprintSessions)) {
    const localMap = new Map((await listSprintSessions(profileId)).map((s) => [s.id, s]));
    for (const raw of ts.sprintSessions) {
      const sanitized = sanitizeSprintSession(raw, profileId, "synced");
      if (!sanitized) continue;
      const local = localMap.get(sanitized.id);
      if (local?.syncStatus === "pending") continue;
      if (!local || isRemoteNewer(sanitized.createdAt, local.createdAt)) {
        await idbPut("sprint_sessions", sanitized as unknown as Record<string, unknown>, "id");
      }
    }
  }
  if (Array.isArray(ts.stackPlans)) {
    const localMap = new Map((await listStackPlanEntries(profileId)).map((p) => [p.id, p]));
    for (const raw of ts.stackPlans) {
      const sanitized = sanitizeStackPlanEntry(raw, profileId, "synced");
      if (!sanitized) continue;
      const local = localMap.get(sanitized.id);
      if (local?.syncStatus === "pending") continue;
      if (!local || isRemoteNewer(sanitized.updatedAt, local.updatedAt)) {
        await idbPut("stack_plans", sanitized as unknown as Record<string, unknown>, "id");
      }
    }
  }
  const rs = account.recoveryState ?? {};
  if (Array.isArray(rs.checkins)) {
    const localMap = new Map((await listRecoveryCheckins(profileId)).map((c) => [c.id, c]));
    for (const c of rs.checkins as RecoveryCheckinRecord[]) {
      if (c && typeof c.manilaDate === "string") {
        const local = localMap.get(`${profileId}:${c.manilaDate}`);
        if (!local || Date.parse(c.updatedAt) > Date.parse(local.updatedAt)) {
          await idbPut(
            "recovery_checkins",
            { ...c, id: `${profileId}:${c.manilaDate}`, profileId, syncStatus: "synced" } as unknown as Record<string, unknown>,
            "id"
          );
        }
      }
    }
  }
}

const MAX_SYNC_SEGMENT_BYTES = 20 * 1024;
const HARD_SYNC_LIMIT_BYTES = 24 * 1024;

function serializedSize(obj: unknown): number {
  const json = JSON.stringify(obj);
  if (typeof TextEncoder !== "undefined") {
    return Math.max(json.length, new TextEncoder().encode(json).byteLength);
  }
  return json.length;
}

function compactProfileForSync(
  profile: AthleteProfileLocal | null | undefined,
  compactLevel: 0 | 1 | 2 = 0
): AthleteProfileLocal | null | undefined {
  if (!profile) return profile;
  const maxDayKeys = compactLevel === 0 ? 200 : compactLevel === 1 ? 40 : 0;
  return {
    id: cleanStr(profile.id, 80),
    accountId: cleanStr(profile.accountId, 80),
    fullName: cleanStr(profile.fullName, compactLevel === 2 ? 40 : 80),
    age: profile.age,
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    standingReachCm: profile.standingReachCm,
    tier: profile.tier,
    equipmentTrack: profile.equipmentTrack,
    currentWeek: profile.currentWeek,
    currentDay: profile.currentDay,
    completedDayKeys:
      maxDayKeys > 0 && Array.isArray(profile.completedDayKeys)
        ? profile.completedDayKeys.slice(-maxDayKeys)
        : [],
    wakeTime: cleanStr(profile.wakeTime, 10),
    recallLevels: compactLevel === 2 ? {} : profile.recallLevels ?? {},
    customSwaps: compactLevel === 2 ? {} : profile.customSwaps ?? {},
    updatedAt: cleanStr(profile.updatedAt, 40),
  };
}

function compactWorkoutForSync(w: WorkoutSessionRecord, includeExercises = true): WorkoutSessionRecord {
  return {
    id: w.id,
    profileId: w.profileId,
    manilaDate: w.manilaDate,
    tier: w.tier,
    equipmentTrack: w.equipmentTrack,
    week: w.week,
    day: w.day,
    dayTitle: cleanStr(w.dayTitle, 80),
    durationSec: w.durationSec,
    completedContacts: w.completedContacts,
    gameDayAdjusted: Boolean(w.gameDayAdjusted),
    exercises: includeExercises
      ? (w.exercises ?? []).slice(0, 14).map((ex) => ({
          exerciseId: cleanStr(ex.exerciseId, 48),
          title: cleanStr(ex.title, 60),
          levelPerformed: ex.levelPerformed,
          ...(ex.swappedFromId !== undefined ? { swappedFromId: ex.swappedFromId } : {}),
          ...(ex.painSwapped !== undefined ? { painSwapped: ex.painSwapped } : {}),
          sets: Array.isArray(ex.sets)
            ? ex.sets.slice(0, 12).map((s) => ({
                setNumber: s.setNumber,
                reps: s.reps,
                loadKg: s.loadKg,
                rpe: s.rpe,
              }))
            : [],
        }))
      : [],
    completedAt: w.completedAt,
    syncStatus: "synced",
  };
}

function compactJumpForSync(j: JumpMeasurementRecord, includeNote = true): JumpMeasurementRecord {
  const out: JumpMeasurementRecord = {
    id: j.id,
    profileId: j.profileId,
    manilaDate: j.manilaDate,
    protocol: j.protocol,
    ...(j.boxHeightCm !== undefined ? { boxHeightCm: j.boxHeightCm } : {}),
    heightCm: roundNum(j.heightCm, 2),
    heightIn: roundNum(j.heightIn, 2),
    flightTimeSec: roundNum(j.flightTimeSec, 4),
    gctSec: j.gctSec === null ? null : roundNum(j.gctSec, 4),
    rsi: j.rsi === null ? null : roundNum(j.rsi, 3),
    peakPowerW: j.peakPowerW === null ? null : Math.round(j.peakPowerW),
    fps: j.fps,
    clipId: j.clipId,
    note: includeNote ? cleanStr(j.note, 120) : "",
    createdAt: j.createdAt,
    syncStatus: "synced",
  };
  if (j.subProtocol !== undefined) out.subProtocol = j.subProtocol;
  if (j.side !== undefined) out.side = j.side;
  if (j.rsiFormula !== undefined) out.rsiFormula = j.rsiFormula;
  if (j.fastSscValid !== undefined) out.fastSscValid = j.fastSscValid;
  if (j.detectorModel !== undefined) out.detectorModel = cleanStr(j.detectorModel, 60);
  if (j.confidence !== undefined && Number.isFinite(j.confidence)) out.confidence = roundNum(j.confidence, 3);
  return out;
}

// Remote sync strictly omits barPathPreview point arrays and whitelists fields
// so no client-only config or Roboflow API key can ever enter remote payloads.
function compactLiftVbtForSync(l: LiftVbtSessionRecord, includeReps: boolean): Omit<LiftVbtSessionRecord, "barPathPreview"> {
  return {
    id: cleanStr(l.id, 80),
    profileId: cleanStr(l.profileId, 80),
    manilaDate: cleanStr(l.manilaDate, 10),
    exercise: cleanStr(l.exercise, 80),
    loadKg: roundNum(l.loadKg, 2),
    plateMm: Math.round(l.plateMm),
    repCount: Math.round(l.repCount),
    bestMeanVelMs: roundNum(l.bestMeanVelMs, 3),
    avgMeanVelMs: roundNum(l.avgMeanVelMs, 3),
    peakVelMs: roundNum(l.peakVelMs, 3),
    velocityLossPct: roundNum(l.velocityLossPct, 1),
    fatigueZone: cleanStr(l.fatigueZone, 40),
    avgRomCm: roundNum(l.avgRomCm, 1),
    estimated1RmKg: l.estimated1RmKg === null ? null : roundNum(l.estimated1RmKg, 1),
    reps: includeReps
      ? (l.reps ?? []).slice(0, 12).map((r) => ({
          repNumber: Math.round(r.repNumber),
          meanVelMs: roundNum(r.meanVelMs, 3),
          peakVelMs: roundNum(r.peakVelMs, 3),
          romCm: roundNum(r.romCm, 1),
          ...(r.eccSec !== undefined ? { eccSec: roundNum(r.eccSec, 2) } : {}),
          ...(r.pauseSec !== undefined ? { pauseSec: roundNum(r.pauseSec, 2) } : {}),
          ...(r.concSec !== undefined ? { concSec: roundNum(r.concSec, 2) } : {}),
          ...(r.velocityLossPct !== undefined ? { velocityLossPct: roundNum(r.velocityLossPct, 1) } : {}),
        }))
      : [],
    detectorModel: cleanStr(l.detectorModel, 60),
    createdAt: cleanStr(l.createdAt, 40),
    syncStatus: "synced",
  };
}

function compactSprintForSync(s: SprintSessionRecord, includeSplits: boolean): SprintSessionRecord {
  const out: SprintSessionRecord = {
    id: cleanStr(s.id, 80),
    profileId: cleanStr(s.profileId, 80),
    manilaDate: cleanStr(s.manilaDate, 10),
    drill: cleanStr(s.drill, 80),
    distanceM: roundNum(s.distanceM, 2),
    totalSec: roundNum(s.totalSec, 3),
    peakSpeedMs: roundNum(s.peakSpeedMs, 2),
    peakSpeedKmh: roundNum(s.peakSpeedKmh, 2),
    maxAccelMs2: roundNum(s.maxAccelMs2, 2),
    cadenceSps: roundNum(s.cadenceSps, 2),
    avgStrideLengthM: roundNum(s.avgStrideLengthM, 2),
    avgGctMs: s.avgGctMs === null ? null : roundNum(s.avgGctMs, 1),
    splits: includeSplits
      ? (s.splits ?? []).slice(0, 10).map((sp) => ({
          distanceM: roundNum(sp.distanceM, 2),
          timeSec: roundNum(sp.timeSec, 3),
          speedMs: roundNum(sp.speedMs, 2),
        }))
      : [],
    detectorModel: cleanStr(s.detectorModel, 60),
    createdAt: cleanStr(s.createdAt, 40),
    syncStatus: "synced",
  };
  if (s.gctLowConfidence !== undefined) out.gctLowConfidence = s.gctLowConfidence;
  return out;
}

function compactStackPlanForSync(
  p: StackPlanEntryRecord,
  includeBlocks: boolean,
  includeNotes: boolean
): StackPlanEntryRecord {
  const out: StackPlanEntryRecord = {
    id: cleanStr(p.id, 80),
    profileId: cleanStr(p.profileId, 80),
    manilaDate: cleanStr(p.manilaDate, 10),
    category: p.category,
    title: cleanStr(p.title, 80),
    targetRpe: p.targetRpe === null ? null : roundNum(p.targetRpe, 1),
    targetVelMs: p.targetVelMs === null ? null : roundNum(p.targetVelMs, 3),
    targetZone: p.targetZone === null ? null : cleanStr(p.targetZone, 40),
    completed: Boolean(p.completed),
    notes: includeNotes ? cleanStr(p.notes, 120) : "",
    customBlocks: includeBlocks
      ? (p.customBlocks ?? []).slice(0, 8).map((b) => ({
          name: cleanStr(b.name, 60),
          sets: Math.round(b.sets),
          reps: cleanStr(b.reps, 32),
          ...(b.loadKg !== undefined ? { loadKg: roundNum(b.loadKg, 2) } : {}),
          ...(b.targetRpe !== undefined ? { targetRpe: roundNum(b.targetRpe, 1) } : {}),
          ...(b.targetVelMs !== undefined ? { targetVelMs: roundNum(b.targetVelMs, 3) } : {}),
        }))
      : [],
    updatedAt: cleanStr(p.updatedAt, 40),
    syncStatus: "synced",
  };
  if (p.lowerBodyHeavy !== undefined) out.lowerBodyHeavy = p.lowerBodyHeavy;
  return out;
}

function compactCheckinForSync(c: RecoveryCheckinRecord): RecoveryCheckinRecord {
  return {
    id: cleanStr(c.id, 100),
    profileId: cleanStr(c.profileId, 80),
    manilaDate: cleanStr(c.manilaDate, 10),
    sleepHours: c.sleepHours,
    sleepQuality: c.sleepQuality,
    hydrationLiters: c.hydrationLiters,
    sorenessMap: c.sorenessMap,
    readinessScore: c.readinessScore,
    tendonStatus: c.tendonStatus,
    completedHabits: Array.isArray(c.completedHabits) ? c.completedHabits.slice(0, 30) : [],
    updatedAt: cleanStr(c.updatedAt, 40),
    syncStatus: "synced",
  };
}

export interface BuildBoundedSyncExtras {
  liftVbtSessions?: LiftVbtSessionRecord[];
  sprintSessions?: SprintSessionRecord[];
  stackPlans?: StackPlanEntryRecord[];
}

export function buildBoundedSyncPayload(
  profile: AthleteProfileLocal | null | undefined,
  workouts: WorkoutSessionRecord[],
  jumps: JumpMeasurementRecord[],
  checkins: RecoveryCheckinRecord[],
  extras?: BuildBoundedSyncExtras
): {
  trainingState: Record<string, unknown>;
  recoveryState: Record<string, unknown>;
} {
  const sortedWorkouts = [...workouts].sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  const sortedJumps = [...jumps].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const sortedLifts = [...(extras?.liftVbtSessions ?? [])].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  const sortedSprints = [...(extras?.sprintSessions ?? [])].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  const sortedStackPlans = [...(extras?.stackPlans ?? [])].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );

  let workoutLimit = Math.min(20, sortedWorkouts.length);
  let jumpLimit = Math.min(25, sortedJumps.length);
  let liftLimit = Math.min(15, sortedLifts.length);
  let sprintLimit = Math.min(12, sortedSprints.length);
  let stackPlanLimit = Math.min(20, sortedStackPlans.length);
  let includeExercises = true;
  let includeReps = true;
  let includeSplits = true;
  let includeBlocks = true;
  let includeNotes = true;
  let profileCompactLevel: 0 | 1 | 2 = 0;

  const buildTrainingState = (): Record<string, unknown> => {
    const state: Record<string, unknown> = {
      profile: compactProfileForSync(profile, profileCompactLevel),
      workouts: sortedWorkouts.slice(0, workoutLimit).map((w) => compactWorkoutForSync(w, includeExercises)),
      jumps: (jumpLimit > 0 ? sortedJumps.slice(-jumpLimit) : []).map((j) =>
        compactJumpForSync(j, includeNotes)
      ),
    };
    if (liftLimit > 0) {
      state.liftVbtSessions = sortedLifts
        .slice(0, liftLimit)
        .map((l) => compactLiftVbtForSync(l, includeReps));
    }
    if (sprintLimit > 0) {
      state.sprintSessions = sortedSprints
        .slice(0, sprintLimit)
        .map((s) => compactSprintForSync(s, includeSplits));
    }
    if (stackPlanLimit > 0) {
      state.stackPlans = sortedStackPlans
        .slice(0, stackPlanLimit)
        .map((p) => compactStackPlanForSync(p, includeBlocks, includeNotes));
    }
    return state;
  };

  let trainingState = buildTrainingState();

  // Fit within 20 KB (hard cap 24 KB in api/portal.ts) even under multi-month heavy telemetry
  while (serializedSize(trainingState) > MAX_SYNC_SEGMENT_BYTES) {
    if (workoutLimit > 6) {
      workoutLimit = Math.max(6, Math.floor(workoutLimit * 0.6));
    } else if (jumpLimit > 10) {
      jumpLimit = Math.max(10, Math.floor(jumpLimit * 0.6));
    } else if (liftLimit > 6) {
      liftLimit = Math.max(6, Math.floor(liftLimit * 0.6));
    } else if (sprintLimit > 5) {
      sprintLimit = Math.max(5, Math.floor(sprintLimit * 0.6));
    } else if (stackPlanLimit > 8) {
      stackPlanLimit = Math.max(8, Math.floor(stackPlanLimit * 0.6));
    } else if (includeExercises) {
      includeExercises = false;
    } else if (includeReps) {
      includeReps = false;
    } else if (includeSplits) {
      includeSplits = false;
    } else if (includeBlocks) {
      includeBlocks = false;
    } else if (includeNotes) {
      includeNotes = false;
    } else if (workoutLimit > 0) {
      workoutLimit = Math.max(0, workoutLimit - 1);
    } else if (liftLimit > 0) {
      liftLimit = Math.max(0, liftLimit - 1);
    } else if (sprintLimit > 0) {
      sprintLimit = Math.max(0, sprintLimit - 1);
    } else if (stackPlanLimit > 0) {
      stackPlanLimit = Math.max(0, stackPlanLimit - 1);
    } else if (jumpLimit > 0) {
      jumpLimit = Math.max(0, jumpLimit - 1);
    } else if (profileCompactLevel < 2) {
      profileCompactLevel = (profileCompactLevel + 1) as 1 | 2;
    } else {
      break;
    }
    trainingState = buildTrainingState();
  }

  // Absolute guard against exceeding the 24,576-byte API cap
  if (serializedSize(trainingState) > HARD_SYNC_LIMIT_BYTES) {
    trainingState = {
      profile: compactProfileForSync(profile, 2),
      workouts: [],
      jumps: [],
    };
  }

  const sortedCheckins = [...checkins].sort((a, b) => a.manilaDate.localeCompare(b.manilaDate));
  let checkinLimit = Math.min(30, sortedCheckins.length);
  let recoveryState: Record<string, unknown> = {
    checkins: (checkinLimit > 0 ? sortedCheckins.slice(-checkinLimit) : []).map(compactCheckinForSync),
  };
  while (serializedSize(recoveryState) > MAX_SYNC_SEGMENT_BYTES && checkinLimit > 1) {
    checkinLimit = Math.max(1, Math.floor(checkinLimit * 0.65));
    recoveryState = {
      checkins: sortedCheckins.slice(-checkinLimit).map(compactCheckinForSync),
    };
  }

  return { trainingState, recoveryState };
}

export async function flushOfflineSyncQueue(
  profileId: string,
  syncFn: (payload: {
    trainingState?: Record<string, unknown>;
    recoveryState?: Record<string, unknown>;
  }) => Promise<unknown>
): Promise<{ synced: boolean; count: number }> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { synced: false, count: 0 };
  }
  const cached = await getCachedAccountSession();
  if (!cached || !cached.hasPaidAccess) {
    return { synced: false, count: 0 };
  }
  const queue = await getSyncQueueState();
  const workouts = await listWorkoutSessions(profileId);
  const jumps = await listJumpMeasurements(profileId);
  const checkins = await listRecoveryCheckins(profileId);
  const liftVbtSessions = await listLiftVbtSessions(profileId);
  const sprintSessions = await listSprintSessions(profileId);
  const stackPlans = await listStackPlanEntries(profileId);

  const pendingWorkouts = workouts.filter((w) => w.syncStatus === "pending");
  const pendingJumps = jumps.filter((j) => j.syncStatus === "pending");
  const pendingCheckins = checkins.filter((c) => c.syncStatus === "pending");
  const pendingLifts = liftVbtSessions.filter((l) => l.syncStatus === "pending");
  const pendingSprints = sprintSessions.filter((s) => s.syncStatus === "pending");
  const pendingStackPlans = stackPlans.filter((p) => p.syncStatus === "pending");

  const pendingTotal =
    pendingWorkouts.length +
    pendingJumps.length +
    pendingCheckins.length +
    pendingLifts.length +
    pendingSprints.length +
    pendingStackPlans.length;

  if (!queue.dirtyTraining && !queue.dirtyRecovery && pendingTotal === 0) {
    return { synced: true, count: 0 };
  }

  const profile = await idbGet<AthleteProfileLocal>("athlete_profiles", profileId);
  const boundedPayload = buildBoundedSyncPayload(profile, workouts, jumps, checkins, {
    liftVbtSessions,
    sprintSessions,
    stackPlans,
  });
  await syncFn(boundedPayload);

  for (const w of pendingWorkouts) {
    await idbPut("workout_sessions", { ...w, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
  }
  for (const j of pendingJumps) {
    await idbPut("jump_measurements", { ...j, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
  }
  for (const l of pendingLifts) {
    await idbPut("lift_vbt_sessions", { ...l, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
  }
  for (const s of pendingSprints) {
    await idbPut("sprint_sessions", { ...s, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
  }
  for (const p of pendingStackPlans) {
    await idbPut("stack_plans", { ...p, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
  }
  for (const c of pendingCheckins) {
    await idbPut("recovery_checkins", { ...c, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
  }
  await idbPut(
    "app_session",
    {
      key: "sync_queue",
      pendingCount: 0,
      lastQueuedAt: null,
      dirtyTraining: false,
      dirtyRecovery: false,
    },
    "key"
  );
  await saveAppPreferences({ lastSyncedAt: new Date().toISOString() });
  return { synced: true, count: pendingTotal };
}

export interface FazoneBackupSnapshot {
  schemaVersion: 1;
  exportedAt: string;
  profile: AthleteProfileLocal;
  workouts: WorkoutSessionRecord[];
  jumps: JumpMeasurementRecord[];
  checkins: RecoveryCheckinRecord[];
  liftVbtSessions?: LiftVbtSessionRecord[];
  sprintSessions?: SprintSessionRecord[];
  stackPlans?: StackPlanEntryRecord[];
}

export async function exportBackupJson(profileId: string): Promise<string> {
  const profile = await idbGet<AthleteProfileLocal>("athlete_profiles", profileId);
  if (!profile) {
    throw new Error("No local athlete profile found to export.");
  }
  const snapshot: FazoneBackupSnapshot = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    profile,
    workouts: await listWorkoutSessions(profileId),
    jumps: await listJumpMeasurements(profileId),
    checkins: await listRecoveryCheckins(profileId),
    liftVbtSessions: await listLiftVbtSessions(profileId),
    sprintSessions: await listSprintSessions(profileId),
    stackPlans: await listStackPlanEntries(profileId),
  };
  return JSON.stringify(snapshot, null, 2);
}

export async function importBackupJson(
  profileId: string,
  rawJson: string
): Promise<{
  workoutsImported: number;
  jumpsImported: number;
  checkinsImported: number;
  liftVbtImported: number;
  sprintImported: number;
  stackPlansImported: number;
}> {
  if (rawJson.length > 2 * 1024 * 1024) {
    throw new Error("Backup file exceeds the 2 MB import limit.");
  }
  const parsed = JSON.parse(rawJson) as Partial<FazoneBackupSnapshot>;
  if (!parsed || parsed.schemaVersion !== 1 || !parsed.profile || typeof parsed.profile !== "object" || Array.isArray(parsed.profile)) {
    throw new Error("Invalid FA Zone backup file.");
  }
  const current = await idbGet<AthleteProfileLocal>("athlete_profiles", profileId);
  if (!current) {
    throw new Error("Sign into your active profile before restoring a backup.");
  }
  const pSrc = parsed.profile as Partial<AthleteProfileLocal>;
  const safeTier = pSrc.tier === "beginner" || pSrc.tier === "intermediate" || pSrc.tier === "advanced" ? pSrc.tier : current.tier;
  const safeTrack =
    typeof pSrc.equipmentTrack === "string" && (VALID_EQUIPMENT_TRACKS as readonly string[]).includes(pSrc.equipmentTrack)
      ? (pSrc.equipmentTrack as EquipmentTrack)
      : current.equipmentTrack;
  const safeWeek = pSrc.currentWeek === 1 || pSrc.currentWeek === 2 || pSrc.currentWeek === 3 || pSrc.currentWeek === 4 ? pSrc.currentWeek : current.currentWeek;
  const safeDay = pSrc.currentDay === 1 || pSrc.currentDay === 2 || pSrc.currentDay === 3 || pSrc.currentDay === 4 || pSrc.currentDay === 5 ? pSrc.currentDay : current.currentDay;

  const restoredProfile: AthleteProfileLocal = {
    ...current,
    tier: safeTier,
    equipmentTrack: safeTrack,
    fullName: typeof pSrc.fullName === "string" && pSrc.fullName.trim().length >= 2 ? pSrc.fullName.trim().slice(0, 80) : current.fullName,
    age: typeof pSrc.age === "number" && Number.isFinite(pSrc.age) && pSrc.age >= 4 && pSrc.age <= 99 ? Math.round(pSrc.age) : current.age,
    heightCm: typeof pSrc.heightCm === "number" && Number.isFinite(pSrc.heightCm) && pSrc.heightCm >= 100 && pSrc.heightCm <= 240 ? pSrc.heightCm : current.heightCm,
    weightKg: typeof pSrc.weightKg === "number" && Number.isFinite(pSrc.weightKg) && pSrc.weightKg >= 15 && pSrc.weightKg <= 200 ? pSrc.weightKg : current.weightKg,
    standingReachCm: typeof pSrc.standingReachCm === "number" && Number.isFinite(pSrc.standingReachCm) && pSrc.standingReachCm >= 120 && pSrc.standingReachCm <= 320 ? pSrc.standingReachCm : current.standingReachCm,
    wakeTime: typeof pSrc.wakeTime === "string" && /^\d{2}:\d{2}$/.test(pSrc.wakeTime) ? pSrc.wakeTime : current.wakeTime,
    currentWeek: safeWeek,
    currentDay: safeDay,
    completedDayKeys: Array.isArray(pSrc.completedDayKeys)
      ? pSrc.completedDayKeys.filter((k): k is string => typeof k === "string" && k.length <= 40).slice(0, 200)
      : current.completedDayKeys,
    customSwaps:
      pSrc.customSwaps && typeof pSrc.customSwaps === "object" && !Array.isArray(pSrc.customSwaps)
        ? Object.fromEntries(
            Object.entries(pSrc.customSwaps)
              .filter(([k, v]) => typeof k === "string" && typeof v === "string" && k.length <= 40 && v.length <= 40)
              .slice(0, 40)
          )
        : current.customSwaps,
    recallLevels:
      pSrc.recallLevels && typeof pSrc.recallLevels === "object" && !Array.isArray(pSrc.recallLevels)
        ? current.recallLevels
        : current.recallLevels,
    id: current.id,
    accountId: current.accountId,
    updatedAt: new Date().toISOString(),
  };
  await idbPut("athlete_profiles", restoredProfile as unknown as Record<string, unknown>, "id");

  let workoutsImported = 0;
  for (const w of (Array.isArray(parsed.workouts) ? parsed.workouts : []).slice(0, 120)) {
    if (w && typeof w === "object" && typeof w.id === "string" && typeof w.tier === "string") {
      await idbPut("workout_sessions", { ...w, profileId: current.id, syncStatus: "pending" } as unknown as Record<string, unknown>, "id");
      workoutsImported += 1;
    }
  }
  let jumpsImported = 0;
  for (const j of (Array.isArray(parsed.jumps) ? parsed.jumps : []).slice(0, 150)) {
    if (j && typeof j === "object" && typeof j.id === "string" && typeof j.heightCm === "number" && Number.isFinite(j.heightCm)) {
      const boxHeightCm =
        typeof j.boxHeightCm === "number" && Number.isFinite(j.boxHeightCm) && j.boxHeightCm >= 10 && j.boxHeightCm <= 120
          ? Math.round(j.boxHeightCm)
          : null;
      const {
        subProtocol: _sp,
        side: _side,
        rsiFormula: _rf,
        fastSscValid: _fs,
        detectorModel: _dm,
        confidence: _cf,
        ...baseJump
      } = j as unknown as Record<string, unknown>;
      const optFields = sanitizeJumpOptionalFields(j as unknown as Record<string, unknown>);
      await idbPut(
        "jump_measurements",
        {
          ...baseJump,
          ...optFields,
          boxHeightCm,
          profileId: current.id,
          syncStatus: "pending",
        } as unknown as Record<string, unknown>,
        "id"
      );
      jumpsImported += 1;
    }
  }
  let checkinsImported = 0;
  for (const c of (Array.isArray(parsed.checkins) ? parsed.checkins : []).slice(0, 90)) {
    if (c && typeof c === "object" && typeof c.manilaDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.manilaDate) && typeof c.readinessScore === "number") {
      await idbPut("recovery_checkins", { ...c, id: `${current.id}:${c.manilaDate}`, profileId: current.id, syncStatus: "pending" } as unknown as Record<string, unknown>, "id");
      checkinsImported += 1;
    }
  }
  let liftVbtImported = 0;
  for (const raw of (Array.isArray(parsed.liftVbtSessions) ? parsed.liftVbtSessions : []).slice(0, 120)) {
    const sanitized = sanitizeLiftVbtSession(raw, current.id, "pending");
    if (!sanitized) continue;
    await idbPut("lift_vbt_sessions", sanitized as unknown as Record<string, unknown>, "id");
    liftVbtImported += 1;
  }
  let sprintImported = 0;
  for (const raw of (Array.isArray(parsed.sprintSessions) ? parsed.sprintSessions : []).slice(0, 120)) {
    const sanitized = sanitizeSprintSession(raw, current.id, "pending");
    if (!sanitized) continue;
    await idbPut("sprint_sessions", sanitized as unknown as Record<string, unknown>, "id");
    sprintImported += 1;
  }
  let stackPlansImported = 0;
  for (const raw of (Array.isArray(parsed.stackPlans) ? parsed.stackPlans : []).slice(0, 180)) {
    const sanitized = sanitizeStackPlanEntry(raw, current.id, "pending");
    if (!sanitized) continue;
    await idbPut("stack_plans", sanitized as unknown as Record<string, unknown>, "id");
    stackPlansImported += 1;
  }
  await markSyncQueueDirty("training");
  await markSyncQueueDirty("recovery");
  return {
    workoutsImported,
    jumpsImported,
    checkinsImported,
    liftVbtImported,
    sprintImported,
    stackPlansImported,
  };
}
