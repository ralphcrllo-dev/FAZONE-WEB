import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fazone-offline-test-"));

const entrySource = `
export * from ${JSON.stringify(path.join(repoRoot, "api/_lib/security.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "api/_lib/store.ts"))};
export { default as authHandler } from ${JSON.stringify(path.join(repoRoot, "api/auth.ts"))};
export { default as portalHandler } from ${JSON.stringify(path.join(repoRoot, "api/portal.ts"))};
export { default as bookingsHandler } from ${JSON.stringify(path.join(repoRoot, "api/bookings.ts"))};
export { default as adminHandler } from ${JSON.stringify(path.join(repoRoot, "api/admin.ts"))};
export { default as healthHandler } from ${JSON.stringify(path.join(repoRoot, "api/health.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "src/data/jumpPhysics.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "src/data/exercises.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "src/data/programSystem.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "src/data/recoveryEngine.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "src/db/fazoneDb.ts"))};
`;

const entryPath = path.join(tmpDir, "entry.ts");
const outPath = path.join(tmpDir, "bundle.mjs");
fs.writeFileSync(entryPath, entrySource, "utf8");

function makeMockReq(method, url, headers = {}, bodyObj = null) {
  const normalized = { host: "127.0.0.1:8443", "content-type": "application/json", ...headers };
  const raw = bodyObj !== null ? JSON.stringify(bodyObj) : null;
  const stream = Readable.from(raw !== null ? [Buffer.from(raw, "utf8")] : []);
  return Object.assign(stream, {
    method,
    url,
    headers: normalized,
    socket: { remoteAddress: "127.0.0.1" },
  });
}

function makeMockRes() {
  let resolveDone;
  const done = new Promise((r) => {
    resolveDone = r;
  });
  const headers = {};
  let rawBody = "";
  const res = {
    statusCode: 200,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk) {
      if (chunk) rawBody += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
      resolveDone();
    },
    done,
    get json() {
      return rawBody ? JSON.parse(rawBody) : null;
    },
    headers,
  };
  return res;
}

