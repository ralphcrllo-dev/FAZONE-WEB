# FA Zone: System & Product Specification (`SPECS.md`)

## 1. Founders, Business Context, and Scope

- **Co-Founder & Head Performance Coach:** Coach Flight Albiso
- **Assistant Coach & System Architect:** Coach Ralph Carillo (Jay Ralph Carillo, BSIT Student, Basketball Dunker, Jump Program Specialist)
- **Assistant Coach:** Coach Chen Mendoza
- **Coaching Roster:** Coach Flight Albiso (Head Coach), Coach Ralph Carillo (Assistant Coach), Coach Chen Mendoza (Assistant Coach)
- **Business Entity:** FA Zone (Physical Gym Facility + Vertical Jump Training System)
- **Target Athlete Scope:** Ages **16 to 30** (High school varsity, collegiate hoopers and spikers, commercial league players, weekend athletes chasing their first dunk or higher net touch)
- **Core Operational Problem:** Inquiries arrive across Facebook Page, Messenger, Instagram, TikTok, and gym walk-ins. Manual DM replies cannot scale to onboard every client, schedule facility capacity, verify payment screenshots, and deliver jump programs.
- **System Goal:** Consolidate all social and walk-in traffic into one web application where athletes aged 16 to 30 book gym sessions, purchase or unlock structured vertical jump programs, pay through low-fee PayMongo rails, and track vertical leap gains without waiting for manual chat replies.

---

## 2. Active Engineering & Design Standards

1. **Prose Standard (`hardikpandya/stop-slop`):**
   - Active voice with human actors (`Coach Flight Albiso`, `Jay Ralph Carillo`, `You`).
   - Zero adverbs, zero binary contrasts, zero em-dashes, zero throat-clearing openers.
   - Specific athletic terminology: standing reach, penultimate stride, two-foot plant, one-foot takeoff, tendon stiffness, approach vertical.
2. **UI Quality Standard (`pbakaus/impeccable`):**
   - Eliminate fake live counters, unanchored decorative icon tiles, nested cards inside cards, low-contrast muted text, and heavy desaturation filters on court photography.
   - Maintain `PRODUCT.md` and `DESIGN.md` in the repository root to enforce visual consistency.
3. **Requirements Alignment (`mattpocock/skills` / `grill-me`):**
   - Resolve every branch of the design decision tree through structured frontier rounds before writing production application code.
4. **AI Second Memory (`mnemosyne-oss/mnemosyne`):**
   - Local SQLite BEAM database (`mnemosyne-memory v4.0.0`) initialized at `scratch/mnemosyne.db` and `~/.hermes/mnemosyne/data/mnemosyne.db`, persisting project decisions, founder context, and architecture constraints across sessions.

---

## 3. Audit of Existing Figma Make Prototype (`FA_Zone_updated.zip`)

The uploaded React 19 + Vite + Tailwind CSS v4 prototype provides 7 hash routes (`#/`, `#/book`, `#/payment`, `#/success`, `#/dashboard`, `#/directory`, `#/contact`). Our subagent audit identified three categories of defects that must be fixed before production.

### 3.1 Business & Age-Scope Mismatches
| File & Line | Prototype Defect | Required Correction |
| :--- | :--- | :--- |
| `src/config.ts:47-52` | Hardcodes fictional `Coach Rey` | Replace with **Coach Flight Albiso**, **Coach Ralph Carillo**, and **Coach Chen Mendoza** |
| `src/App.tsx:39-45` | Includes `Youth Athlete (Ages 10-15)` program card | Replace with **First-Dunk & Rim Attack (Ages 16-30)** led by Coach Ralph Carillo |
| `src/pages/Booking.tsx:33, 280` | Validates age between `5` and `80` (`min={5} max={80}`) | Restrict age input and validator to `16` through `30` |
| `src/App.tsx:404-408` | Includes `JANELLE S. - PARENT` testimonial | Remove parent testimonial; replace with a 16-30 Filipino athlete profile |
| `src/App.tsx:265, 333, 362-367` | Uses Western placeholder names (`Malik R.`, `Devin C.`, `Darius M.`) | Replace with real FA Zone athlete metrics or verified Filipino athlete profiles |
| `src/config.ts:32-43` | Renders developer instructions on public Directory page (`"Add the nearest mall or main road here"`) | Replace with real FA Zone facility address, landmarks, parking, and transit instructions |
| `src/pages/Contact.tsx:18` | Uses `mailto:` redirect that breaks inside IG/TikTok/Messenger browsers | Replace with in-app inquiry + instant booking funnel stored in database |

