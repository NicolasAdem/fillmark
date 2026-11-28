/**
 * Browser helper for POST /api/solve. Validates before sending (instant feedback, no
 * round-trip for a malformed request) and after receiving.
 */
import type { SolveErrorResponse, SolveRequest, SolveResponse } from "@/lib/types";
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

export async function requestSolve(
  req: SolveRequest,
  signal?: AbortSignal,
): Promise<SolveResponse> {
  const checked = validateSolveRequest(req);
  if (!checked.ok) throw new SolveError({ error: "invalid_request", issues: checked.issues }, 0);

  const res = await fetch("/api/solve", {
    method: "POST",
    headers: { "content-type": "application/json" },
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
