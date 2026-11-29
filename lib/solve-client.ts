/**
 * Browser helper for POST /api/solve. Validates before sending (instant feedback, no
 * round-trip for a malformed request) and after receiving.
 */
import {
  SOLVE_TEAM_HEADER,
  type SolveErrorResponse,
  type SolveRequest,
  type SolveResponse,
} from "@/lib/types";
import { validateSolveRequest, validateSolveResponse } from "@/lib/validate";

export class SolveError extends Error {
  constructor(
    public readonly body: SolveErrorResponse,
    public readonly status: number,
  ) {
    super(body.message ?? body.error);
    this.name = "SolveError";
  }
}

export interface RequestSolveOptions {
  /** The team's id, sent as the x-fillmark-team header (the solver rate-limits per team). */
  teamId?: string;
  signal?: AbortSignal;
}

/**
 * POST /api/solve. Throws SolveError on failure; a 429 (`rate_limited`) carries
 * `body.retryAfterMs`.
 */
export async function requestSolve(
  req: SolveRequest,
  { teamId, signal }: RequestSolveOptions = {},
): Promise<SolveResponse> {
  const checked = validateSolveRequest(req);
  if (!checked.ok) throw new SolveError({ error: "invalid_request", issues: checked.issues }, 0);

  const res = await fetch("/api/solve", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(teamId ? { [SOLVE_TEAM_HEADER]: teamId } : {}),
    },
    body: JSON.stringify(req),
    signal,
  });
  const body: unknown = await res.json();
  if (!res.ok) throw new SolveError(body as SolveErrorResponse, res.status);

  const out = validateSolveResponse(body, req);
  if (!out.ok) {
    throw new SolveError({ error: "solver_failed", issues: out.issues }, res.status);
  }
  return out.value;
}