### 3.2 UI Slop To Remove (`pbakaus/impeccable`)
| File & Line | UI Slop Pattern | Action |
| :--- | :--- | :--- |
| `src/App.tsx:175-190` | Fake `36.2" LIVE JUMP` CSS oscillating line and fake `528 athletes training inside the zone` pulsing ticker | Remove fake live tickers; show real facility operating hours, next open session slot, and verified vertical jump gains |
| `src/data.ts:168-175` | Deterministic string hash `slotsLeft()` that marks ~28% of time slots as `"Full"` | Replace with real database slot capacity (`max_capacity - booked_count - locked_count`) |
| `src/index.css:4-65` | Loads `Poppins`, `Lexend`, and `League Spartan` from internal `static.figma.com` URLs with colon syntax (`"Poppins:Bold"`) | Load self-hosted or standard Google Fonts (`League Spartan` or `Space Grotesk` display + `Plus Jakarta Sans` or `DM Sans` body) with valid CSS font-family declarations |
| `src/index.css:141-157` & `src/app.css:83` | Glass pill header crowds 9 nav items and hides desktop navigation below `1312px` (`82rem`) | Consolidate top navigation to 5 core destinations (`Programs`, `Book Session`, `Athlete Portal`, `Location`, `Coaches`) visible at `1024px` (`64rem`) |
| `src/index.css:919` | 3D perspective tilt (`transform: perspective(70rem) rotateY(-3deg)`) on dashboard preview | Flatten to clean architectural grid alignment |
| `src/pages/Dashboard.tsx` & `src/components/AdminShowcase.tsx` | Triple-nested cards (`--fa-gray` inside `--fa-gray-raised` inside `--fa-black`) and decorative icon tiles above every heading | Flatten hierarchy to a single card surface with border dividers and tabular numerals (`font-variant-numeric: tabular-nums`) |
| `src/index.css:250, 620, 666` & `src/app.css:1549` | Desaturates all athlete photography (`saturate(0.25)`) and inverts Google Maps (`invert(0.92)`) | Restore natural court color on athlete photos and readable street colors on the facility map |
| `src/App.tsx:330, 400, 671` | Dead UI elements (non-clickable dashboard tabs, fake `WATCH STORY` button, dead `Privacy / Terms` text) | Make every interactive-looking control functional or remove it |

### 3.3 Copywriting Slop To Rewrite (`hardikpandya/stop-slop`)
- Remove binary contrasts in `src/App.tsx` (`"built around the demands of your game, not generic workouts"`, `"Proof, not promises"`, `"I didn't just jump higher. I became a more confident, complete athlete"`, `"More than a gym"`, `"Stop guessing. Start training"`).
- Remove meta-prototype disclaimers in `src/pages/Dashboard.tsx:132` (`"Numbers here are sample data for the prototype"`) and `src/components/AdminShowcase.tsx:13`.

---

## 4. Omnichannel Intake & Built-In Booking Program Architecture

To solve the bottleneck where Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza cannot answer every message across platforms, all social channels route into a single conversion and onboarding flow.

```mermaid
flowchart LR
    FB["Facebook Page & Messenger Auto-Reply"] --> Intake["FA Zone Web App /#/book?src=channel"]
    IG["Instagram Bio & Story Links"] --> Intake
    TT["TikTok Bio Link"] --> Intake
    WI["Gym Front Desk Walk-In QR"] --> Intake
    Intake --> PathChoice{"Athlete Selects Mode"}
    PathChoice -->|In-Person Gym| SlotLock["15-Min Atomic Slot Hold"]
    PathChoice -->|Remote / Hybrid| ProgSelect["Built-In Jump Program Tier"]
    SlotLock --> PayMongo["PayMongo Checkout (QR Ph 1.5% Default)"]
    ProgSelect --> PayMongo
    PayMongo --> Webhook["PayMongo Webhook Verification"]
    Webhook --> Portal["Instant Athlete Portal + Workout Unlock + Gym QR Pass"]
    Webhook --> Roster["Coach Flight, Coach Ralph & Coach Chen Live Admin Roster"]
```

