# FA Zone Operations & Configuration Notes

## Routes (Hash-based SPA)
`#/` home showcase · `#/login` sign in · `#/register` create account · `#/enroll` one-time enrollment intake · `#/payment` online checkout · `#/success` payment pass ticket · `#/app` paid Training App (online & offline PWA) · `#/measure` Jump & RSI Analyzer · `#/deficit` Free Deficit Test · `#/contact` inquiry · `#/admin` Coach Admin

## Live Business Details & Env Configuration
- Canonical offering & enums live in `shared/catalog.ts` (`jump-foundation`, ₱499 default, synced to SQL via `node scripts/sync-db.mjs` and checked via `node scripts/check-db-sync.mjs`).
- Payment & merchant display details live in `src/config.ts` and Vercel build vars (`VITE_QR_IMAGE_PATH`, `VITE_QR_ACCOUNT_NAME`, `VITE_QR_ACCOUNT_NUMBER`, `VITE_GCASH_*`, `VITE_MAYA_*`, `VITE_BANK_*`, `VITE_FAZONE_PHONE`, `VITE_FAZONE_EMAIL`).
- Payments settle 100% online (`QR Ph`, `GCash`, `Maya`, `InstaPay / PESONet Bank Transfer`) under Zero-DTI `PAYMENT_MODE=manual`. Cash Hold is disabled.
- Transactional emails (`api/_lib/email.ts`) support direct Gmail SMTPS (`SMTP_USER`, `SMTP_PASS`) or Resend REST (`RESEND_API_KEY`, `MAIL_FROM`).
- Jump Analyzer (`#/measure`) and Training App (`#/app`) store workout logs, jump clips, and check-ins on-device inside IndexedDB (`fazone-offline-db`) so everything keeps working when signal drops.
