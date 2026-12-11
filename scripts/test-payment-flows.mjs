import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fazone-pay-test-"));

const testEntrySource = `
export * from ${JSON.stringify(path.join(repoRoot, "api/_lib/paymongo.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "api/_lib/security.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "api/_lib/store.ts"))};
export * from ${JSON.stringify(path.join(repoRoot, "api/_lib/email.ts"))};
export { default as portalHandler } from ${JSON.stringify(path.join(repoRoot, "api/portal.ts"))};
export { POST as webhookPostHandler } from ${JSON.stringify(path.join(repoRoot, "api/paymongo-webhook.ts"))};
export { default as bookingsHandler } from ${JSON.stringify(path.join(repoRoot, "api/bookings.ts"))};
export { default as adminHandler } from ${JSON.stringify(path.join(repoRoot, "api/admin.ts"))};
export { default as healthHandler } from ${JSON.stringify(path.join(repoRoot, "api/health.ts"))};
`;

const entryPath = path.join(tmpDir, "entry.ts");
const outPath = path.join(tmpDir, "bundle.mjs");
fs.writeFileSync(entryPath, testEntrySource, "utf8");

function nextOpenWeekdayIso(offsetDaysFromToday = 7) {
  const now = new Date();
  for (let d = offsetDaysFromToday; d < offsetDaysFromToday + 14; d++) {
    const dt = new Date(now.getTime() + d * 86400 * 1000);
    const manilaDay = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", weekday: "short" }).format(dt);
    if (manilaDay !== "Sun") {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(dt);
    }
  }
  return "2027-01-12";
}

function makeMockReq(method, url, headers = {}, bodyStr = null) {
  const normalized = { host: "127.0.0.1:8443", ...headers };
  const stream = Readable.from(bodyStr !== null ? [Buffer.from(bodyStr, "utf8")] : []);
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
    get rawBody() {
      return rawBody;
    },
    headers,
  };
  return res;
}

