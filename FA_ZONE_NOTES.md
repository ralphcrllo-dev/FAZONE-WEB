# FA Zone Operations & Configuration Notes

## Routes (Hash-based SPA)
`#/` home · `#/book` booking · `#/payment` checkout · `#/success` pass ticket · `#/dashboard` Athlete Portal · `#/directory` Thunderbird location · `#/contact` inquiry · `#/admin` Coach Admin · `#/measure` Jump Analyzer · `#/deficit` Deficit Test

## Live Business Details & Env Configuration
- All offerings, capacities, payment method IDs, and shared limits live in `shared/catalog.ts` (synced straight to SQL via `node scripts/sync-db.mjs` and checked via `node scripts/check-db-sync.mjs`).
- Payment & merchant display details live in `src/config.ts` and Vercel build vars (`VITE_QR_IMAGE_PATH`, `VITE_QR_ACCOUNT_NAME`, `VITE_QR_ACCOUNT_NUMBER`, `VITE_GCASH_*`, `VITE_MAYA_*`, `VITE_BANK_*`, `VITE_FAZONE_PHONE`, `VITE_FAZONE_EMAIL`).
- Payments settle 100% online (`QR Ph`, `GCash`, `Maya`, `InstaPay / PESONet Bank Transfer`) under Zero-DTI `PAYMENT_MODE=manual`. Cash Hold is disabled across all offerings.
- Transactional emails (`api/_lib/email.ts`) support direct Gmail SMTPS (`SMTP_USER`, `SMTP_PASS`) with no custom domain required, or Resend REST (`RESEND_API_KEY`, `MAIL_FROM`).
- Jump Analyzer (`#/measure`) processes camera feeds and uploaded jump clips on-device in the browser without uploading video files.