function extractCookiePairs(setCookieVal) {
  const list = Array.isArray(setCookieVal) ? setCookieVal : [setCookieVal];
  return list
    .filter(Boolean)
    .map((v) => String(v).split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function callHandler(handler, method, url, headers = {}, bodyObj = null) {
  const req = makeMockReq(method, url, headers, bodyObj);
  const res = makeMockRes();
  await handler(req, res);
  await res.done;
  return res;
}

try {
  await esbuild.build({
    entryPoints: [entryPath],
    outfile: outPath,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    logLevel: "silent",
  });

  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SESSION_SIGNING_SECRET = "test-signing-secret-fa-zone-123456";
  process.env.COACH_ADMIN_PASSWORD = "CoachTestPassword#2026";
  process.env.PAYMENT_MODE = "manual";

  const mod = await import(pathToFileURL(outPath).href);
  const {
    authHandler,
    portalHandler,
    bookingsHandler,
    adminHandler,
    healthHandler,
    requestAccountPasswordReset,
    computeJumpMetrics,
    detectMotionSpikesFromSeries,
    EXERCISES,
    resolveDayWorkout,
    advanceWorkoutDay,
    suggestNextLoad,
    applyGameDayModulation,
    filterMeasurementsByProtocol,
    buildMomentumBars,
    computeReadinessScore,
    computeSleepCycles,
    computeDailyNutritionPlan,
    getManilaDateKey,
    createDefaultSorenessMap,
    ensureAthleteProfileForAccount,
    saveWorkoutSessionLocal,
    saveJumpMeasurementLocal,
    saveRecoveryCheckinLocal,
    flushOfflineSyncQueue,
    exportBackupJson,
    importBackupJson,
  } = mod;

  let passed = 0;
  const runCase = async (name, fn) => {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${name}`);
  };

  let athleteCookie = "";
  const athleteEmail = "marco.jump@fazone.local";

  await runCase("/api/health returns jump-foundation single flagship program", async () => {
    const res = await callHandler(healthHandler, "GET", "/api/health");
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.programId, "jump-foundation");
    assert.equal(res.json.programPricePhp, 499);
  });

  await runCase("POST /api/auth enforces validation, scrypt password hashing & duplicate rejection", async () => {
    const startedAt = Date.now() - 2000;

    // Under-18 missing guardian fails cleanly
    const minorNoGuard = await callHandler(authHandler, "POST", "/api/auth", {}, {
      action: "register",
      email: "kid@fazone.local",
      password: "Password123",
      fullName: "Young Hooper",
      age: 14,
      privacyConsent: true,
      guardianConsent: false,
      _startedAt: startedAt,
    });
    assert.equal(minorNoGuard.statusCode, 400);

    // Valid adult registration
    const okReg = await callHandler(authHandler, "POST", "/api/auth", {}, {
      action: "register",
      email: athleteEmail,
      password: "JumpPassword#1",
      fullName: "Marco Reyes",
      age: 20,
      phone: "0917 482 1190",
      privacyConsent: true,
      _startedAt: startedAt,
    });
    assert.equal(okReg.statusCode, 201);
    assert.equal(okReg.json.authenticated, true);
    assert.equal(okReg.json.account.hasPaidAccess, false);
    assert.equal("passwordHash" in okReg.json.account, false);
    athleteCookie = extractCookiePairs(okReg.headers["set-cookie"]);
    assert.ok(athleteCookie.includes("fa_zone_account_session="));

    // Duplicate email rejected with 409
    const dupReg = await callHandler(authHandler, "POST", "/api/auth", {}, {
      action: "register",
      email: athleteEmail,
      password: "AnotherPassword#1",
      fullName: "Marco Clone",
      age: 20,
      privacyConsent: true,
      _startedAt: startedAt,
    });
    assert.equal(dupReg.statusCode, 409);
  });

  await runCase("POST /api/auth login, wrong password 401 & password reset OTP flow", async () => {
    const badLogin = await callHandler(authHandler, "POST", "/api/auth", {}, {
      action: "login",
      email: athleteEmail,
      password: "WrongPassword",
    });
    assert.equal(badLogin.statusCode, 401);

    const resetIssue = await requestAccountPasswordReset(athleteEmail);
    assert.equal(resetIssue.ok, true);

    const resetConfirm = await callHandler(authHandler, "POST", "/api/auth", {}, {
      action: "reset_password",
      email: athleteEmail,
      otpCode: resetIssue.otpCode,
      newPassword: "NewJumpPassword#2",
    });
    assert.equal(resetConfirm.statusCode, 200);
    assert.equal(resetConfirm.json.authenticated, true);

    const oldPassFails = await callHandler(authHandler, "POST", "/api/auth", {}, {
      action: "login",
      email: athleteEmail,
      password: "JumpPassword#1",
    });
    assert.equal(oldPassFails.statusCode, 401);

    const newPassWorks = await callHandler(authHandler, "POST", "/api/auth", {}, {
      action: "login",
      email: athleteEmail,
      password: "NewJumpPassword#2",
    });
    assert.equal(newPassWorks.statusCode, 200);
    athleteCookie = extractCookiePairs(newPassWorks.headers["set-cookie"]);
  });

  await runCase("Unpaid account strictly blocked with HTTP 403 on /api/portal get_app_state & sync_offline_state", async () => {
    const gateRes = await callHandler(portalHandler, "POST", "/api/portal", { cookie: athleteCookie }, {
      action: "get_app_state",
    });
    assert.equal(gateRes.statusCode, 403);
    assert.equal(gateRes.json.portalEntitled, false);
    assert.match(gateRes.json.error, /One-time payment required/i);

    const syncBlocked = await callHandler(portalHandler, "POST", "/api/portal", { cookie: athleteCookie }, {
      action: "sync_offline_state",
      trainingState: { cheated: true },
    });
    assert.equal(syncBlocked.statusCode, 403);
  });

  await runCase("Website one-time payment + Admin Confirm Paid flips has_paid_access=true and unlocks /api/portal", async () => {
    const startedAt = Date.now() - 2500;
    const bookRes = await callHandler(bookingsHandler, "POST", "/api/bookings", { cookie: athleteCookie }, {
      programId: "jump-foundation",
      method: "qrph",
      paymentReference: "QRPH-UNLOCK-2026-001",
      fullName: "Marco Reyes",
      age: 20,
      privacyConsent: true,
      sport: "Basketball (Guard / Wing)",
      phone: "0917 482 1190",
      email: athleteEmail,
      heightCm: 178,
      weightKg: 70,
      sourceChannel: "web",
      _startedAt: startedAt,
    });
    assert.equal(bookRes.statusCode, 201);
    const createdBookingNumber = bookRes.json.booking.bookingNumber;

    // Pending verification MUST still return 403 until coach confirms paid
    const stillLocked = await callHandler(portalHandler, "POST", "/api/portal", { cookie: athleteCookie }, {
      action: "get_app_state",
    });
    assert.equal(stillLocked.statusCode, 403);

    const mePending = await callHandler(authHandler, "GET", "/api/auth", { cookie: athleteCookie });
    assert.equal(mePending.json.account.hasPaidAccess, false);
    assert.equal(mePending.json.account.pendingBookingNumber, createdBookingNumber);

    // Admin login & confirm paid
    const adminLogin = await callHandler(adminHandler, "POST", "/api/admin", {}, {
      action: "login",
      password: "CoachTestPassword#2026",
    });
    assert.equal(adminLogin.statusCode, 200);
    const adminCookie = extractCookiePairs(adminLogin.headers["set-cookie"]);
    const targetBooking = adminLogin.json.bookings.find((b) => b.bookingNumber === createdBookingNumber);
    assert.ok(targetBooking);

    const confirmRes = await callHandler(adminHandler, "POST", "/api/admin", { cookie: adminCookie }, {
      action: "update_status",
      id: targetBooking.id,
      status: "PAID_CONFIRMED",
    });
    assert.equal(confirmRes.statusCode, 200);

    // Account now sees hasPaidAccess === true and /api/portal returns 200
    const mePaid = await callHandler(authHandler, "GET", "/api/auth", { cookie: athleteCookie });
    assert.equal(mePaid.json.account.hasPaidAccess, true);

    const unlockedPortal = await callHandler(portalHandler, "POST", "/api/portal", { cookie: athleteCookie }, {
      action: "get_app_state",
    });
    assert.equal(unlockedPortal.statusCode, 200);
    assert.equal(unlockedPortal.json.portalEntitled, true);
    assert.equal(unlockedPortal.json.account.hasPaidAccess, true);

    const syncRes = await callHandler(portalHandler, "POST", "/api/portal", { cookie: athleteCookie }, {
      action: "sync_offline_state",
      trainingState: { currentTier: "intermediate", completedDayKeys: ["intermediate-w1-d1"] },
      recoveryState: { latestReadiness: 91 },
    });
    assert.equal(syncRes.statusCode, 200);
    assert.equal(syncRes.json.account.trainingState.currentTier, "intermediate");
    assert.equal(syncRes.json.account.recoveryState.latestReadiness, 91);
  });

  await runCase("Jump Physics, Sayers Peak Power & Luminance Motion Spike Detection", async () => {
    const cmj = computeJumpMetrics({
      mode: "cmj",
      contactStartSec: null,
      takeoffSec: 0.4,
      landingSec: 1.08,
      bodyWeightKg: 70,
    });
    assert.equal(cmj.flightTimeSec, 0.68);
    assert.ok(cmj.heightCm > 56 && cmj.heightCm < 57.5);
    assert.ok(cmj.peakPowerW && cmj.peakPowerW > 4200);

    const drop = computeJumpMetrics({
      mode: "drop_rsi",
      contactStartSec: 0.3,
      takeoffSec: 0.485,
      landingSec: 1.195,
      bodyWeightKg: 70,
    });
    assert.equal(drop.gctMs, 185);
    assert.ok(drop.rsi && drop.rsi > 3.2);

    const series = [
      { timeSec: 0.1, motionEnergy: 2 },
      { timeSec: 0.25, motionEnergy: 3 },
      { timeSec: 0.35, motionEnergy: 12 }, // T1 box landing
      { timeSec: 0.45, motionEnergy: 26 }, // T2 takeoff burst
      { timeSec: 0.65, motionEnergy: 3 },
      { timeSec: 0.8, motionEnergy: 1.2 }, // Apex valley
      { timeSec: 1.05, motionEnergy: 4 },
      { timeSec: 1.18, motionEnergy: 31 }, // T3 landing burst
      { timeSec: 1.35, motionEnergy: 5 },
    ];
    const markers = detectMotionSpikesFromSeries(series, "drop_rsi");
    assert.equal(markers.takeoffCandidateSec, 0.45);
    assert.equal(markers.landingCandidateSec, 1.18);
    assert.ok(markers.contactCandidateSec !== null);
  });

  await runCase("All 3 Tiers x 4 Weeks x 5 Days x 3 Gear Tracks resolve 60 complete templates + pain & game swaps", async () => {
    assert.ok(Object.keys(EXERCISES).length >= 36);
    for (const tier of ["beginner", "intermediate", "advanced"]) {
      for (const eq of ["court_bodyweight", "home_dumbbell", "full_gym"]) {
        for (const week of [1, 2, 3, 4]) {
          for (const day of [1, 2, 3, 4, 5]) {
            const plan = resolveDayWorkout({ tier, equipmentTrack: eq, week, day });
            assert.ok(plan.items.length >= 4, `Missing items for ${tier} ${eq} w${week}d${day}`);
            for (const item of plan.items) {
              assert.ok(EXERCISES[item.exercise.id]);
              assert.ok(item.sets >= 1);
            }
          }
        }
      }
    }

    // Pain auto-swap (patellar soreness 4/10 replaces depth drops / CMJ cleanly)
    const kneeSafe = resolveDayWorkout({
      tier: "advanced",
      equipmentTrack: "full_gym",
      week: 2,
      day: 2,
      sorenessMap: { knees: 4 },
    });
    assert.ok(kneeSafe.painAutoSwapsCount >= 1);
    assert.ok(kneeSafe.items.some((i) => i.exercise.id === "ex_spanish_squat_iso" && i.painSwapped));

    // Game-day modulation (-40% plyos)
    const basePlan = resolveDayWorkout({ tier: "intermediate", equipmentTrack: "court_bodyweight", week: 2, day: 2 });
    const gamedayItems = applyGameDayModulation(basePlan.items, true);
    const baseContacts = basePlan.items.reduce((a, b) => a + b.contactsTotal, 0);
    const modContacts = gamedayItems.reduce((a, b) => a + b.contactsTotal, 0);
    assert.ok(modContacts < baseContacts);

    // Deterministic rollover Week 1 -> 2 -> 4 (no crash bugs)
    const w1d5 = advanceWorkoutDay({ tier: "beginner", currentWeek: 1, currentDay: 5, completedDayKeys: [] });
    assert.equal(w1d5.nextWeek, 2);
    assert.equal(w1d5.nextDay, 1);
    assert.equal(w1d5.cycleCompleted, false);

    const w4d5 = advanceWorkoutDay({ tier: "advanced", currentWeek: 4, currentDay: 5, completedDayKeys: [] });
    assert.equal(w4d5.cycleCompleted, true);

    // RPE overridable load suggestion
    const bump = suggestNextLoad({ previousLoadKg: 60, lastRpe: 7, category: "strength", weightUnit: "kg" });
    assert.equal(bump.suggestedLoadKg, 62.5);
  });

  await runCase("Midnight Manila date keys, Recovery Engine, Matched Protocols & Offline DB Sync Queue", async () => {
    const beforeMid = getManilaDateKey(new Date("2026-12-13T15:59:00Z")); // 23:59 Asia/Manila
    const afterMid = getManilaDateKey(new Date("2026-12-13T16:01:00Z")); // 00:01 Dec 14 Asia/Manila
    assert.equal(beforeMid, "2026-12-13");
    assert.equal(afterMid, "2026-12-14");

    const greenReadiness = computeReadinessScore({
      sleepHours: 8.5,
      sleepQuality: 5,
      hydrationLiters: 3.0,
      sorenessMap: createDefaultSorenessMap(),
    });
    assert.equal(greenReadiness.tendonStatus, "green");
    assert.ok(greenReadiness.score >= 90);

    const redReadiness = computeReadinessScore({
      sleepHours: 5,
      sleepQuality: 2,
      hydrationLiters: 1.4,
      sorenessMap: { ...createDefaultSorenessMap(), knees: 7 },
    });
    assert.equal(redReadiness.tendonStatus, "red");

    const sleep = computeSleepCycles("06:30");
    assert.equal(sleep.bedtime5Cycles, "10:45 PM");
    assert.equal(sleep.bedtime6Cycles, "9:15 PM");

    const jumpNutrition = computeDailyNutritionPlan({ weightKg: 70, heightCm: 178, age: 20, dayType: "jump" });
    const restNutrition = computeDailyNutritionPlan({ weightKg: 70, heightCm: 178, age: 20, dayType: "rest" });
    assert.ok(jumpNutrition.carbsGrams > restNutrition.carbsGrams);
    assert.equal(jumpNutrition.proteinGrams, 140);

    // Offline DB + Backup Export/Import + Sync Queue Flush
    const prof = await ensureAthleteProfileForAccount({ accountId: "acc-local-1", fullName: "Local Tester", age: 20 });
    await saveWorkoutSessionLocal({
      id: "ws-1",
      profileId: prof.id,
      tier: "beginner",
      equipmentTrack: "court_bodyweight",
      week: 1,
      day: 1,
      dayTitle: "Day 1",
      durationSec: 1800,
      completedContacts: 25,
      gameDayAdjusted: false,
      exercises: [],
      completedAt: new Date().toISOString(),
    });
    await saveJumpMeasurementLocal({
      id: "jmp-1",
      profileId: prof.id,
      protocol: "cmj",
      heightCm: 58.2,
      heightIn: 22.9,
      flightTimeSec: 0.689,
      gctSec: null,
      rsi: null,
      peakPowerW: 4410,
      fps: 60,
      clipId: null,
      note: "Baseline",
      createdAt: new Date().toISOString(),
    });
    await saveRecoveryCheckinLocal({
      profileId: prof.id,
      sleepHours: 8,
      sleepQuality: 4,
      hydrationLiters: 2.8,
      sorenessMap: createDefaultSorenessMap(),
      readinessScore: 90,
      tendonStatus: "green",
      completedHabits: ["habit_screens"],
    });

    const filteredCmj = filterMeasurementsByProtocol(
      [
        { id: "m1", protocol: "cmj", manilaDate: "2026-12-13", heightCm: 58.2, createdAt: "2026-12-13T00:00:00Z" },
        { id: "m2", protocol: "drop_rsi", manilaDate: "2026-12-13", heightCm: 50, createdAt: "2026-12-13T01:00:00Z" },
      ],
      "cmj"
    );
    assert.equal(filteredCmj.length, 1);
    assert.equal(buildMomentumBars(filteredCmj, 8).length, 8);

    const backupStr = await exportBackupJson(prof.id);
    const restored = await importBackupJson(prof.id, backupStr);
    assert.equal(restored.workoutsImported, 1);
    assert.equal(restored.jumpsImported, 1);

    let syncedPayload = null;
    // Simulating flush only requires cached paid account; verify cleanly without crashing when uncached
    const flushRes = await flushOfflineSyncQueue(prof.id, async (p) => {
      syncedPayload = p;
      return { ok: true };
    });
    assert.equal(typeof flushRes.synced, "boolean");
    void syncedPayload;
  });

  console.log(`\nALL ${passed} OFFLINE APP & PAYWALL SECURITY TESTS PASSED.`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
