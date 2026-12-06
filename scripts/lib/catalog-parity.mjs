import fs from "node:fs";
import path from "node:path";

export function readRepoFile(repoRoot, relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), "utf8");
}

function escapeSql(value) {
  return String(value).replace(/'/g, "''");
}

export function extractTsStringArray(source, constName) {
  const re = new RegExp(`export const ${constName}[^=]*=\\s*\\[([\\s\\S]*?)\\]`, "m");
  const match = source.match(re);
  if (!match || !match[1]) {
    throw new Error(`Could not parse array ${constName} from shared/catalog.ts`);
  }
  return Array.from(match[1].matchAll(/"([^"]+)"/g), (m) => m[1]);
}

export function extractTsStringUnion(source, typeName) {
  const re = new RegExp(`export type ${typeName}\\s*=([\\s\\S]*?);`, "m");
  const match = source.match(re);
  if (!match || !match[1]) {
    throw new Error(`Could not parse union ${typeName}`);
  }
  return Array.from(match[1].matchAll(/"([^"]+)"/g), (m) => m[1]);
}

export function extractCatalogPrograms(source) {
  const blockMatch = source.match(/export const CATALOG_PROGRAMS[^=]*=\s*\[([\s\S]*?)\]\s*as const;/m);
  if (!blockMatch || !blockMatch[1]) {
    throw new Error("Could not parse CATALOG_PROGRAMS array from shared/catalog.ts");
  }

  const block = blockMatch[1];
  const objectMatches = block.match(/\{[\s\S]*?\}/g) ?? [];
  const programs = objectMatches.map((objText) => {
    const strField = (key) => {
      const m = objText.match(new RegExp(`${key}:\\s*"([^"]*)"`));
      if (!m) throw new Error(`Missing string field "${key}" in CATALOG_PROGRAMS item:\n${objText}`);
      return m[1];
    };
    const numField = (key) => {
      const m = objText.match(new RegExp(`${key}:\\s*(-?\\d+(?:\\.\\d+)?)`));
      if (!m) throw new Error(`Missing numeric field "${key}" in CATALOG_PROGRAMS item:\n${objText}`);
      return Number(m[1]);
    };

    const pricePhp = numField("pricePhp");
    return {
      id: strField("id"),
      name: strField("name"),
      mode: strField("mode"),
      pricePhp,
      priceCentavos: Math.round(pricePhp * 100),
      duration: strField("duration"),
      maxCapacity: numField("maxCapacity"),
      includedGymCredits: numField("includedGymCredits"),
      defaultCoachId: strField("defaultCoachId"),
    };
  });

  if (programs.length === 0) {
    throw new Error("Parsed 0 programs from CATALOG_PROGRAMS");
  }
  return programs;
}

export function readWebsiteDbModel(repoRoot) {
  const catalogSrc = readRepoFile(repoRoot, "shared/catalog.ts");
  const storeSrc = readRepoFile(repoRoot, "api/_lib/store.ts");

  return {
    programs: extractCatalogPrograms(catalogSrc),
    programModes: extractTsStringUnion(catalogSrc, "ProgramMode"),
    coachIds: extractTsStringArray(catalogSrc, "VALID_COACH_IDS"),
    payMethods: extractTsStringArray(catalogSrc, "VALID_PAY_METHODS"),
    sourceChannels: extractTsStringArray(catalogSrc, "VALID_SOURCE_CHANNELS"),
    painTracks: extractTsStringArray(catalogSrc, "VALID_PAIN_TRACKS"),
    bookingStatuses: extractTsStringUnion(storeSrc, "BookingRecordStatus"),
  };
}

export function extractSqlInValues(sql, anchorRegex) {
  const match = sql.match(anchorRegex);
  if (!match || !match[1]) return null;
  return Array.from(match[1].matchAll(/'([^']+)'/g), (m) => m[1]);
}

export function extractSqlSeededPrograms(sql) {
  const match = sql.match(
    /insert into public\.programs\s*\([^)]+\)\s*values([\s\S]*?)on conflict \(id\) do update set/i
  );
  if (!match || !match[1]) return [];

  const rows = [];
  const tupleRe =
    /\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*(\d+)\s*,\s*'((?:[^']|'')*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^']|'')*)'\s*,\s*(true|false)\s*\)/gi;
  for (const m of match[1].matchAll(tupleRe)) {
    const unesc = (s) => s.replace(/''/g, "'");
    rows.push({
      id: unesc(m[1]),
      name: unesc(m[2]),
      mode: unesc(m[3]),
      priceCentavos: Number(m[4]),
      duration: unesc(m[5]),
      maxCapacity: Number(m[6]),
      includedGymCredits: Number(m[7]),
      defaultCoachId: unesc(m[8]),
      isActive: m[9].toLowerCase() === "true",
    });
  }
  return rows;
}

