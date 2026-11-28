/**
 * GET /api/health — deploy check. Proves the server runs, HiGHS (WebAssembly) loads and
 * solves inside the deployed bundle, and which env vars are present (booleans only).
 */
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { loadHighs } from "@/lib/solver/highs";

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
  const body = {
    ok: highs === "ok",
    highs,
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
