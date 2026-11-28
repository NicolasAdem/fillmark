/**
 * POST /api/solve — the solve contract (lib/solver-contract.json).
 *
 * Node runtime only (HiGHS is WebAssembly loaded from node_modules). Stateless: it computes
 * and returns; persisting the schedule is the caller's job. Must answer well under
 * Hostinger's 120 s limit, so the solver gets LIMITS.solveTimeLimitMs.
 */
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { solve } from "@/lib/solver";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SolveErrorResponse, SolveResponse } from "@/lib/types";
import { validateSolveRequest, validateSolveResponse } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ~366 days x 15 people of JSON is well under this. */
const MAX_BODY_BYTES = 1_000_000;

function error(status: number, body: SolveErrorResponse) {
  return NextResponse.json(body, { status });
}

export async function POST(request: NextRequest) {
  // Only signed-in people may burn CPU. Demo mode (no Supabase configured) stays open.
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return error(401, { error: "unauthorized" });
  }

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return error(413, { error: "too_large" });

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return error(413, { error: "too_large" });
    body = JSON.parse(text);
  } catch {
    return error(400, { error: "invalid_request", message: "Body must be JSON." });
  }

  const checked = validateSolveRequest(body);
  if (!checked.ok) return error(400, { error: "invalid_request", issues: checked.issues });

  let result: SolveResponse;
  try {
    result = await solve(checked.value);
  } catch (err) {
    console.error("[solve] solver threw", err);
    return error(500, { error: "solver_failed", message: "The solver hit a snag." });
  }

  if (process.env.NODE_ENV !== "production") {
    const out = validateSolveResponse(result, checked.value);
    if (!out.ok) {
      console.error("[solve] response breaks the contract", out.issues);
      return error(500, { error: "solver_failed", issues: out.issues });
    }
  }

  return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
}