### 4.1 Three Service Modes inside the Built-In Book Program
1. **In-Person Facility Sessions (Gym Facility Booking):**
   - **Vertical Jump & Reach Assessment (60 min):** Standing reach, countermovement jump, approach vertical test, and knee/landing screening at the gym.
   - **Jump Lab Group Session (90 min, Max 8 Athletes):** Coached plyometrics, approach mechanics, and lower-body strength pods.
   - **1-on-1 Private Coaching (60 min):** Direct session with Coach Flight Albiso, Coach Ralph Carillo, or Coach Chen Mendoza.
2. **Built-In Digital Jump Program (Self-Serve Online Program):**
   - Built for out-of-town clients or athletes who cannot visit the gym daily.
   - Instant unlock of structured 4-week or 8-week vertical jump training blocks (video demonstrations by Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza, sets, reps, plyo contact counts, and weekly vertical test logging) the moment PayMongo confirms payment.
3. **Hybrid Pass (Digital Jump Program + Gym Facility Credits):**
   - Combines the 4-week or 8-week structured jump program in the Athlete Portal with scheduled in-person gym check-ins.

### 4.2 Intake Fields Collected at Booking (Ages 16 to 30)
- **Identity & Contact:** Full Name, Age (`16-30`), Mobile Number (`+639...`), Email, Platform Source (`Messenger`, `Instagram`, `TikTok`, `Facebook`, `Walk-In`), Social Handle (to link prior DMs).
- **Athletic Profile:** Primary Sport (`Basketball`, `Volleyball`), Height (cm), Weight (kg), Standing Reach (cm, optional if booking assessment), Current Rim/Net Touch Status (`Below Backboard`, `Backboard/Net`, `Rim Grazer`, `Consistent Dunker`), Jump Takeoff Style (`One-Foot`, `Two-Foot`, `Unsure`), Knee/Ankle Injury History.

---

## 5. PayMongo Low-Fee Payment Gateway Specification

### 5.1 PayMongo Fee Comparison & Rail Selection
PayMongo charges 12% VAT on top of base processing fees. The table below shows effective VAT-inclusive rates so pricing math in `src/data.ts` and backend checkout stays exact:

| Payment Method | PayMongo Rail ID | Base Fee | Effective Fee (incl. 12% VAT) | Priority Strategy for FA Zone |
| :--- | :--- | :--- | :--- | :--- |
| **QR Ph (Standard)** *(GCash, Maya, BPI, UnionBank, BDO, GoTyme, SeaBank)* | `qrph` | 1.34% | **1.50%** | **Default Recommended Rail** (40% cheaper than direct GCash redirect; works with every PH wallet and bank app) |
| **Direct Online Banking (BPI / UnionBank)** | `dob`, `dob_ubp` | 0.71% (₱13.39 min) | **0.80% or ₱15.00** | **Best for Full Jump Programs / Multi-Session Bundles >= ₱1,875** |
| **Maya One-Tap Redirect** | `paymaya` | 1.79% | **2.00%** | Secondary e-wallet option |
| **GrabPay** | `grab_pay` | 1.96% | **2.20%** | Optional e-wallet option |
| **GCash One-Tap Redirect** | `gcash` | 2.23% | **2.50%** | Secondary e-wallet option (+1.0% higher fee than scanning QR Ph inside GCash) |
| **Credit / Debit Cards (Visa / Mastercard)** | `card` | 3.125% + ₱13.39 | **3.50% + ₱15.00** | Optional for packages; pass through processing fee |
| **Cash on Site (Front Desk)** | Internal `cash_hold` | 0% | **0%** | Requires either a ₱100 QR Ph slot deposit or auto-expires 2 hours before session start |

### 5.2 Checkout & Webhook Lifecycle
1. **Slot Hold:** Athlete submits step 4 of `#/book`. Backend creates a `PENDING_PAYMENT` booking record with a 15-minute expiration timestamp (`hold_expires_at`), reserving 1 spot in `facility_slots`.
2. **Checkout Creation:** Backend calls `POST https://api.paymongo.com/v1/checkout_sessions` with `payment_method_types: ["qrph", "dob", "dob_ubp", "gcash", "paymaya"]`, amount in centavos, and `metadata: { booking_id, athlete_id, source_channel }`.
3. **Webhook Confirmation:** PayMongo posts `checkout_session.payment.paid` to `/api/webhooks/paymongo`. Backend verifies the `Paymongo-Signature` HMAC-SHA256 header, marks the booking `CONFIRMED`, generates the athlete's 6-character booking ticket (`FAZ-YYMMDD-XXXX`), and unlocks the athlete's training program in the dashboard.
4. **Hold Expiry Cleanup:** Unpaid holds expire after 15 minutes and return capacity to the time slot.