function extractCookiePair(setCookieVal) {
  const first = Array.isArray(setCookieVal) ? setCookieVal[0] : setCookieVal;
  return String(first || "").split(";")[0] || "";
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

  // Pure in-memory isolated runs without external Supabase or live emails
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  delete process.env.RESEND_API_KEY;
  delete process.env.MAIL_FROM;
  process.env.SESSION_SIGNING_SECRET = "test-signing-secret-fa-zone-123456";
  process.env.COACH_ADMIN_PASSWORD = "CoachTestPassword#2026";
  process.env.PAYMONGO_SECRET_KEY = "sk_test_mock_fa_zone_secret";
  process.env.PAYMONGO_WEBHOOK_SECRET = "whsec_fa_zone_test_secret_99";
  process.env.PAYMENT_MODE = "paymongo";

  const mod = await import(pathToFileURL(outPath).href);
  const {
    verifyPaymongoWebhookSignature,
    parsePaymongoWebhookEvent,
    createTicketViewToken,
    verifyTicketViewToken,
    validateBookingBody,
    validateInquiryBody,
    getEmailDeliveryConfig,
    createBookingRecord,
    attachPaymongoCheckout,
    getPublicSlotAvailability,
    getPortalDataByBookingNumber,
    verifyBookingStrictCredentials,
    requestBookingPortalOtp,
    verifyBookingPortalOtp,
    adminUpdateBookingStatus,
    markBookingPaidFromGateway,
    markBookingExpiredOrCancelled,
    portalHandler,
    webhookPostHandler,
    bookingsHandler,
    adminHandler,
    healthHandler,
  } = mod;

  let passed = 0;
  const runCase = async (name, fn) => {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${name}`);
  };

  await runCase("PayMongo webhook HMAC-SHA256 verification (test, live, tamper, replay, mode mismatch)", async () => {
    const rawBody = JSON.stringify({ data: { id: "evt_1", attributes: { type: "payment.paid" } } });
    const nowSec = 1765000000;
    const validHex = createHmac("sha256", "whsec_fa_zone_test_secret_99")
      .update(`${nowSec}.${rawBody}`, "utf8")
      .digest("hex");

    const okTest = verifyPaymongoWebhookSignature(
      rawBody,
      `t=${nowSec},te=${validHex},li=`,
      "whsec_fa_zone_test_secret_99",
      "sk_test_abc",
      nowSec + 10
    );
    assert.equal(okTest.valid, true);
    assert.equal(okTest.mode, "test");

    const okLive = verifyPaymongoWebhookSignature(
      rawBody,
      `t=${nowSec},te=,li=${validHex}`,
      "whsec_fa_zone_test_secret_99",
      "sk_live_abc",
      nowSec + 10
    );
    assert.equal(okLive.valid, true);
    assert.equal(okLive.mode, "live");

    const modeMismatch = verifyPaymongoWebhookSignature(
      rawBody,
      `t=${nowSec},te=,li=${validHex}`,
      "whsec_fa_zone_test_secret_99",
      "sk_test_abc",
      nowSec + 10
    );
    assert.equal(modeMismatch.valid, false);

    const stale = verifyPaymongoWebhookSignature(
      rawBody,
      `t=${nowSec - 305},te=${validHex},li=`,
      "whsec_fa_zone_test_secret_99",
      "sk_test_abc",
      nowSec
    );
    assert.equal(stale.valid, false);

    const tampered = verifyPaymongoWebhookSignature(
      rawBody + " ",
      `t=${nowSec},te=${validHex},li=`,
      "whsec_fa_zone_test_secret_99",
      "sk_test_abc",
      nowSec + 10
    );
    assert.equal(tampered.valid, false);
  });

  await runCase("PayMongo webhook parser extracts verified payment amounts and rejects missing resource IDs", async () => {
    const paidPayload = JSON.stringify({
      data: {
        id: "evt_paid_100",
        attributes: {
          type: "checkout_session.payment.paid",
          data: {
            id: "cs_test_xyz",
            type: "checkout_session",
            attributes: {
              reference_number: "FAZ-261210-AA11BB22",
              metadata: { booking_number: "FAZ-261210-AA11BB22" },
              payments: [{ id: "pay_real_123", attributes: { status: "paid", amount: 85000 } }],
            },
          },
        },
      },
    });
    const parsedPaid = parsePaymongoWebhookEvent(paidPayload);
    assert.ok(parsedPaid);
    assert.equal(parsedPaid.outcome, "paid");
    assert.equal(parsedPaid.bookingNumber, "FAZ-261210-AA11BB22");
    assert.equal(parsedPaid.checkoutSessionId, "cs_test_xyz");
    assert.equal(parsedPaid.paymentId, "pay_real_123");
    assert.equal(parsedPaid.paidAmountCentavos, 85000);

    // Missing top-level event data.id -> rejected fail-closed
    const missingIdPayload = JSON.stringify({
      data: {
        attributes: {
          type: "checkout_session.payment.paid",
          data: { id: "cs_bad_1", attributes: { reference_number: "FAZ-261210-AA11BB22" } },
        },
      },
    });
    assert.equal(parsePaymongoWebhookEvent(missingIdPayload), null);

    const expiredPayload = JSON.stringify({
      data: {
        id: "evt_exp_101",
        attributes: {
          type: "checkout_session.expired",
          data: {
            id: "cs_test_exp",
            type: "checkout_session",
            attributes: { reference_number: "FAZ-261210-BB22CC33" },
          },
        },
      },
    });
    const parsedExp = parsePaymongoWebhookEvent(expiredPayload);
    assert.ok(parsedExp);
    assert.equal(parsedExp.outcome, "expired");
    assert.equal(parsedExp.bookingNumber, "FAZ-261210-BB22CC33");
  });

  await runCase("All-ages (4-99), under-18 guardian details, privacyConsent, and disabled cash/card enforcement", async () => {
    const baseValid = {
      programId: "assessment",
      date: nextOpenWeekdayIso(7),
      time: "9:00 AM",
      coachId: "flight",
      method: "gcash",
      paymentReference: "GCASH90123456",
      fullName: "Young Athlete",
      age: 10,
      guardianConsent: true,
      guardianName: "Maria Athlete",
      guardianPhone: "09171112233",
      privacyConsent: true,
      sport: "Basketball",
      phone: "09171234567",
      email: "kid@example.com",
      heightCm: 145,
      weightKg: 42,
      standingReachCm: 190,
      currentVerticalIn: 20,
      rimStatus: "Below backboard / net",
      takeoffStyle: "Two-Foot Jumper",
      sourceChannel: "web",
      socialHandle: "",
      injuryNotes: "",
    };

    assert.equal(validateBookingBody(baseValid).ok, true);
    assert.equal(validateBookingBody({ ...baseValid, age: 4 }).ok, true);
    assert.equal(validateBookingBody({ ...baseValid, age: 99, guardianName: "", guardianPhone: "", guardianConsent: false }).ok, true);
    assert.equal(validateBookingBody({ ...baseValid, age: 3 }).ok, false);
    assert.equal(validateBookingBody({ ...baseValid, age: 100 }).ok, false);
    assert.equal(validateBookingBody({ ...baseValid, guardianName: "" }).ok, false);
    assert.equal(validateBookingBody({ ...baseValid, guardianPhone: "123" }).ok, false);
    assert.equal(validateBookingBody({ ...baseValid, guardianConsent: false }).ok, false);
    assert.equal(validateBookingBody({ ...baseValid, privacyConsent: false }).ok, false);
    assert.equal(validateBookingBody({ ...baseValid, method: "cash" }).ok, false);
    assert.equal(validateBookingBody({ ...baseValid, method: "card" }, { allowCard: false }).ok, false);

    assert.equal(
      validateInquiryBody({
        name: "Youth Parent",
        age: 12,
        guardianName: "Elena Parent",
        guardianPhone: "09179998877",
        guardianConsent: true,
        privacyConsent: true,
        phone: "",
        email: "parent@example.com",
        sourceChannel: "messenger",
        socialHandle: "",
        interest: "Vertical Jump & Reach Assessment",
        message: "Asking about Saturday training schedule for my son.",
      }).ok,
      true
    );
    assert.equal(
      validateInquiryBody({
        name: "Youth Parent",
        age: 12,
        guardianName: "",
        guardianPhone: "09179998877",
        guardianConsent: true,
        privacyConsent: true,
        email: "parent@example.com",
        message: "Missing guardian name should fail.",
      }).ok,
      false
    );
    assert.equal(
      validateInquiryBody({
        name: "Adult Athlete",
        age: 24,
        privacyConsent: false,
        email: "adult@example.com",
        message: "Missing privacy consent should fail.",
      }).ok,
      false
    );
  });

  await runCase("Duplicate payment_reference (409) and max 2 unpaid active holds (429)", async () => {
    const dLimit1 = nextOpenWeekdayIso(8);
    const dLimit2 = nextOpenWeekdayIso(10);
    const dLimit3 = nextOpenWeekdayIso(12);
    const b1 = await createBookingRecord(
      {
        programId: "assessment",
        date: dLimit1,
        time: "8:00 AM",
        coachId: "flight",
        method: "qrph",
        paymentReference: "DUPREF-888111",
        fullName: "Hold Limit Athlete",
        age: 21,
        guardianConsent: true,
        guardianName: "",
        guardianPhone: "",
        sport: "Basketball",
        phone: "09170001122",
        email: "limit@example.com",
        heightCm: 180,
        weightKg: 75,
        standingReachCm: 235,
        currentVerticalIn: 28,
        rimStatus: "Touch Rim",
        takeoffStyle: "Two-Foot Jumper",
        sourceChannel: "web",
        socialHandle: "",
        injuryNotes: "",
      },
      "manual"
    );
    assert.equal(b1.ok, true);

    const dup = await createBookingRecord(
      {
        programId: "assessment",
        date: dLimit1,
        time: "10:00 AM",
        coachId: "flight",
        method: "gcash",
        paymentReference: "DUPREF-888111",
        fullName: "Other Athlete",
        age: 21,
        guardianConsent: true,
        guardianName: "",
        guardianPhone: "",
        sport: "Basketball",
        phone: "09179990011",
        email: "other@example.com",
        heightCm: 180,
        weightKg: 75,
        standingReachCm: 235,
        currentVerticalIn: 28,
        rimStatus: "Touch Rim",
        takeoffStyle: "Two-Foot Jumper",
        sourceChannel: "web",
        socialHandle: "",
        injuryNotes: "",
      },
      "manual"
    );
    assert.equal(dup.ok, false);
    assert.equal(dup.status, 409);

    const b2 = await createBookingRecord(
      {
        programId: "assessment",
        date: dLimit2,
        time: "8:00 AM",
        coachId: "flight",
        method: "maya",
        paymentReference: "UNIQ-REF-222222",
        fullName: "Hold Limit Athlete",
        age: 21,
        guardianConsent: true,
        guardianName: "",
        guardianPhone: "",
        sport: "Basketball",
        phone: "09170001122",
        email: "limit@example.com",
        heightCm: 180,
        weightKg: 75,
        standingReachCm: 235,
        currentVerticalIn: 28,
        rimStatus: "Touch Rim",
        takeoffStyle: "Two-Foot Jumper",
        sourceChannel: "web",
        socialHandle: "",
        injuryNotes: "",
      },
      "manual"
    );
    assert.equal(b2.ok, true);

    const b3 = await createBookingRecord(
      {
        programId: "assessment",
        date: dLimit3,
        time: "8:00 AM",
        coachId: "flight",
        method: "maya",
        paymentReference: "UNIQ-REF-333333",
        fullName: "Hold Limit Athlete",
        age: 21,
        guardianConsent: true,
        guardianName: "",
        guardianPhone: "",
        sport: "Basketball",
        phone: "09170001122",
        email: "limit@example.com",
        heightCm: 180,
        weightKg: 75,
        standingReachCm: 235,
        currentVerticalIn: 28,
        rimStatus: "Touch Rim",
        takeoffStyle: "Two-Foot Jumper",
        sourceChannel: "web",
        socialHandle: "",
        injuryNotes: "",
      },
      "manual"
    );
    assert.equal(b3.ok, false);
    assert.equal(b3.status, 429);
  });

  await runCase("Unpaid Portal cookie redacts PII, rejects 4-digit shortcuts, blocks mutations (403), and tracks OTP lockout", async () => {
    const created = await createBookingRecord(
      {
        programId: "assessment",
        date: nextOpenWeekdayIso(14),
        time: "9:00 AM",
        coachId: "flight",
        method: "gcash",
        paymentReference: "GCASH99887766",
        fullName: "Juan Dela Cruz",
        age: 19,
        guardianConsent: true,
        guardianName: "",
        guardianPhone: "",
        sport: "Basketball",
        phone: "09171234567",
        email: "juan@example.com",
        heightCm: 180,
        weightKg: 75,
        standingReachCm: 235,
        currentVerticalIn: 27.5,
        rimStatus: "Touch Rim",
        takeoffStyle: "Two-Foot Jumper",
        sourceChannel: "web",
        socialHandle: "",
        injuryNotes: "Patellar tenderness",
      },
      "manual"
    );
    assert.equal(created.ok, true);
    const code = created.booking.bookingNumber;
    assert.ok(/^FAZ-\d{6}-[A-Z0-9]{8}$/.test(code), `Expected 8-char random hex suffix, got ${code}`);

    // Unpaid lookup via credentials-mode endpoint rejects 4 digits and requires full PH phone + email
    const badShortReq = makeMockReq(
      "POST",
      "/api/portal",
      { "content-type": "application/json", origin: "http://127.0.0.1:8443" },
      JSON.stringify({ action: "lookup", bookingNumber: code, email: "juan@example.com", fullPhone: "4567", _startedAt: Date.now() - 5000 })
    );
    const badShortRes = makeMockRes();
    await portalHandler(badShortReq, badShortRes);
    await badShortRes.done;
    assert.equal(badShortRes.statusCode, 400);

    // Valid full credentials login sets signed HttpOnly cookie & redacts sensitive PII on unpaid status
    const okLoginReq = makeMockReq(
      "POST",
      "/api/portal",
      { "content-type": "application/json", origin: "http://127.0.0.1:8443" },
      JSON.stringify({
        action: "lookup",
        bookingNumber: code,
        email: "juan@example.com",
        fullPhone: "09171234567",
        _startedAt: Date.now() - 5000,
      })
    );
    const okLoginRes = makeMockRes();
    await portalHandler(okLoginReq, okLoginRes);
    await okLoginRes.done;
    assert.equal(okLoginRes.statusCode, 200);
    assert.equal(okLoginRes.json.portalEntitled, false);
    assert.equal(okLoginRes.json.booking.email, "");
    assert.equal(okLoginRes.json.booking.phone, "");
    assert.equal(okLoginRes.json.booking.injuryNotes, "");
    const portalCookie = extractCookiePair(okLoginRes.headers["set-cookie"]);
    assert.ok(portalCookie.startsWith("fa_zone_portal_session="));

    // Unpaid authenticated mutations still blocked with 403
    for (const actionBody of [
      { action: "toggle_drill", drillId: "p1-d1" },
      { action: "set_pain", score: 4, trackId: "patellar" },
      { action: "add_jump_log", verticalInches: 30 },
      { action: "submit_video", clipTitle: "Dunk try", videoUrlOrNote: "https://drive.google.com/clip" },
    ]) {
      const req = makeMockReq(
        "POST",
        "/api/portal",
        { "content-type": "application/json", origin: "http://127.0.0.1:8443", cookie: portalCookie },
        JSON.stringify(actionBody)
      );
      const res = makeMockRes();
      await portalHandler(req, res);
      await res.done;
      assert.equal(res.statusCode, 403, `Expected 403 for unpaid ${actionBody.action}`);
    }

    // Confirm paid -> unlocks mutations cleanly and stamps self-logged badge cleanly
    const confirmRes = await adminUpdateBookingStatus(created.booking.id, "PAID_CONFIRMED");
    assert.equal(confirmRes.updated, true);
    assert.equal(confirmRes.transitionedToPaid, true);

    const drillReq = makeMockReq(
      "POST",
      "/api/portal",
      { "content-type": "application/json", origin: "http://127.0.0.1:8443", cookie: portalCookie },
      JSON.stringify({ action: "toggle_drill", drillId: "p1-d1" })
    );
    const drillRes = makeMockRes();
    await portalHandler(drillReq, drillRes);
    await drillRes.done;
    assert.equal(drillRes.statusCode, 200);
    assert.equal(drillRes.json.portalEntitled, true);
    assert.ok(drillRes.json.booking.completedDrills.includes("p1-d1"));

    const selfLogReq = makeMockReq(
      "POST",
      "/api/portal",
      { "content-type": "application/json", origin: "http://127.0.0.1:8443", cookie: portalCookie },
      JSON.stringify({ action: "add_jump_log", verticalInches: 31.5 })
    );
    const selfLogRes = makeMockRes();
    await portalHandler(selfLogReq, selfLogRes);
    await selfLogRes.done;
    assert.equal(selfLogRes.statusCode, 200);
    const newestLog = selfLogRes.json.jumpLogs[selfLogRes.json.jumpLogs.length - 1];
    assert.equal(newestLog.coachVerified, false);

    // Email OTP issue, wrong-attempt lockout, and valid verify
    const otpIssued = await requestBookingPortalOtp(code, "juan@example.com");
    assert.equal(otpIssued.ok, true);
    assert.match(otpIssued.otpCode, /^\d{6}$/);
    const wrongOtp = otpIssued.otpCode === "000000" ? "999999" : "000000";
    for (let i = 0; i < 4; i++) {
      const badOtp = await verifyBookingPortalOtp(code, "juan@example.com", wrongOtp);
      assert.equal(badOtp.ok, false);
      assert.equal(badOtp.status, 401);
    }
    const lockOtp = await verifyBookingPortalOtp(code, "juan@example.com", wrongOtp);
    assert.equal(lockOtp.ok, false);
    assert.equal(lockOtp.status, 429);

    const otpIssued2 = await requestBookingPortalOtp(code, "juan@example.com");
    assert.equal(otpIssued2.ok, false); // cooldown or locked cleanly
  });

  await runCase("PayMongo PENDING_PAYMENT Web-Standard webhook settles idempotently, rejects short pay, expired releases slot", async () => {
    const rentalDate = nextOpenWeekdayIso(16);
    const res1 = await createBookingRecord(
      {
        programId: "halfcourt",
        date: rentalDate,
        time: "10:00 AM",
        coachId: "flight",
        method: "qrph",
        paymentReference: "",
        fullName: "Maria Clara",
        age: 22,
        guardianConsent: true,
        guardianName: "",
        guardianPhone: "",
        sport: "Half-Court Rental (1 Hour)",
        phone: "09182223344",
        email: "maria@example.com",
        heightCm: 0,
        weightKg: 0,
        standingReachCm: 0,
        currentVerticalIn: 0,
        rimStatus: "Court Rental",
        takeoffStyle: "Facility Reservation",
        sourceChannel: "web",
        socialHandle: "",
        injuryNotes: "",
      },
      "paymongo"
    );
    assert.equal(res1.ok, true);
    await attachPaymongoCheckout(res1.booking.bookingNumber, "cs_court_001");

    const lockedSlots = await getPublicSlotAvailability(rentalDate, "halfcourt");
    assert.equal(lockedSlots.slots["10:00 AM"].remaining, 0);

    const shortPay = await markBookingPaidFromGateway({
      bookingNumber: res1.booking.bookingNumber,
      checkoutSessionId: "cs_court_001",
      paymentId: "pay_short",
      eventId: "evt_short",
      paidAmountCentavos: 100,
    });
    assert.equal(shortPay.ok, false);
    assert.equal(shortPay.status, 400);

    const webhookPayload = JSON.stringify({
      data: {
        id: "evt_live_court_1",
        attributes: {
          type: "checkout_session.payment.paid",
          data: {
            id: "cs_court_001",
            type: "checkout_session",
            attributes: {
              reference_number: res1.booking.bookingNumber,
              payments: [{ id: "pay_ok_court_1", attributes: { status: "paid", amount: Math.round(res1.booking.totalAmountPhp * 100) } }],
            },
          },
        },
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", "whsec_fa_zone_test_secret_99").update(`${ts}.${webhookPayload}`, "utf8").digest("hex");

    const whReq = new Request("http://127.0.0.1:8443/api/paymongo-webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "paymongo-signature": `t=${ts},te=${sig},li=` },
      body: webhookPayload,
    });
    const whRes = await webhookPostHandler(whReq);
    assert.equal(whRes.status, 200);
    const whJson = await whRes.json();
    assert.equal(whJson.outcome, "paid");
    assert.equal(whJson.alreadyPaid, false);

    // Replay returns alreadyPaid: true
    const whReq2 = new Request("http://127.0.0.1:8443/api/paymongo-webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "paymongo-signature": `t=${ts},te=${sig},li=` },
      body: webhookPayload,
    });
    const whRes2 = await webhookPostHandler(whReq2);
    assert.equal((await whRes2.json()).alreadyPaid, true);

    // GET /api/bookings via X-Ticket-Token header verifies PAID_CONFIRMED without leaking PII
    const tk = createTicketViewToken(res1.booking.bookingNumber);
    assert.equal(verifyTicketViewToken(res1.booking.bookingNumber, tk), true);
    const passReq = makeMockReq("GET", `/api/bookings?bookingNumber=${encodeURIComponent(res1.booking.bookingNumber)}`, {
      "x-ticket-token": tk,
    });
    const passRes = makeMockRes();
    await bookingsHandler(passReq, passRes);
    await passRes.done;
    assert.equal(passRes.statusCode, 200);
    assert.equal(passRes.json.pass.status, "PAID_CONFIRMED");
    assert.equal(passRes.json.pass.phone, undefined);

    // Expired hold releases slot
    const res2 = await createBookingRecord(
      {
        programId: "halfcourt",
        date: rentalDate,
        time: "2:00 PM",
        coachId: "flight",
        method: "maya",
        paymentReference: "",
        fullName: "Marco Santos",
        age: 24,
        guardianConsent: true,
        guardianName: "",
        guardianPhone: "",
        sport: "Half-Court Rental (1 Hour)",
        phone: "09195556677",
        email: "marco@example.com",
        heightCm: 0,
        weightKg: 0,
        standingReachCm: 0,
        currentVerticalIn: 0,
        rimStatus: "Court Rental",
        takeoffStyle: "Facility Reservation",
        sourceChannel: "web",
        socialHandle: "",
        injuryNotes: "",
      },
      "paymongo"
    );
    assert.equal(res2.ok, true);
    await markBookingExpiredOrCancelled(res2.booking.bookingNumber, null, "EXPIRED");
    const afterExpire = await getPublicSlotAvailability(rentalDate, "halfcourt");
    assert.equal(afterExpire.slots["2:00 PM"].remaining, 1);
  });

  await runCase("Admin security, cross-origin check, strict resolve boolean, and minimal public /api/health", async () => {
    const hReq = makeMockReq("GET", "/api/health");
    const hRes = makeMockRes();
    await healthHandler(hReq, hRes);
    await hRes.done;
    assert.equal(hRes.statusCode, 200);
    assert.equal(hRes.json.paymentMode, "paymongo");
    assert.equal(hRes.json.portalAuthMode, "credentials");
    assert.equal(hRes.json.storageMode, undefined);
    assert.equal(hRes.json.paymongoWebhookConfigured, undefined);

    // Email sandbox check: Resend without verified custom domain cannot enable customer OTP
    process.env.RESEND_API_KEY = "re_test_123";
    process.env.MAIL_FROM = "FA Zone <onboarding@resend.dev>";
    assert.equal(getEmailDeliveryConfig().canDeliverToCustomers, false);
    process.env.SMTP_USER = "coach@gmail.com";
    process.env.SMTP_PASS = "abcd efgh ijkl mnop";
    assert.equal(getEmailDeliveryConfig().canDeliverToCustomers, true);

    // Cross-origin POST to /api/admin and /api/portal returns 403
    const csrfReq = makeMockReq(
      "POST",
      "/api/admin",
      { "content-type": "application/json", origin: "https://evil.example" },
      JSON.stringify({ action: "login", password: "CoachTestPassword#2026" })
    );
    const csrfRes = makeMockRes();
    await adminHandler(csrfReq, csrfRes);
    await csrfRes.done;
    assert.equal(csrfRes.statusCode, 403);

    const csrfPortalReq = makeMockReq(
      "POST",
      "/api/portal",
      { "content-type": "application/json", origin: "https://evil.example" },
      JSON.stringify({ action: "session" })
    );
    const csrfPortalRes = makeMockRes();
    await portalHandler(csrfPortalReq, csrfPortalRes);
    await csrfPortalRes.done;
    assert.equal(csrfPortalRes.statusCode, 403);

    // Valid coach login + resolve_inquiry string coercion rejected cleanly + 404 on unknown ID
    const loginReq = makeMockReq(
      "POST",
      "/api/admin",
      { "content-type": "application/json", origin: "http://127.0.0.1:8443" },
      JSON.stringify({ action: "login", password: "CoachTestPassword#2026" })
    );
    const loginRes = makeMockRes();
    await adminHandler(loginReq, loginRes);
    await loginRes.done;
    assert.equal(loginRes.statusCode, 200);
    const adminCookie = extractCookiePair(loginRes.headers["set-cookie"]);

    const badResolveReq = makeMockReq(
      "POST",
      "/api/admin",
      { "content-type": "application/json", origin: "http://127.0.0.1:8443", cookie: adminCookie },
      JSON.stringify({ action: "resolve_inquiry", id: "inq_1", resolved: "false" })
    );
    const badResolveRes = makeMockRes();
    await adminHandler(badResolveReq, badResolveRes);
    await badResolveRes.done;
    assert.equal(badResolveRes.statusCode, 400);

    const missingStatusReq = makeMockReq(
      "POST",
      "/api/admin",
      { "content-type": "application/json", origin: "http://127.0.0.1:8443", cookie: adminCookie },
      JSON.stringify({ action: "update_status", id: "nonexistent-id", status: "PAID_CONFIRMED" })
    );
    const missingStatusRes = makeMockRes();
    await adminHandler(missingStatusReq, missingStatusRes);
    await missingStatusRes.done;
    assert.equal(missingStatusRes.statusCode, 404);
  });

  console.log(`\nALL PAYMENT & SECURITY TESTS PASSED (${passed} suites).`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
