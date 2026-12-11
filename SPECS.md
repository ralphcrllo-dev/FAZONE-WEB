# FA Zone: System & Product Specification (`SPECS.md`)

## 1. Founders, Business Context, and Scope

- **Co-Founder & Head Performance Coach:** Coach Flight Albiso
- **Assistant Coach & System Architect:** Coach Ralph Carillo (Jay Ralph Carillo, BSIT, Basketball Dunker, Jump Program Specialist)
- **Assistant Coach:** Coach Chen Mendoza
- **Facility Location:** FA Zone Athletic Performance Facility, Thunderbird, North Caloocan, Metro Manila 1420
- **Operating Schedule:** Monday to Saturday, `8:00 AM - 8:00 PM` (`Asia/Manila`); closed Sundays (Digital Athlete Portal remains accessible 24/7).
- **Target Athlete Scope:** **All ages (`4–99`, zero minimum age restriction)**. Any athlete or inquiry submitter under 18 must provide Parent/Guardian Full Name, Parent/Guardian Mobile Number, and explicit guardian consent under Philippine Data Privacy Act (`RA 10173`).
- **System Goal:** Route Messenger, Instagram, TikTok, Facebook, Google Search, and Thunderbird walk-in clients into one secure booking, payment-verification, email-notification, and Athlete Portal training system.

---

## 2. Active Offerings (`shared/catalog.ts`)

| ID | Offering | Mode | Price (PHP) | Slot Capacity | Gym Credits |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `assessment` | Vertical Jump & Reach Assessment (60 min) | `FACILITY_SESSION` | ₱500 | 2 | 1 |
| `training` | First-Dunk & Rim Attack Clinic (90 min) | `FACILITY_SESSION` | ₱1,200 | 2 | 1 |
| `private` | 1-on-1 Private Flight Coaching (60 min) | `FACILITY_SESSION` | ₱2,000 | 1 | 1 |
| `digital` | 8-Week Built-In Digital Jump Program (8 Weeks) | `DIGITAL_PROGRAM` | ₱1,499 | 99 (`Instant Portal Unlock`) | 0 |
| `hybrid` | 8-Week Hybrid Flight Pass (8 Weeks + 4 Sessions) | `HYBRID_PASS` | ₱3,499 | 2 | 4 |
| `pickleball` | Pickleball Court Rental (60 min, 5-10 players) | `COURT_RENTAL` | ₱300 | 1 (exclusive court hour) | 0 |
| `halfcourt` | Basketball Half-Court Rental (60 min, up to 8 players) | `COURT_RENTAL` | ₱300 | 1 (exclusive court hour) | 0 |

Physical slots enforce mutual exclusion at Thunderbird: any active `COURT_RENTAL` blocks coaching slots at that hour, and any active coaching session blocks `COURT_RENTAL` and conflicting coaching programs.

---

## 3. Payment & Settlement Architecture (100% Online, Zero-DTI Active)

1. **No Cash Hold Option:** `CASH_HOLD` is disabled across all bookings (in-person, digital, hybrid, and court rentals settle 100% online).
2. **Active Online Manual Transfer Rails (`PAYMENT_MODE=manual`):**
   - `qrph`: QR Ph Merchant Transfer (`0%` extra athlete surcharge)
   - `gcash`: GCash App Transfer (`0%` extra surcharge)
   - `maya`: Maya Wallet Transfer (`0%` extra surcharge)
   - `dob`: InstaPay / PESONet Bank Transfer (`0%` extra surcharge)
3. **Anti-Fraud & Inventory Rules:**
   - Unique active `payment_reference` enforcement (`idx_bookings_unique_payment_ref`, HTTP `409` on duplicate reuse).
   - Maximum `2` concurrent unpaid active bookings (`PENDING_VERIFICATION` / `PENDING_PAYMENT`) per mobile number or email.
   - Server-side rate limiting, Turnstile verification, and atomic PostgreSQL reservation RPC (`create_booking_atomic` using `pg_advisory_xact_lock`).
4. **Dormant PayMongo v2 Adapter:** `api/checkout.ts` and `api/paymongo-webhook.ts` remain isolated behind `PAYMENT_MODE=paymongo` and inactive until business/DTI registration is completed.

---

## 4. Transactional Emails & Athlete Portal Security

1. **Zero-Dependency Email Adapter (`api/_lib/email.ts`):**
   - Primary without a custom domain: Direct TLS SMTPS (`smtp.gmail.com:465`) using a free Gmail account + Google App Password (`SMTP_USER`, `SMTP_PASS`).
   - Secondary with custom domain DNS: Resend REST API (`RESEND_API_KEY`, `MAIL_FROM`).
   - Email triggers: Athlete ticket receipt on booking creation (`FAZ-YYMMDD-XXXXXXXX`), Payment Verified / Portal Unlocked notice, 6-digit Portal login OTP codes, and Coach Inbox Alerts (`COACH_ALERT_EMAIL`) for new bookings and contact inquiries.
2. **Athlete Portal Authentication (`/api/portal`):**
   - Booking numbers carry 32-bit hex randomness (`FAZ-YYMMDD-XXXXXXXX`, `randomBytes(4)`).
   - Login uses a 6-digit single-use Email OTP (`10 min` TTL, max `5` attempts before `15 min` lockout) when email delivery is configured, or Turnstile + Ticket Code + Registered Email + Full Mobile Number otherwise.
   - Authenticated portal state lives inside a signed `HttpOnly; SameSite=Strict; Secure` cookie (`fa_zone_portal_session`), not raw `sessionStorage` PII, and `Sign Out` clears client buffers.
   - Unpaid tickets allow view-only ticket status inspection (phone/email/health notes redacted) while locking Phases 2-3, drill saves, pain tracks, jump logs, and clip reviews (`HTTP 403`).

---

## 5. Privacy, Consent & Engineering Standards

- **RA 10173 & Minor Compliance:** Explicit required opt-in checkboxes cover Sensitive Personal Information (`injury_notes`, pain scores, age) and Physical Assumption-of-Risk / Non-Medical Waiver / Refund Terms with stored `consent_accepted_at`. Users under 18 must supply `guardian_name`, `guardian_phone`, and `guardian_consent` on both `#/book` and `#/contact`.
- **Admin Security:** Formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) are neutralized in CSV exports; `/api/admin` paginates records (`limit`/`offset`); `jump_logs` distinguish `coach_verified = true` from athlete self-entries.
- **Database Schema (`supabase/schema.sql`):** Core tables `programs`, `bookings`, `jump_logs`, `video_submissions`, and `inquiries` protected by PostgreSQL RLS and `revoke all` from `anon`/`authenticated`.
- **Editorial & Engineering Standards:** Follow `stop-slop` (zero adverbs, zero em dashes, active voice), Tailwind CSS v4 + clean architecture (`shared/catalog.ts` parity enforced by `scripts/check-db-sync.mjs`).
