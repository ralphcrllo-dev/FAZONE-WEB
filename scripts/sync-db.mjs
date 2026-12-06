import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildProgramsSeedSql,
  buildSyncMigrationSql,
  checkSchemaParity,
  formatSqlStringList,
  readRepoFile,
} from "./lib/catalog-parity.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function loadEnvOverrides() {
  const env = { ...process.env };
  for (const envName of [".env.local", ".env"]) {
    const filePath = path.join(repoRoot, envName);
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith("\"") && val.endsWith("\"")) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!env[key] && val) env[key] = val;
    }
  }
  return env;
}

function updateSchemaSql(model) {
  let sql = readRepoFile(repoRoot, "supabase/schema.sql");
  const mergedStatuses = Array.from(new Set([...model.bookingStatuses, "PENDING_PAYMENT", "EXPIRED"]));

  sql = sql.replace(
    /(create table if not exists public\.programs[\s\S]*?mode text not null check\s*\(\s*mode in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.programModes)}$2`
  );
  sql = sql.replace(
    /(create table if not exists public\.programs[\s\S]*?lead_coach text not null check\s*\(\s*lead_coach in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.coachIds)}$2`
  );
  sql = sql.replace(
    /(create table if not exists public\.bookings[\s\S]*?coach_id text not null check\s*\(\s*coach_id in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.coachIds)}$2`
  );
  sql = sql.replace(
    /(payment_method text not null check\s*\(\s*payment_method in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.payMethods)}$2`
  );
  sql = sql.replace(
    /(create table if not exists public\.bookings[\s\S]*?source_channel text not null default 'web' check\s*\(\s*source_channel in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.sourceChannels)}$2`
  );
  sql = sql.replace(
    /(active_pain_track text not null default 'healthy' check\s*\(\s*active_pain_track in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.painTracks)}$2`
  );
  sql = sql.replace(
    /(status text not null default 'PENDING_VERIFICATION' check\s*\(\s*status in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(mergedStatuses)}$2`
  );
  sql = sql.replace(
    /(create table if not exists public\.jump_logs[\s\S]*?coach_id text not null check\s*\(\s*coach_id in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.coachIds)}$2`
  );
  sql = sql.replace(
    /(create table if not exists public\.video_submissions[\s\S]*?coach_id text not null check\s*\(\s*coach_id in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.coachIds)}$2`
  );
  sql = sql.replace(
    /(create table if not exists public\.inquiries[\s\S]*?source_channel text not null default 'web' check\s*\(\s*source_channel in\s*\()[^)]+(\))/i,
    `$1${formatSqlStringList(model.sourceChannels)}$2`
  );

  const seedRegex = /-- Seed FA Zone Programs & Court Rentals[\s\S]*?on conflict \(id\) do update set[\s\S]*?is_active = excluded\.is_active;/i;
  if (!seedRegex.test(sql)) {
    throw new Error("Could not locate seeded programs SQL block inside supabase/schema.sql");
  }
  sql = sql.replace(seedRegex, buildProgramsSeedSql(model.programs));
  fs.writeFileSync(path.join(repoRoot, "supabase/schema.sql"), sql, "utf8");
}

async function syncLiveCatalogIfConfigured(model) {
  const env = loadEnvOverrides();
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    console.log("DB_SYNC_LIVE: Skipped local push (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not in local .env; Vercel auto-syncs catalog on deploy).");
    return;
  }

  const isJwt = key.split(".").length === 3;
  const sbHeaders = {
    apikey: key,
    ...(isJwt ? { Authorization: `Bearer ${key}` } : {}),
    "Content-Type": "application/json",
  };

  const rows = model.programs.map((p) => ({
    id: p.id,
    name: p.name,
    mode: p.mode,
    price_centavos: p.priceCentavos,
    duration_label: p.duration,
    max_capacity: p.maxCapacity,
    included_gym_credits: p.includedGymCredits,
    lead_coach: p.defaultCoachId,
    is_active: true,
  }));

  const upsertResp = await fetch(`${url}/rest/v1/programs?on_conflict=id`, {
    method: "POST",
    headers: { ...sbHeaders, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
  if (!upsertResp.ok) {
    const err = await upsertResp.text();
    throw new Error(`Supabase catalog upsert failed (${upsertResp.status}): ${err}`);
  }

  const listResp = await fetch(`${url}/rest/v1/programs?select=id,is_active`, { headers: sbHeaders });
  if (listResp.ok) {
    const existing = await listResp.json();
    const activeIds = new Set(model.programs.map((p) => p.id));
    for (const row of existing) {
      if (row.is_active && !activeIds.has(row.id)) {
        const qs = new URLSearchParams({ id: `eq.${row.id}` });
        await fetch(`${url}/rest/v1/programs?${qs.toString()}`, {
          method: "PATCH",
          headers: sbHeaders,
          body: JSON.stringify({ is_active: false }),
        });
      }
    }
  }
  console.log(`DB_SYNC_LIVE: Synced ${rows.length} programs directly to Supabase REST API.`);
}

const initial = checkSchemaParity(repoRoot);
updateSchemaSql(initial.model);

const migrationsDir = path.join(repoRoot, "supabase/migrations");
fs.mkdirSync(migrationsDir, { recursive: true });
const syncSqlPath = path.join(migrationsDir, "latest_catalog_sync.sql");
fs.writeFileSync(syncSqlPath, buildSyncMigrationSql(initial.model), "utf8");

const afterCheck = checkSchemaParity(repoRoot);
if (afterCheck.issues.length > 0) {
  console.error("DB_SYNC_ERROR: Schema parity check failed after sync:");
  for (const issue of afterCheck.issues) console.error(` - ${issue}`);
  process.exit(1);
}

console.log(`DB_SYNC_FILES: Updated supabase/schema.sql and supabase/migrations/latest_catalog_sync.sql (${afterCheck.model.programs.length} programs).`);
await syncLiveCatalogIfConfigured(afterCheck.model);