export function checkSchemaParity(repoRoot) {
  const model = readWebsiteDbModel(repoRoot);
  const schemaSql = readRepoFile(repoRoot, "supabase/schema.sql");
  const issues = [];

  const verifySet = (label, expectedList, actualList) => {
    if (!actualList) {
      issues.push(`Could not locate SQL CHECK values for ${label} in supabase/schema.sql.`);
      return;
    }
    const actualSet = new Set(actualList);
    for (const item of expectedList) {
      if (!actualSet.has(item)) {
        issues.push(`${label} in supabase/schema.sql is missing '${item}' from website code.`);
      }
    }
  };

  verifySet(
    "public.programs.mode",
    model.programModes,
    extractSqlInValues(schemaSql, /create table if not exists public\.programs[\s\S]*?mode text not null check\s*\(\s*mode in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.programs.lead_coach",
    model.coachIds,
    extractSqlInValues(schemaSql, /create table if not exists public\.programs[\s\S]*?lead_coach text not null check\s*\(\s*lead_coach in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.bookings.coach_id",
    model.coachIds,
    extractSqlInValues(schemaSql, /create table if not exists public\.bookings[\s\S]*?coach_id text not null check\s*\(\s*coach_id in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.jump_logs.coach_id",
    model.coachIds,
    extractSqlInValues(schemaSql, /create table if not exists public\.jump_logs[\s\S]*?coach_id text not null check\s*\(\s*coach_id in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.video_submissions.coach_id",
    model.coachIds,
    extractSqlInValues(schemaSql, /create table if not exists public\.video_submissions[\s\S]*?coach_id text not null check\s*\(\s*coach_id in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.bookings.payment_method",
    model.payMethods,
    extractSqlInValues(schemaSql, /payment_method text not null check\s*\(\s*payment_method in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.bookings.source_channel",
    model.sourceChannels,
    extractSqlInValues(schemaSql, /create table if not exists public\.bookings[\s\S]*?source_channel text not null default 'web' check\s*\(\s*source_channel in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.inquiries.source_channel",
    model.sourceChannels,
    extractSqlInValues(schemaSql, /create table if not exists public\.inquiries[\s\S]*?source_channel text not null default 'web' check\s*\(\s*source_channel in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.bookings.active_pain_track",
    model.painTracks,
    extractSqlInValues(schemaSql, /active_pain_track text not null default 'healthy' check\s*\(\s*active_pain_track in\s*\(([^)]+)\)/i)
  );
  verifySet(
    "public.bookings.status",
    model.bookingStatuses,
    extractSqlInValues(schemaSql, /status text not null default 'PENDING_VERIFICATION' check\s*\(\s*status in\s*\(([^)]+)\)/i)
  );

  const sqlPrograms = extractSqlSeededPrograms(schemaSql);
  const sqlById = new Map(sqlPrograms.map((p) => [p.id, p]));
  const websiteIds = new Set(model.programs.map((p) => p.id));

  for (const wp of model.programs) {
    const sp = sqlById.get(wp.id);
    if (!sp) {
      issues.push(`Program '${wp.id}' (${wp.name}) is missing from supabase/schema.sql seed.`);
      continue;
    }
    const fields = ["name", "mode", "priceCentavos", "duration", "maxCapacity", "includedGymCredits", "defaultCoachId"];
    for (const f of fields) {
      if (sp[f] !== wp[f]) {
        issues.push(`Program '${wp.id}' field '${f}' drifted: website='${wp[f]}' vs schema.sql='${sp[f]}'.`);
      }
    }
    if (!sp.isActive) {
      issues.push(`Program '${wp.id}' is marked is_active=false in supabase/schema.sql.`);
    }
  }

  for (const sp of sqlPrograms) {
    if (!websiteIds.has(sp.id) && sp.isActive) {
      issues.push(`Program '${sp.id}' was removed on the website but stays is_active=true in supabase/schema.sql.`);
    }
  }

  return { model, issues };
}

export function formatSqlStringList(items) {
  return items.map((x) => `'${escapeSql(x)}'`).join(", ");
}

export function buildProgramsSeedSql(programs) {
  const rowsSql = programs
    .map(
      (p) =>
        `  ('${escapeSql(p.id)}', '${escapeSql(p.name)}', '${escapeSql(p.mode)}', ${p.priceCentavos}, '${escapeSql(
          p.duration
        )}', ${p.maxCapacity}, ${p.includedGymCredits}, '${escapeSql(p.defaultCoachId)}', true)`
    )
    .join(",\n");

  return `-- Seed FA Zone Programs & Court Rentals
insert into public.programs (id, name, mode, price_centavos, duration_label, max_capacity, included_gym_credits, lead_coach, is_active)
values
${rowsSql}
on conflict (id) do update set
  name = excluded.name,
  mode = excluded.mode,
  price_centavos = excluded.price_centavos,
  duration_label = excluded.duration_label,
  max_capacity = excluded.max_capacity,
  included_gym_credits = excluded.included_gym_credits,
  lead_coach = excluded.lead_coach,
  is_active = excluded.is_active;`;
}

export function buildSyncMigrationSql(model) {
  const activeIdsList = formatSqlStringList(model.programs.map((p) => p.id));
  const mergedStatuses = Array.from(new Set([...model.bookingStatuses, "PENDING_PAYMENT", "EXPIRED"]));

  return `-- Auto-generated by scripts/sync-db.mjs from shared/catalog.ts + api/_lib/store.ts
-- Safe, idempotent sync migration for FA Zone Supabase (preserves existing bookings via soft-deactivation).

alter table public.programs
  drop constraint if exists programs_mode_check,
  add constraint programs_mode_check
  check (mode in (${formatSqlStringList(model.programModes)}));

alter table public.programs
  drop constraint if exists programs_lead_coach_check,
  add constraint programs_lead_coach_check
  check (lead_coach in (${formatSqlStringList(model.coachIds)}));

alter table public.bookings
  drop constraint if exists bookings_coach_id_check,
  add constraint bookings_coach_id_check
  check (coach_id in (${formatSqlStringList(model.coachIds)}));

alter table public.bookings
  drop constraint if exists bookings_payment_method_check,
  add constraint bookings_payment_method_check
  check (payment_method in (${formatSqlStringList(model.payMethods)}));

alter table public.bookings
  drop constraint if exists bookings_source_channel_check,
  add constraint bookings_source_channel_check
  check (source_channel in (${formatSqlStringList(model.sourceChannels)}));

alter table public.bookings
  drop constraint if exists bookings_active_pain_track_check,
  add constraint bookings_active_pain_track_check
  check (active_pain_track in (${formatSqlStringList(model.painTracks)}));

alter table public.bookings
  drop constraint if exists bookings_status_check,
  add constraint bookings_status_check
  check (status in (${formatSqlStringList(mergedStatuses)}));

alter table public.jump_logs
  drop constraint if exists jump_logs_coach_id_check,
  add constraint jump_logs_coach_id_check
  check (coach_id in (${formatSqlStringList(model.coachIds)}));

alter table public.video_submissions
  drop constraint if exists video_submissions_coach_id_check,
  add constraint video_submissions_coach_id_check
  check (coach_id in (${formatSqlStringList(model.coachIds)}));

alter table public.inquiries
  drop constraint if exists inquiries_source_channel_check,
  add constraint inquiries_source_channel_check
  check (source_channel in (${formatSqlStringList(model.sourceChannels)}));

${buildProgramsSeedSql(model.programs)}

-- Soft-deactivate any removed website offerings without breaking historical booking foreign keys
update public.programs
set is_active = false
where id not in (${activeIdsList})
  and is_active = true;
`;
}
