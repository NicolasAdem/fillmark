/**
 * POST /api/solve — the solve contract (lib/solver-contract.json).
 *
 * Node runtime only (HiGHS is WebAssembly loaded from node_modules). Stateless: it computes
 * and returns; persisting the schedule is the caller's job. The solver caps itself at 15 s
 * (lib/solver/solve.ts), far below Hostinger's 120 s limit.
 *
 * Errors: 400 invalid_request (bad JSON or schema, with `issues`), 401 unauthorized,
 * 413 too_large, 429 rate_limited (one solve per team per 10 s, `Retry-After` header),
 * 500 solver_failed.
 */
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { getTranslator } from "@/lib/i18n/translator";
import { solve } from "@/lib/solver";
import { acquire, release, teamKey } from "@/lib/solver/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SolveErrorResponse, SolveResponse } from "@/lib/types";
import { validateSolveRequest, validateSolveResponse } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ~366 days x 15 people of JSON is well under this. */
const MAX_BODY_BYTES = 1_000_000;

/** `rate_limited` is not in SolveErrorResponse yet (contract change requested). */
type RouteError =
  SolveErrorResponse | { error: "rate_limited"; message: string; retryAfterMs: number };

function error(status: number, body: RouteError, headers?: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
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
  if (!checked.ok) {
    const first = checked.issues[0];
    return error(400, {
      error: "invalid_request",
      message: first
        ? `The request doesn't match the solve contract: ${first.path} ${first.message}.`
        : "The request doesn't match the solve contract.",
      issues: checked.issues,
    });
  }

  const key = teamKey(
    checked.value,
    request.headers.get("x-fillmark-team"),
    request.nextUrl.searchParams.get("team"),
  );
  const waitMs = acquire(key);
  if (waitMs > 0) {
    const seconds = Math.ceil(waitMs / 1000);
    return error(
      429,
      {
        error: "rate_limited",
        message: getTranslator("solver")("rateLimited", { seconds }),
        retryAfterMs: waitMs,
      },
      { "retry-after": String(seconds) },
    );
  }

  let result: SolveResponse;
  try {
    result = await solve(checked.value);
  } catch (err) {
    console.error("[solve] solver threw", err);
    return error(500, { error: "solver_failed", message: "The solver hit a snag." });
  } finally {
    release(key);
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
