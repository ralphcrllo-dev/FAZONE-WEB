// Zero-dependency IndexedDB persistence layer for FA Zone Dual Online/Offline App
// Stores account verification metadata, multi-tier profiles, completed workouts,
// jump analyzer measurements, recovery check-ins, local camera clips, and sync queue.

import type { AthleteTier, EquipmentTrack, JumpProtocol } from "../../shared/catalog";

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

export interface JumpMeasurementRecord {
  id: string;
  profileId: string;
  manilaDate: string;
  protocol: JumpProtocol;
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
const DB_VERSION = 1;
const STORE_NAMES = [
  "app_session",
  "athlete_profiles",
  "workout_sessions",
  "jump_measurements",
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
  const pendingWorkouts = workouts.filter((w) => w.syncStatus === "pending");
  const pendingJumps = jumps.filter((j) => j.syncStatus === "pending");
  const pendingCheckins = checkins.filter((c) => c.syncStatus === "pending");

  if (!queue.dirtyTraining && !queue.dirtyRecovery && pendingWorkouts.length === 0 && pendingJumps.length === 0 && pendingCheckins.length === 0) {
    return { synced: true, count: 0 };
  }

  const profile = await idbGet<AthleteProfileLocal>("athlete_profiles", profileId);
  await syncFn({
    trainingState: {
      profile,
      workouts: workouts.slice(0, 60).map((w) => ({ ...w, syncStatus: "synced" })),
      jumps: jumps.slice(-60).map((j) => ({ ...j, syncStatus: "synced" })),
    },
    recoveryState: {
      checkins: checkins.slice(-30).map((c) => ({ ...c, syncStatus: "synced" })),
    },
  });

  for (const w of pendingWorkouts) {
    await idbPut("workout_sessions", { ...w, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
  }
  for (const j of pendingJumps) {
    await idbPut("jump_measurements", { ...j, syncStatus: "synced" } as unknown as Record<string, unknown>, "id");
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
  return { synced: true, count: pendingWorkouts.length + pendingJumps.length + pendingCheckins.length };
}

export interface FazoneBackupSnapshot {
  schemaVersion: 1;
  exportedAt: string;
  profile: AthleteProfileLocal;
  workouts: WorkoutSessionRecord[];
  jumps: JumpMeasurementRecord[];
  checkins: RecoveryCheckinRecord[];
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
  };
  return JSON.stringify(snapshot, null, 2);
}

export async function importBackupJson(profileId: string, rawJson: string): Promise<{ workoutsImported: number; jumpsImported: number; checkinsImported: number }> {
  const parsed = JSON.parse(rawJson) as Partial<FazoneBackupSnapshot>;
  if (!parsed || parsed.schemaVersion !== 1 || !parsed.profile || typeof parsed.profile !== "object") {
    throw new Error("Invalid FA Zone backup file.");
  }
  const current = await idbGet<AthleteProfileLocal>("athlete_profiles", profileId);
  if (!current) {
    throw new Error("Sign into your active profile before restoring a backup.");
  }
  const restoredProfile: AthleteProfileLocal = {
    ...current,
    ...parsed.profile,
    id: current.id,
    accountId: current.accountId,
    updatedAt: new Date().toISOString(),
  };
  await idbPut("athlete_profiles", restoredProfile as unknown as Record<string, unknown>, "id");

  let workoutsImported = 0;
  for (const w of Array.isArray(parsed.workouts) ? parsed.workouts : []) {
    if (w && typeof w.id === "string" && typeof w.tier === "string") {
      await idbPut("workout_sessions", { ...w, profileId: current.id, syncStatus: "pending" } as unknown as Record<string, unknown>, "id");
      workoutsImported += 1;
    }
  }
  let jumpsImported = 0;
  for (const j of Array.isArray(parsed.jumps) ? parsed.jumps : []) {
    if (j && typeof j.id === "string" && typeof j.heightCm === "number") {
      await idbPut("jump_measurements", { ...j, profileId: current.id, syncStatus: "pending" } as unknown as Record<string, unknown>, "id");
      jumpsImported += 1;
    }
  }
  let checkinsImported = 0;
  for (const c of Array.isArray(parsed.checkins) ? parsed.checkins : []) {
    if (c && typeof c.manilaDate === "string" && typeof c.readinessScore === "number") {
      await idbPut("recovery_checkins", { ...c, id: `${current.id}:${c.manilaDate}`, profileId: current.id, syncStatus: "pending" } as unknown as Record<string, unknown>, "id");
      checkinsImported += 1;
    }
  }
  await markSyncQueueDirty("training");
  await markSyncQueueDirty("recovery");
  return { workoutsImported, jumpsImported, checkinsImported };
}
