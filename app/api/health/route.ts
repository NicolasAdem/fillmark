/**
 * GET /api/health — deploy check. Proves the server runs, HiGHS (WebAssembly) loads and
 * solves inside the deployed bundle, a solve also runs in a per-request worker thread (the
 * path /api/solve uses), and which env vars are present (booleans only).
 */
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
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
  const thread = await threadCheck();
  const body = {
    ok: highs === "ok" && (thread === "ok" || thread === "off"),
    highs,
    thread,
    node: process.version,
    env: {
      supabase: isSupabaseConfigured(),
      serviceRole: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
      resend: !!process.env.RESEND_API_KEY,
      appUrl: !!process.env.APP_URL,
      cronSecret: !!process.env.CRON_SECRET,
    },
    ms: Math.round(performance.now() - started),
  };
  return NextResponse.json(body, {
    status: body.ok ? 200 : 500,
    headers: { "cache-control": "no-store" },
  });
}
