# FA Zone: Product Context (`PRODUCT.md`)

## Product Overview
FA Zone is a physical vertical jump performance facility, multi-sport court rental space, and online training portal in **Thunderbird, North Caloocan, Metro Manila**. Training and court bookings welcome basketball, volleyball, and pickleball athletes of all ages (`4–99`), with required parent or legal guardian details for anyone under 18.

## Founders & Coaching Roster
- **Coach Flight Albiso**: Co-Founder & Head Jump Performance Coach
- **Coach Ralph Carillo**: Assistant Coach (Basketball Dunker trained by Coach Flight Albiso & BSIT System Architect)
- **Coach Chen Mendoza**: Assistant Coach (Basketball Dunker trained and developed by Coach Flight Albiso alongside Coach Ralph Carillo)

## Target Audience
- Age bracket: **All ages (`4–99`, no minimum age restriction)**; athletes under 18 require parent/guardian name, mobile number, and explicit guardian consent on both Booking and Contact forms.
- Sports: Basketball (guards, wings, rim chasers, dunkers), Volleyball (spikers, middle blockers, opposites), and Pickleball court groups.
- Acquisition channels: Facebook Page, Messenger, Instagram, TikTok, Website Search, and Gym Walk-Ins.

## Core Offerings & Policies (100% Online Payment)
1. **Omnichannel Self-Serve Booking (`#/book`)**: Athletes and court renters pick one of 7 offerings (in-person evaluations, clinics, 1-on-1 private coaching, the 8-Week Digital Jump Program, the 8-Week Hybrid Pass, Pickleball Court Rental, or Half-Court Rental), lock an open Monday-to-Saturday hour (`8:00 AM - 8:00 PM` Asia/Manila), complete athlete/guardian intake plus RA 10173 & Physical Liability consent, and proceed to online payment.
2. **100% Online Zero-DTI E-Wallet & Bank Checkout (`#/payment`)**: Cash Hold is disabled across all offerings. Clients settle 100% online at `0%` extra surcharge via **QR Ph, GCash, Maya, or InstaPay/PESONet Bank Transfer** and submit their unique transaction reference number for coach confirmation. *(PayMongo API integration stays disabled in `PAYMENT_MODE=manual` until business/DTI registration is connected.)*
3. **OTP-Protected Athlete Portal (`#/dashboard`)**: After payment confirmation (`PAID_CONFIRMED` or `CHECKED_IN`), athletes unlock their 8-Week Curriculum (Phases 1-3), tendon pain tracks, self/coach jump progression logs, and video technique queue using a high-entropy ticket code (`FAZ-YYMMDD-XXXXXXXX`) and a 6-digit email OTP (or full verified credentials when mail delivery is unconfigured).
4. **Transactional Email Notifications**: When Gmail SMTP (or Resend with a verified custom domain) is configured in Vercel, FA Zone emails the athlete ticket receipt, payment-confirmation Portal unlock notice, OTP codes, and instant coach alerts on new bookings and inquiries.
5. **Coach Admin Console (`#/admin`)**: Coaches review paginated booking queues, prevent duplicate reference reuse, log verified Vertec measurements (`coach_verified = true`), review video clips, inspect Thunderbird hour-by-hour court locks, and copy social intake scripts.

## Platform
Web (`React 19 + Vite + TypeScript + Tailwind CSS v4 + Vercel Serverless API + Supabase PostgreSQL`)
