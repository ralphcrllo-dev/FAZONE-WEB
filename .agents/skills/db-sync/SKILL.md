---
name: db-sync
description: >-
  Use whenever adding, updating, or removing website offerings, prices,
  coaches, booking fields, payment methods, source channels, tendon tracks, or
  database-backed APIs in FA Zone. Keeps TypeScript catalogs, supabase/schema.sql,
  supabase/migrations/latest_catalog_sync.sql, and live Supabase synchronized.
---

# FA Zone Database Auto-Sync Agent Runbook

When website data models or booking/admin features change, follow this procedure
to ensure Supabase PostgreSQL never drifts out of sync with website code.

## Trigger Files

Check this workflow whenever any of these files are modified:
- `shared/catalog.ts` (programs, prices, court rentals, modes, coaches, pay methods, source channels, tendon tracks)
- `src/config.ts` / `src/data.ts`
- `api/_lib/store.ts` / `api/_lib/security.ts`
- `supabase/schema.sql`

## Steps

1. **Check Parity & Sync Artifacts**
   Run the local drift detector and SQL sync generator:
   ```bash
   node scripts/check-db-sync.mjs
   node scripts/sync-db.mjs
   ```
   This updates `supabase/schema.sql` and writes the idempotent SQL migration at
   `supabase/migrations/latest_catalog_sync.sql` (`ALTER TABLE` constraint updates,
   program upserts, and safe `is_active = false` soft-deactivation).

2. **Classify the Change**
   - **Catalog row change only** (adding a clinic/program using an existing `ProgramMode` and `CoachId`, editing prices/durations/capacities, or removing an offering):
     `api/_lib/store.ts` automatically runs `syncCatalogProgramsToSupabase()` against
     Supabase `public.programs` on Vercel server requests using `SUPABASE_SERVICE_ROLE_KEY`.
   - **Schema / DDL / New Column / Constraint / RLS change** (new table, new column in `bookings`/`jump_logs`/`video_submissions`/`inquiries`, new `ProgramMode`, or new `CoachId`):
     1. Load the `supabase` and `supabase-postgres-best-practices` skills.
     2. Edit `supabase/schema.sql` and create a descriptive idempotent SQL migration in `supabase/migrations/`.
     3. Apply via Supabase MCP (`execute_sql` / `apply_migration`) if connected, or clearly give the user the exact migration SQL to run in Supabase SQL Editor.

3. **Safety Guardrails**
   - Never hard-delete rows from `public.programs` (`bookings.program_id` has a foreign key). Always use `is_active = false`.
   - Never relax or expose RLS policies on PII tables (`bookings`, `jump_logs`, `video_submissions`, `inquiries`).
   - Run `tsc --noEmit`, `vite build`, and `node scripts/check-db-sync.mjs` after all edits.
