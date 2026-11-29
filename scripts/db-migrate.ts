/**
 * Apply pending migrations in supabase/migrations to the hosted project over HTTPS
 * (Supabase Management API), and record them where the Supabase CLI does
 * (supabase_migrations.schema_migrations), so `supabase db push` agrees afterwards.
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_… pnpm db:migrate          apply what's pending
 *   SUPABASE_ACCESS_TOKEN=sbp_… pnpm db:migrate --status  list applied / pending
 *
 * Prefer `npx supabase db push` where a direct Postgres connection works; this is for hosts
 * that only allow HTTPS. Each migration and its record are one transaction.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { managementSql, sqlLiteral } from "./lib/management";

const DIR = join(__dirname, "..", "supabase", "migrations");

async function main() {
  const statusOnly = process.argv.includes("--status");
  await managementSql(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key, statements text[], name text);
  `);
  const applied = new Set(
    (
      await managementSql<{ version: string }>(
        "select version from supabase_migrations.schema_migrations",
      )
    ).map((r) => r.version),
  );
  const files = readdirSync(DIR)
    .filter((f) => /^\d{14}_.+\.sql$/.test(f))
    .sort();
  for (const file of files) {
    const version = file.slice(0, 14);
    const name = file.slice(15, -4);
    if (applied.has(version)) {
      console.log(`applied  ${file}`);
      continue;
    }
    if (statusOnly) {
      console.log(`pending  ${file}`);
      continue;
    }
    const sql = readFileSync(join(DIR, file), "utf8");
    await managementSql(
      `${sql}\n;\ninsert into supabase_migrations.schema_migrations (version, name, statements) values (${sqlLiteral(version)}, ${sqlLiteral(name)}, array[${sqlLiteral(sql)}]);`,
    );
    console.log(`APPLIED  ${file}`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
