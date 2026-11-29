/**
 * POST /api/cron/reminders — the daily job, called by Supabase pg_cron + pg_net
 * (migration 20261130000100_launch_cron.sql) with `Authorization: Bearer <CRON_SECRET>`.
 *
 *   1. Purge teams deleted more than 7 days ago (everything cascades).
 *   2. Prune rate-limit events older than 2 days.
 *   3. Send due homework and review reminders (lib/reminders/due.ts).
 *
 * Idempotent: a reminder is claimed by inserting its `reminders` row (unique per person,
 * kind, cycle and number) BEFORE it is sent, so a retry or a second call never sends twice.
 * Each run stays well under Hostinger's 120 s (time budget + a cap on emails per run);
 * whatever is left goes out on the next run.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { backendMode, serverEnv } from "@/lib/env";
import { sendAutoReminder, teamUrl } from "@/lib/data/mail";
import { localPurge } from "@/lib/data/store-local";
import { dueReminders, type DueDraft, type DueMember, type DueTeam } from "@/lib/reminders/due";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { captureException } from "@/lib/monitoring/sentry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 100;

const BUDGET_MS = 70_000;
const MAX_EMAILS = 80;
const PURGE_AFTER_DAYS = 7;

function authorized(request: NextRequest): boolean {
  const secret = serverEnv.cronSecret();
  const header = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type Admin = ReturnType<typeof createSupabaseAdminClient>;

/** Read every row of a query, 1000 at a time (PostgREST's page size). */
async function all<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

async function load(admin: Admin) {
  const teams = await all<DueTeam>((a, b) =>
    admin
      .from("teams")
      .select("id, name, year, status, deleted_at")
      .is("deleted_at", null)
      .in("status", ["collecting", "review"])
      .order("id")
      .range(a, b),
  );
  const teamIds = new Set(teams.map((t) => t.id));
  const members = (
    await all<DueMember>((a, b) =>
      admin
        .from("members")
        .select("id, team_id, name, email, user_id, submitted_at, invited_at")
        .order("id")
        .range(a, b),
    )
  ).filter((m) => teamIds.has(m.team_id));
  const drafts = (
    await all<{
      id: string;
      team_id: string;
      version: number;
      created_at: string;
      solve_status: string | null;
    }>((a, b) =>
      admin
        .from("schedules")
        .select("id, team_id, version, created_at, solve_status:rules_snapshot->>solveStatus")
        .eq("status", "draft")
        .order("id")
        .range(a, b),
    )
  )
    .filter((d) => teamIds.has(d.team_id))
    .map<DueDraft>((d) => ({
      id: d.id,
      team_id: d.team_id,
      version: d.version,
      created_at: d.created_at,
      reviewable: d.solve_status === "optimal" || d.solve_status === "feasible",
    }));
  const draftIds = new Set(drafts.map((d) => d.id));
  const reviews = (
    await all<{ schedule_id: string; member_id: string | null }>((a, b) =>
      admin.from("reviews").select("schedule_id, member_id").order("id").range(a, b),
    )
  ).filter((r) => draftIds.has(r.schedule_id));
  const sent = await all<{
    member_id: string;
    kind: "homework" | "review";
    cycle: string;
    n: number;
    sent_at: string;
  }>((a, b) =>
    admin.from("reminders").select("member_id, kind, cycle, n, sent_at").order("id").range(a, b),
  );
  return { teams, members, drafts, reviews, sent };
}

export async function POST(request: NextRequest) {
  if (!serverEnv.cronSecret()) {
    return NextResponse.json({ ok: false, error: "CRON_SECRET is not set" }, { status: 503 });
  }
  if (!authorized(request)) return new NextResponse(null, { status: 401 });

  const mode = backendMode();
  if (mode === "local") return NextResponse.json({ ok: true, mode, purged: localPurge() });
  if (mode === "maintenance") {
    return NextResponse.json(
      { ok: false, mode, error: "Supabase is not configured" },
      { status: 503 },
    );
  }

  const started = Date.now();
  const admin = createSupabaseAdminClient();
  const result = {
    ok: true,
    purged: 0,
    pruned: 0,
    sent: { homework: 0, review: 0 },
    failed: 0,
    more: false,
  };

  try {
    const cutoff = new Date(started - PURGE_AFTER_DAYS * 24 * 3600_000).toISOString();
    const purged = await admin.from("teams").delete().lt("deleted_at", cutoff).select("id");
    if (purged.error) throw purged.error;
    result.purged = purged.data?.length ?? 0;

    const pruned = await admin
      .from("rate_events")
      .delete({ count: "exact" })
      .lt("at", new Date(started - 2 * 24 * 3600_000).toISOString());
    if (pruned.error) throw pruned.error;
    result.pruned = pruned.count ?? 0;

    const due = dueReminders({ now: started, ...(await load(admin)) });
    for (const r of due) {
      if (
        result.sent.homework + result.sent.review >= MAX_EMAILS ||
        Date.now() - started > BUDGET_MS
      ) {
        result.more = true;
        break;
      }
      // Claim first: if the row already exists, someone (a retry) sent it already.
      const claim = await admin
        .from("reminders")
        .upsert(
          { team_id: r.team.id, member_id: r.member.id, kind: r.kind, cycle: r.cycle, n: r.n },
          { onConflict: "member_id,kind,cycle,n", ignoreDuplicates: true },
        )
        .select("id");
      if (claim.error) throw claim.error;
      const row = claim.data?.[0];
      if (!row) continue;

      const path = r.kind === "homework" ? "/availability" : "/review";
      // Not joined yet: sign in with the invited address joins them (claim_invites).
      const url = r.member.user_id
        ? teamUrl(r.team.id, path)
        : `${serverEnv.appUrl()}/auth/login?next=${encodeURIComponent(`/t/${r.team.id}${path}`)}`;
      const ok = await sendAutoReminder({
        to: r.member.email,
        name: r.member.name,
        kind: r.kind,
        teamId: r.team.id,
        teamName: r.team.name,
        year: r.team.year,
        ...(r.version ? { version: r.version } : {}),
        url,
        reminderId: row.id,
      });
      if (!ok) {
        // Let tomorrow's run try again.
        await admin.from("reminders").delete().eq("id", row.id);
        result.failed++;
        continue;
      }
      result.sent[r.kind]++;
      await admin.from("activity").insert({
        team_id: r.team.id,
        member_id: null,
        action: "reminder.sent",
        details: { member_id: r.member.id, kind: r.kind, n: r.n },
      });
    }
  } catch (err) {
    console.error("[cron] reminders failed", err);
    await captureException(err, { route: "/api/cron/reminders" });
    return NextResponse.json({ ...result, ok: false }, { status: 500 });
  }

  console.info("[cron] reminders", JSON.stringify(result));
  return NextResponse.json({ ...result, ms: Date.now() - started });
}
