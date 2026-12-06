import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkSchemaParity } from "./lib/catalog-parity.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const { model, issues } = checkSchemaParity(repoRoot);

if (issues.length > 0) {
  console.error("DB_SYNC_CHECK: DRIFT DETECTED");
  for (const issue of issues) {
    console.error(` - ${issue}`);
  }
  console.error("Run `npm run db:sync` (or `node scripts/sync-db.mjs`) to update supabase/schema.sql and generate supabase/migrations/latest_catalog_sync.sql.");
  process.exit(1);
}

console.log(
  `DB_SYNC_CHECK: PASS (${model.programs.length} programs, ${model.coachIds.length} coaches, ${model.payMethods.length} payment methods in parity with supabase/schema.sql)`
);