---

## 6. Database Schema (Supabase / PostgreSQL)

1. **`athletes`**: `id`, `full_name`, `age` (`CHECK (age BETWEEN 16 AND 30)`), `phone`, `email`, `sport`, `height_cm`, `weight_kg`, `standing_reach_cm`, `baseline_vertical_cm`, `current_vertical_cm`, `takeoff_style`, `injury_notes`, `source_channel`, `social_handle`, `no_show_strikes`, `created_at`
2. **`programs`**: `id`, `slug`, `name`, `mode` (`FACILITY_SESSION` | `DIGITAL_PROGRAM` | `HYBRID_PASS`), `price_centavos`, `duration_minutes`, `duration_weeks`, `max_capacity`, `lead_coach` (`COACH_FLIGHT` | `COACH_RALPH` | `COACH_CHEN` | `ALL_COACHES`), `is_active`
3. **`facility_slots`**: `id`, `program_id`, `slot_date`, `start_time`, `end_time`, `coach_assigned`, `max_capacity`, `booked_count`, `locked_count`
4. **`bookings`**: `id`, `booking_number`, `athlete_id`, `program_id`, `slot_id`, `status` (`PENDING_PAYMENT` | `CONFIRMED` | `CASH_HOLD` | `CHECKED_IN` | `CANCELLED` | `EXPIRED`), `hold_expires_at`, `checked_in_at`, `created_at`
5. **`program_workouts`**: `id`, `program_id`, `week_number`, `day_number`, `title`, `focus_area`, `video_url`, `drills_json` (exercise name, sets, reps, rest, coaching cue)
6. **`enrollments`**: `id`, `athlete_id`, `program_id`, `current_week`, `sessions_remaining`, `status`, `unlocked_at`
7. **`payments`**: `id`, `booking_id`, `enrollment_id`, `paymongo_checkout_id`, `paymongo_payment_id`, `rail_used`, `base_centavos`, `fee_centavos`, `total_centavos`, `status`, `paid_at`
8. **`jump_logs`**: `id`, `athlete_id`, `recorded_date`, `vertical_inches`, `standing_reach_cm`, `max_touch_cm`, `video_link`, `coach_author` (`Coach Flight Albiso` | `Coach Ralph Carillo` | `Coach Chen Mendoza`), `coach_note`

---

## 7. Multi-Agent Implementation & Testing Plan (Post-Alignment)

Once you confirm the open decisions in the `grill-me` interview below, we will deploy parallel subagents to construct and verify the system:

1. **Agent 1 (Workspace & Design System Setup):** Extract and clean the prototype into `c:\Users\Ralph\Downloads\FA ZONE WEB`, write `PRODUCT.md` and `DESIGN.md`, fix font loading, and strip all 14 `impeccable` UI slop patterns.
2. **Agent 2 (Stop-Slop Content & Brand Localization):** Replace all placeholder copy, Western names, `Coach Rey` references, and out-of-scope youth sections with verified copy for **Coach Flight Albiso**, **Coach Ralph Carillo**, and **Coach Chen Mendoza** targeting ages 16 to 30.
3. **Agent 3 (Built-In Book Program & Omnichannel Funnel):** Upgrade `Booking.tsx` and `Dashboard.tsx` with 16-30 age enforcement, social source tracking (`Messenger/IG/TikTok/Walk-In`), real capacity state, coach selection (**Coach Flight Albiso**, **Coach Ralph Carillo**, **Coach Chen Mendoza**), and the built-in vertical jump workout program viewer.
4. **Agent 4 (PayMongo Low-Fee Checkout & Coach Admin Portal):** Implement the PayMongo fee-tier engine (`QR Ph 1.5%` default, `DOB`, `GCash/Maya`, `Cash Hold`), Checkout Session creation handler, webhook verification service, and functional Coach Admin Roster for Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza.
5. **Agent 5 (Browser QA & Impeccable Audit Verification):** Run the live Vite server, test every booking and payment flow end-to-end in the browser, verify mobile viewport ergonomics for IG/TikTok in-app browsers, and run `impeccable` / `stop-slop` verification checks.
