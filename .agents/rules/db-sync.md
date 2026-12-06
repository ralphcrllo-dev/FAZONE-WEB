# FA Zone Database Sync Rule

Whenever you add, edit, or remove anything in `shared/catalog.ts`, `src/config.ts`, `src/data.ts`, `api/_lib/store.ts`, `api/_lib/security.ts`, or `supabase/schema.sql`:

1. Read `.agents/skills/db-sync/SKILL.md`.
2. Update `supabase/schema.sql` and generate `supabase/migrations/latest_catalog_sync.sql` by running `node scripts/sync-db.mjs` (plus add a descriptive column/table migration under `supabase/migrations/` if any new columns or tables were added).
3. Verify `node scripts/check-db-sync.mjs` passes with zero drift before finishing.
4. For catalog row updates (prices, durations, capacities, soft-deactivating removed offerings), confirm runtime sync via `syncCatalogProgramsToSupabase()` in `api/_lib/store.ts`. For DDL changes (`ALTER TABLE`, new columns, new tables, RLS), apply via Supabase MCP if signed in or present the migration SQL clearly to the user.
