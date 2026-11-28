/**
 * Seed the "Dream Team" (Anna, Ben, Chloe · 2027 · US) into a Supabase project.
 *
 *   pnpm db:seed            # uses .env.local (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
 *   pnpm db:seed --fresh    # delete an existing Dream Team for these users first
 *
 * Uses the service role (bypasses RLS). Creates confirmed auth users anna@/ben@/chloe@example.com,
 * so you can sign in as any of them with the local Inbucket/Mailpit inbox (supabase start).
 * Idempotent: re-running without --fresh leaves an existing Dream Team alone.
 */
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import {
  DREAM_TEAM_PEOPLE,
  DREAM_TEAM_YEAR,
  dreamTeamAvailability,
} from "../lib/fixtures/dream-team";
import { getPublicHolidays } from "../lib/holidays";
import { weekStartForCountry } from "../lib/i18n/format";
import { defaultRuleInstances } from "../lib/rules/registry";
import type { Database } from "../lib/supabase/database.types";

config({ path: ".env.local" });
config();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("✗ Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example).");
  process.exit(1);
}
const fresh = process.argv.includes("--fresh");
const db = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });

async function ensureUser(email: string, name: string): Promise<string> {
  const created = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { name },
  });
  if (created.data.user) return created.data.user.id;
  // Already exists: find it.
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email === email);
    if (hit) return hit.id;
    if (data.users.length < 200) break;
  }
  throw created.error ?? new Error(`Could not create or find ${email}`);
}

function must<T>(
  res: { data: T; error: { message: string } | null },
  what: string,
): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as NonNullable<T>;
}

async function main() {
  const userIds: Record<string, string> = {};
  for (const p of DREAM_TEAM_PEOPLE) userIds[p.key] = await ensureUser(p.email, p.name);
  const annaId = userIds.anna!;

  const existing = must(
    await db.from("teams").select("id").eq("name", "Dream Team").eq("created_by", annaId),
    "find team",
  );
  if (existing.length && !fresh) {
    console.log(`✓ Dream Team already exists (${existing[0]!.id}). Use --fresh to recreate.`);
    return;
  }
  for (const t of existing) must(await db.from("teams").delete().eq("id", t.id), "delete team");

  const country = "US";
  const team = must(
    await db
      .from("teams")
      .insert({
        name: "Dream Team",
        year: DREAM_TEAM_YEAR,
        country,
        region: null,
        week_start: weekStartForCountry(country),
        coverage_weekday: 1,
        coverage_weekend: 1,
        coverage_holiday: 1,
        status: "collecting",
        created_by: annaId,
      })
      .select("id")
      .single(),
    "insert team",
  );

  const members = must(
    await db
      .from("members")
      .insert(
        DREAM_TEAM_PEOPLE.map((p) => ({
          team_id: team.id,
          user_id: userIds[p.key]!,
          name: p.name,
          email: p.email,
          color: p.color,
          joined_at: new Date().toISOString(),
          submitted_at: p.key === "chloe" ? null : new Date().toISOString(),
        })),
      )
      .select("id, email"),
    "insert members",
  );
  const memberIdByKey = Object.fromEntries(
    DREAM_TEAM_PEOPLE.map((p) => [p.key, members.find((m) => m.email === p.email)!.id]),
  );

  const holidays = getPublicHolidays(DREAM_TEAM_YEAR, country);
  must(
    await db
      .from("holidays")
      .insert(holidays.map((h) => ({ team_id: team.id, ...h, enabled: true }))),
    "insert holidays",
  );

  must(
    await db
      .from("rule_instances")
      .insert(defaultRuleInstances().map((r) => ({ ...r, team_id: team.id }))),
    "insert rules",
  );

  const marks = dreamTeamAvailability();
  const rows = DREAM_TEAM_PEOPLE.flatMap((p) =>
    Object.entries(marks[p.key]).map(([date, state]) => ({
      member_id: memberIdByKey[p.key]!,
      date,
      state,
    })),
  );
  must(await db.from("availability").insert(rows), "insert availability");

  const count = (s: string) => rows.filter((r) => r.state === s).length;
  console.log(`✓ Dream Team seeded: ${team.id}`);
  console.log(
    `  ${holidays.length} holidays · ${rows.length} marks (U ${count("U")}, PW ${count("PW")}, PN ${count("PN")})`,
  );
  console.log(`  Sign in as anna@example.com, ben@example.com or chloe@example.com`);
  console.log(`  Open /t/${team.id}`);
}

main().catch((err: unknown) => {
  console.error("✗ Seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
