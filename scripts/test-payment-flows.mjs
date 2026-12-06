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
export { default as portalHandler } from ${JSON.stringify(path.join(repoRoot, "api/portal.ts"))};
export { default as webhookHandler } from ${JSON.stringify(path.join(repoRoot, "api/paymongo-webhook.ts"))};
export { default as bookingsHandler } from ${JSON.stringify(path.join(repoRoot, "api/bookings.ts"))};
export { default as healthHandler } from ${JSON.stringify(path.join(repoRoot, "api/health.ts"))};
`;

const entryPath = path.join(tmpDir, "entry.ts");
const outPath = path.join(tmpDir, "bundle.mjs");
fs.writeFileSync(entryPath, testEntrySource, "utf8");

function makeMockReq(method, url, headers = {}, bodyStr = null) {
  const stream = Readable.from(bodyStr !== null ? [Buffer.from(bodyStr, "utf8")] : []);
  return Object.assign(stream, {
    method,
    url,
    headers,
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

  // Ensure pure in-memory isolated runs without external Supabase calls
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SESSION_SIGNING_SECRET = "test-signing-secret-fa-zone-123456";
  process.env.PAYMONGO_SECRET_KEY = "sk_test_mock_fa_zone_secret";
  process.env.PAYMONGO_WEBHOOK_SECRET = "whsec_fa_zone_test_secret_99";
  process.env.PAYMENT_MODE = "paymongo";

  const mod = await import(pathToFileURL(outPath).href);
  const {
    verifyPaymongoWebhookSignature,
    parsePaymongoWebhookEvent,
    createTicketViewToken,
    verifyTicketViewToken,
    createBookingRecord,
    attachPaymongoCheckout,
    getPublicSlotAvailability,
    lookupAthletePortalData,
    adminUpdateBookingStatus,
    markBookingPaidFromGateway,
    markBookingExpiredOrCancelled,
    portalHandler,
    webhookHandler,
    bookingsHandler,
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

  await runCase("PayMongo webhook event parser extracts checkout_session.payment.paid & expired", async () => {
    const paidPayload = JSON.stringify({
      data: {
        id: "evt_paid_100",
        attributes: {
          type: "checkout_session.payment.paid",
          data: {
            id: "cs_test_xyz",
            type: "checkout_session",
            attributes: {
              reference_number: "FAZ-261210-AA11",
              metadata: { booking_number: "FAZ-261210-AA11" },
              payments: [{ id: "pay_real_123", attributes: { status: "paid", amount: 85000 } }],
            },
          },
        },
      },
    });
    const parsedPaid = parsePaymongoWebhookEvent(paidPayload);
    assert.ok(parsedPaid);
    assert.equal(parsedPaid.outcome, "paid");
    assert.equal(parsedPaid.bookingNumber, "FAZ-261210-AA11");
    assert.equal(parsedPaid.checkoutSessionId, "cs_test_xyz");
    assert.equal(parsedPaid.paymentId, "pay_real_123");
    assert.equal(parsedPaid.paidAmountCentavos, 85000);

    const expiredPayload = JSON.stringify({
      data: {
        id: "evt_exp_101",
        attributes: {
          type: "checkout_session.expired",
          data: {
            id: "cs_test_exp",
            type: "checkout_session",
            attributes: { reference_number: "FAZ-261210-BB22" },
          },
        },
      },
    });
    const parsedExp = parsePaymongoWebhookEvent(expiredPayload);
    assert.ok(parsedExp);
    assert.equal(parsedExp.outcome, "expired");
    assert.equal(parsedExp.bookingNumber, "FAZ-261210-BB22");
  });

  await runCase("Signed ticket view token validates exact bookingNumber and rejects tampering", async () => {
    const token = createTicketViewToken("FAZ-261210-T123");
    assert.ok(token);
    assert.equal(verifyTicketViewToken("faz-261210-t123", token), true);
    assert.equal(verifyTicketViewToken("FAZ-261210-T999", token), false);
    assert.equal(verifyTicketViewToken("FAZ-261210-T123", token.slice(0, -2) + "00"), false);
  });

  await runCase("Unpaid bookings allow read-only lookup (portalEntitled: false) and return HTTP 403 on all mutations", async () => {
    const futureDate = "2027-06-15"; // Tuesday
    const created = await createBookingRecord(
      {
        programId: "assessment",
        date: futureDate,
        time: "9:00 AM",
        coachId: "flight",
        method: "gcash",
        paymentReference: "GCASH99887766",
        fullName: "Juan Dela Cruz",
        age: 19,
        guardianConsent: false,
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
        injuryNotes: "",
      },
      "manual"
    );
    assert.equal(created.ok, true);
    const code = created.booking.bookingNumber;

    const lookupData = await lookupAthletePortalData(code, "4567");
    assert.ok(lookupData);
    assert.equal(lookupData.portalEntitled, false);
    assert.equal(lookupData.jumpLogs.length, 0);
    assert.ok(lookupData.portalNotice?.includes("Payment verification pending"));

    for (const actionBody of [
      { action: "toggle_drill", bookingNumber: code, contactVerify: "4567", drillId: "p1-d1" },
      { action: "set_pain", bookingNumber: code, contactVerify: "4567", score: 4, trackId: "patellar" },
      { action: "add_jump_log", bookingNumber: code, contactVerify: "4567", verticalInches: 30 },
      {
        action: "submit_video",
        bookingNumber: code,
        contactVerify: "4567",
        clipTitle: "Dunk try",
        videoUrlOrNote: "https://drive.google.com/clip",
      },
    ]) {
      const req = makeMockReq("POST", "/api/portal", { "content-type": "application/json" }, JSON.stringify(actionBody));
      const res = makeMockRes();
      await portalHandler(req, res);
      await res.done;
      assert.equal(res.statusCode, 403, `Expected 403 for unpaid ${actionBody.action}`);
    }

    // Coach confirms booking -> Portal mutations unlock cleanly (HTTP 200)
    const okConfirm = await adminUpdateBookingStatus(created.booking.id, "PAID_CONFIRMED");
    assert.equal(okConfirm, true);

    const unlockedReq = makeMockReq(
      "POST",
      "/api/portal",
      { "content-type": "application/json" },
      JSON.stringify({ action: "toggle_drill", bookingNumber: code, contactVerify: "juan@example.com", drillId: "p1-d1" })
    );
    const unlockedRes = makeMockRes();
    await portalHandler(unlockedReq, unlockedRes);
    await unlockedRes.done;
    assert.equal(unlockedRes.statusCode, 200);
    assert.equal(unlockedRes.json.portalEntitled, true);
    assert.ok(unlockedRes.json.booking.completedDrills.includes("p1-d1"));
  });

  await runCase("PayMongo PENDING_PAYMENT court hold reserves slot, webhook settles idempotently, expired releases slot", async () => {
    const rentalDate = "2027-06-16"; // Wednesday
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
        guardianConsent: false,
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
    assert.equal(res1.booking.status, "PENDING_PAYMENT");
    await attachPaymongoCheckout(res1.booking.bookingNumber, "cs_court_001");

    const lockedSlots = await getPublicSlotAvailability(rentalDate, "halfcourt");
    assert.equal(lockedSlots.slots["10:00 AM"].remaining, 0);

    // Reject tampered partial amount payment
    const shortPay = await markBookingPaidFromGateway({
      bookingNumber: res1.booking.bookingNumber,
      checkoutSessionId: "cs_court_001",
      paymentId: "pay_short",
      eventId: "evt_short",
      paidAmountCentavos: 100,
    });
    assert.equal(shortPay.ok, false);
    assert.equal(shortPay.status, 400);

    // Live webhook POST to /api/paymongo-webhook marks PAID_CONFIRMED & idempotent replay returns alreadyPaid: true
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

    const whReq = makeMockReq(
      "POST",
      "/api/paymongo-webhook",
      { "content-type": "application/json", "paymongo-signature": `t=${ts},te=${sig},li=` },
      webhookPayload
    );
    const whRes = makeMockRes();
    await webhookHandler(whReq, whRes);
    await whRes.done;
    assert.equal(whRes.statusCode, 200);
    assert.equal(whRes.json.outcome, "paid");
    assert.equal(whRes.json.alreadyPaid, false);

    // Replay same webhook -> idempotent alreadyPaid: true
    const whReq2 = makeMockReq(
      "POST",
      "/api/paymongo-webhook",
      { "content-type": "application/json", "paymongo-signature": `t=${ts},te=${sig},li=` },
      webhookPayload
    );
    const whRes2 = makeMockRes();
    await webhookHandler(whReq2, whRes2);
    await whRes2.done;
    assert.equal(whRes2.statusCode, 200);
    assert.equal(whRes2.json.alreadyPaid, true);

    // GET /api/bookings with signed token verifies PAID_CONFIRMED + portalEntitled: true without PII
    const tk = createTicketViewToken(res1.booking.bookingNumber);
    const passReq = makeMockReq(
      "GET",
      `/api/bookings?bookingNumber=${encodeURIComponent(res1.booking.bookingNumber)}&token=${encodeURIComponent(tk)}`,
      {}
    );
    const passRes = makeMockRes();
    await bookingsHandler(passReq, passRes);
    await passRes.done;
    assert.equal(passRes.statusCode, 200);
    assert.equal(passRes.json.pass.status, "PAID_CONFIRMED");
    assert.equal(passRes.json.pass.portalEntitled, true);
    assert.equal(passRes.json.pass.phone, undefined);

    // Test expired checkout hold releases another slot back to open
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
        guardianConsent: false,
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
    const beforeExpire = await getPublicSlotAvailability(rentalDate, "halfcourt");
    assert.equal(beforeExpire.slots["2:00 PM"].remaining, 0);

    await markBookingExpiredOrCancelled(res2.booking.bookingNumber, null, "EXPIRED");
    const afterExpire = await getPublicSlotAvailability(rentalDate, "halfcourt");
    assert.equal(afterExpire.slots["2:00 PM"].remaining, 1);
  });

  await runCase("/api/health reports paymentMode telemetry correctly", async () => {
    const req = makeMockReq("GET", "/api/health");
    const res = makeMockRes();
    await healthHandler(req, res);
    await res.done;
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.paymentMode, "paymongo");
    assert.equal(res.json.paymongoConfigured, true);
    assert.equal(res.json.paymongoTestMode, true);
    assert.equal(res.json.paymongoWebhookConfigured, true);
  });

  console.log(`\nALL PAYMENT TESTS PASSED (${passed} suites).`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
