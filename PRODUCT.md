# FA Zone: Product Context (`PRODUCT.md`)

## Product Overview
FA Zone is an online jump performance platform and dual online/offline installable training app based out of **Thunderbird, North Caloocan, Metro Manila**. Athletes of all ages (`4-99`, with required parent or legal guardian details under 18) can access one unified performance system covering **Beginner**, **Intermediate**, and **Advanced** vertical jump training.

## Founders & Coaching Roster
- **Coach Flight Albiso**: Co-Founder & Head Jump Performance Coach
- **Coach Ralph Carillo**: Assistant Coach (Basketball Dunker trained by Coach Flight Albiso & BSIT System Architect)
- **Coach Chen Mendoza**: Assistant Coach (Basketball Dunker trained by Coach Flight Albiso alongside Coach Ralph Carillo)

## Target Audience
- Age bracket: **All ages (`4-99`, no minimum age restriction)**; athletes under 18 require parent/guardian name, mobile number, and explicit guardian consent during account signup and checkout.
- Sports: Basketball (guards, wings, rim chasers, dunkers), Volleyball (spikers, middle blockers, opposites), and court athletes seeking measurable vertical jump and landing resilience.
- Acquisition channels: Facebook Page, Messenger, Instagram, TikTok, Website Search, and Front Desk QR.

## Core Offerings & Policies (100% Online Payment -> Account App Unlock)
1. **Online Showcase Website (`#/`) & Free Deficit Test (`#/deficit`)**: Introduces the 3-tier vertical jump architecture, interactive app walkthrough, expandable training science, North Caloocan coaching staff, and free strength-vs-elasticity deficit diagnosis.
2. **Athlete Accounts (`#/register`, `#/login`) & One-Time Paywall Gate (`#/app`)**: Athletes sign up and sign in with email and password (`scrypt` salted hash + signed `HttpOnly` session cookie). Unpaid accounts (`has_paid_access = false`) remain locked from the training app until they complete the single one-time website payment (**₱499**, `jump-foundation`).
3. **100% Online Zero-DTI Checkout (`#/enroll`, `#/payment`)**: Settled online with `0%` athlete surcharge via **QR Ph, GCash, Maya, or InstaPay/PESONet Bank Transfer** (`CASH_HOLD_ENABLED = false`; dormant PayMongo adapter kept isolated behind `PAYMENT_MODE=paymongo`).
4. **Dual Online & Offline PWA App (`#/app`)**: Once payment is confirmed by Coach Admin (`#/admin`, setting `has_paid_access = true`), the 5-tab app (`Today`, `Workouts`, `Analyzer`, `Recovery`, `Progress`) precaches core assets via `/sw.js`, saves workouts, jump tests, video clips, and sleep/fueling check-ins locally in `IndexedDB` even when Wi-Fi or mobile data drops out, and syncs to Supabase when reconnected.
5. **Transactional Email Notifications**: Sends payment ticket receipts, Coach Admin unlock confirmations, 6-digit password reset / OTP codes, and Coach Inbox alerts.

## Platform
Web & Installable PWA (`React 19 + Vite + TypeScript + Tailwind CSS v4 + Vercel Serverless API + Supabase PostgreSQL + IndexedDB + Service Worker`)
