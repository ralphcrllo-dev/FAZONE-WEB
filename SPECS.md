# FA Zone: System & Product Specification (`SPECS.md`)

## 1. Founders, Business Context, and Scope

- **Co-Founder & Head Performance Coach:** Coach Flight Albiso
- **Assistant Coach & System Architect:** Coach Ralph Carillo (Jay Ralph Carillo, BSIT, Basketball Dunker, Jump Program Specialist)
- **Assistant Coach:** Coach Chen Mendoza
- **Facility Reference:** Thunderbird, North Caloocan, Metro Manila 1420 (8:00 AM - 8:00 PM Mon-Sat; Digital App 24/7 online & offline)
- **Target Athlete Scope:** **All ages (`4-99`, zero minimum age restriction)**. Any athlete under 18 must provide Parent/Guardian Full Name, Parent/Guardian Mobile Number, and explicit guardian consent under the Philippine Data Privacy Act (`RA 10173`).

---

## 2. Active Offerings (`shared/catalog.ts`)

| ID | Offering | Mode | Default Price (PHP) | Access Scope |
| :--- | :--- | :--- | :--- | :--- |
| `jump-foundation` | FA Zone Jump Performance System | `DIGITAL_PROGRAM` | ₱499 (One-Time) | Lifetime account unlock for Beginner, Intermediate & Advanced (4 Weeks x 5 Days each) |

All 7 legacy facility session and court rental listings stay soft-deactivated (`is_active = false`) in `public.programs` to preserve historical booking foreign keys while focusing the website exclusively on the unified training app.

---

## 3. Account Auth, One-Time Payment Gate & Zero-DTI Settlement

1. **Account Auth (`/api/auth`):**
   - Email + password authentication using `crypto.scryptSync` + 16-byte random salt (`timingSafeEqual`).
   - Signed `HttpOnly; SameSite=Strict; Secure` cookie (`fa_zone_account_session`) plus OTP-based password reset (`request_reset`, `reset_password`).
   - Strict Paywall Rule (`athlete_accounts.has_paid_access boolean not null default false`): Unpaid accounts (`has_paid_access = false`) receive `HTTP 403` from `/api/portal` and see the locked paywall UI inside `#/app`.
2. **One-Time Online Settlement (`PAYMENT_MODE=manual`):**
   - `CASH_HOLD_ENABLED = false` across checkout.
   - Zero-surcharge online channels: `qrph`, `gcash`, `maya`, `dob`.
   - Duplicate active `payment_reference` blocked (`HTTP 409`); max `2` active unpaid holds per email/phone; atomic PostgreSQL creation (`create_booking_atomic` RPC).
   - Coach Admin (`#/admin`) clicking **Confirm paid** flips both `bookings.status = 'PAID_CONFIRMED'` and `athlete_accounts.has_paid_access = true`, unlocking `/api/portal` (`HTTP 200`) and `#/app`.

---

## 4. Dual Online & Offline App Architecture (`#/app`)

1. **Three-Tier Progression Engine (`src/data/exercises.ts`, `src/data/programSystem.ts`):**
   - **36 original FA Zone exercises** across **3 equipment tracks** (`Court/Bodyweight`, `Home Dumbbell`, `Full Gym`) and **3 scaling levels (`L1 / L2 / L3`)**.
   - **60 guided training days** (`beginner`, `intermediate`, `advanced` x 4 weeks x 5 days) with deterministic `advanceWorkoutDay()`, `applyGameDayModulation()` (-40% plyo contacts), `suggestNextLoad()` (overridable `kg`/`lb` increments), and automated `painSwaps` at joint soreness `>= 3/10`.
   - Original 60fps biomechanical SVG `<ExerciseMotionPlayer />` (`0.5x` slow-mo + local `IndexedDB media_blobs` form clip attachment).
2. **Offline Jump & RSI Analyzer (`src/pages/Measure.tsx`, `src/data/jumpPhysics.ts`):**
   - Camera live recording (`MediaRecorder`), uploaded clips, or calibrated samples at `30-240fps`, luminance-spike motion detection assist, matched protocol comparison (`CMJ`, `2-Ft Approach`, `1-Ft Approach`, `Drop RSI`), Sayers Peak Power (`W`), PNG HUD export, and `IndexedDB` persistence.
3. **Recovery, Sleep & PH Fueling (`src/data/recoveryEngine.ts`, `src/pages/RecoveryView.tsx`):**
   - Interactive Front/Posterior anatomical `<JointReadinessPicker />`, wake-time 5- and 6-cycle bedtime calculator, and bodyweight-calibrated Filipino meal macro recommendations.
4. **Offline Persistence & Sync (`src/db/fazoneDb.ts`, `public/sw.js`):**
   - Vite build injects all built `/assets/*` bundles into `dist/sw.js` precache manifest so `#/app` boots cleanly with no internet connection and flushes queued `IndexedDB` updates via `POST /api/portal { action: "sync_offline_state" }` once online.
