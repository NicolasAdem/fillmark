/**
 * GET /api/health — deploy check and uptime monitor (UptimeRobot, every 5 minutes; see
 * docs/LAUNCH.md). Proves the server runs, the database answers (one tiny query, which
 * also keeps a free Supabase project from pausing), HiGHS (WebAssembly) loads and solves
 * inside the deployed bundle, a solve also runs in a per-request worker thread (the path
 * /api/solve uses), and which env vars are present (booleans only, never values).
 *
 * 200 = all good. 503 = something a person should look at (`ok: false`): the database is
 * unreachable, the solver can't load, or production is in maintenance mode.
 */
import { NextResponse } from "next/server";
import { backendMode, isSupabaseConfigured, signupsPaused } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadHighs } from "@/lib/solver/highs";
import { solveInThread } from "@/lib/solver/thread";
import type { SolveRequest } from "@/lib/types";

/** Two days, two people: the smallest real solve. */
const TINY: SolveRequest = {
  year: 2027,
  days: [
    { date: "2027-01-04", required: 1, isWeekend: false },
    { date: "2027-01-05", required: 1, isWeekend: false },
  ],
  members: [
    { id: "a", name: "A", fte: 1 },
    { id: "b", name: "B", fte: 1 },
  ],
  availability: { a: {}, b: {} },
  rules: [],
};

async function threadCheck(): Promise<"ok" | "off" | string> {
  if (process.env.SOLVER_THREAD === "off") return "off";
  try {
    const res = await solveInThread(TINY, { hardCapS: 5 });
    return res.status === "optimal" ? "ok" : `unexpected status ${res.status}`;
  } catch (err) {
    return err instanceof Error ? err.message : "failed to start";
  }
}

async function dbCheck(): Promise<"ok" | "off" | string> {
  if (backendMode() !== "supabase") return "off";
  try {
    const { data, error } = await createSupabaseAdminClient()
      .rpc("health_ping")
      .abortSignal(AbortSignal.timeout(5000));
    if (error) return error.message.slice(0, 120);
    return data === 1 ? "ok" : "unexpected answer";
  } catch (err) {
    return err instanceof Error ? err.message.slice(0, 120) : "unreachable";
  }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const started = performance.now();
  let highs: "ok" | string = "ok";
  try {
    const solver = await loadHighs();
    const sol = solver.solve("Maximize\n obj: x\nSubject To\n c: x <= 1\nBinary\n x\nEnd", {
      time_limit: 2,
    });
    if (sol.Status !== "Optimal") highs = `unexpected status ${sol.Status}`;
  } catch (err) {
    highs = err instanceof Error ? err.message : "failed to load";
  }
  const [thread, db] = await Promise.all([threadCheck(), dbCheck()]);
  const mode = backendMode();
  const body = {
    ok:
      highs === "ok" &&
      (thread === "ok" || thread === "off") &&
      mode !== "maintenance" &&
      (db === "ok" || db === "off"),
    mode,
    db,
    highs,
    thread,
    node: process.version,
    env: {
      supabase: isSupabaseConfigured(),
      serviceRole: !!(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY),
      resend: !!process.env.RESEND_API_KEY,
      appUrl: !!process.env.APP_URL,
      cronSecret: !!process.env.CRON_SECRET,
      sentry: !!process.env.SENTRY_DSN,
      signupsPaused: signupsPaused(),
    },
    ms: Math.round(performance.now() - started),
  };
  return NextResponse.json(body, {
    status: body.ok ? 200 : 503,
    headers: { "cache-control": "no-store" },
  });
}
