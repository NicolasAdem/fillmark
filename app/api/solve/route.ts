/**
 * POST /api/solve — the solve contract (lib/solver-contract.json).
 *
 * Node runtime only (HiGHS is WebAssembly loaded from node_modules). Stateless: it computes
 * and returns; persisting the schedule is the caller's job. The solver caps itself at 15 s
 * (lib/solver/solve.ts), far below Hostinger's 120 s limit.
 *
 * Errors: 400 invalid_request (bad JSON or schema, with `issues`), 401 unauthorized,
 * 403 forbidden, 413 too_large, 429 rate_limited (one solve per team per 10 s,
 * `Retry-After` header), 500 solver_failed.
 *
 * Who may solve (v1.2), by the team in the `x-fillmark-team` header:
 *   - the demo team: anyone (it is the public sample);
 *   - any other team: a signed-in member of it (401 signed out, 403 not on the team), in
 *     Supabase and local mode alike;
 *   - no header: with Supabase, refused (401 signed out, 403 signed in); in local mode
 *     (dev, CI) open.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getStore } from "@/lib/data/store";
import { backendMode } from "@/lib/env";
import { LIMIT, takeLimit } from "@/lib/limits";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import { getTranslator } from "@/lib/i18n/translator";
import { solve } from "@/lib/solver";
import { acquire, release, teamKey } from "@/lib/solver/rate-limit";
import { SOLVE_TEAM_HEADER, type SolveErrorResponse, type SolveResponse } from "@/lib/types";
import { validateSolveRequest, validateSolveResponse } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ~366 days x 15 people of JSON is well under this. */
const MAX_BODY_BYTES = 1_000_000;

function error(status: number, body: SolveErrorResponse, headers?: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

/** Only members may burn CPU on their team's schedule; the demo team stays open. */
async function denied(teamHeader: string | null): Promise<NextResponse | null> {
  const teamId = teamHeader?.trim() || null;
  if (teamId === DEMO_TEAM_ID) return null;
  if (backendMode() === "maintenance") {
    return error(503, {
      error: "solver_failed",
      message: getTranslator("team.errors")("maintenance"),
    });
  }
  if (!teamId && backendMode() === "local") return null;
  const store = getStore(teamId ?? undefined);
  if (!(await store.getUser())) return error(401, { error: "unauthorized" });
  const member =
    teamId && /^[0-9a-f-]{36}$/i.test(teamId) ? await store.currentMember(teamId) : null;
  if (!member) {
    return error(403, {
      error: "forbidden",
      message: getTranslator("solver")(teamId ? "forbidden" : "noTeam"),
    });
  }
  return null;
}

export async function POST(request: NextRequest) {
  const refused = await denied(request.headers.get(SOLVE_TEAM_HEADER));
  if (refused) return refused;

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
    request.headers.get(SOLVE_TEAM_HEADER),
    request.nextUrl.searchParams.get("team"),
  );
  let waitMs = acquire(key);
  // v1.3: the same per-team limit, persisted, so it holds across processes and restarts.
  const teamHeader = request.headers.get(SOLVE_TEAM_HEADER)?.trim();
  if (!waitMs && teamHeader && teamHeader !== DEMO_TEAM_ID) {
    const wait = await takeLimit(LIMIT.solveTeam, teamHeader);
    if (wait) {
      release(key);
      waitMs = wait * 1000;
    }
  }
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
