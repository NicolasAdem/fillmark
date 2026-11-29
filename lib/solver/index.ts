/**
 * Solver entry point: `solve(request) -> SolveResponse`. The /api/solve route calls it with
 * a validated request.
 *
 * Backends:
 *   - local (default): HiGHS WebAssembly (./local.ts). Inside the Next.js server it runs in
 *     a worker thread created for the request (./thread.ts) so a solve never blocks other
 *     requests; elsewhere (tests, scripts) in-process.
 *   - remote: when SOLVER_URL is set, the request is POSTed there (same JSON contract, e.g. a
 *     future OR-Tools CP-SAT service). Its response is validated; on any failure we fall back
 *     to the local backend so a schedule is still returned.
 */
import "server-only";
import type { SolveRequest, SolveResponse } from "@/lib/types";
import { validateSolveResponse } from "@/lib/validate";
import { solveWithHighs } from "./local";
import { HARD_CAP_S, type LocalOptions } from "./solve";
import { SolverThreadError, solveInThread } from "./thread";

export interface SolveOptions extends LocalOptions {
  /** Override SOLVER_URL (tests). Empty string forces the local backend. */
  solverUrl?: string;
  /**
   * Run the local solve in its own worker thread. Default: inside the Next.js server
   * (NEXT_RUNTIME is set), where a blocked main thread would stall other requests, unless
   * SOLVER_THREAD=off. Tests and scripts solve in-process.
   */
  thread?: boolean;
}

const threadByDefault = () => !!process.env.NEXT_RUNTIME && process.env.SOLVER_THREAD !== "off";

export async function solve(req: SolveRequest, opts: SolveOptions = {}): Promise<SolveResponse> {
  const url = opts.solverUrl ?? process.env.SOLVER_URL ?? "";
  if (url) {
    const remote = await solveRemote(url, req, opts.hardCapS ?? HARD_CAP_S);
    if (remote) return remote;
  }
  const { solverUrl: _url, thread = threadByDefault(), ...local } = opts;
  if (!thread) return solveWithHighs(req, local);
  try {
    return await solveInThread(req, local);
  } catch (err) {
    // The thread never started (e.g. a bundler change broke the worker entry): solving
    // in-process still gets people a schedule. A timeout is not retried.
    if (err instanceof SolverThreadError && err.kind === "startup") {
      console.error("[solve] worker thread failed to start, solving in-process", err);
      return solveWithHighs(req, local);
    }
    throw err;
  }
}

async function solveRemote(
  url: string,
  req: SolveRequest,
  capS: number,
): Promise<SolveResponse | null> {
  const started = performance.now();
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(capS * 1000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const checked = validateSolveResponse(await res.json(), req);
    if (!checked.ok)
      throw new Error(`invalid response: ${JSON.stringify(checked.issues.slice(0, 3))}`);
    return checked.value;
  } catch (err) {
    console.error(
      `[solve] SOLVER_URL failed after ${Math.round(performance.now() - started)} ms, using HiGHS`,
      err,
    );
    return null;
  }
}

export { solveWithHighs } from "./local";
export { computeStats, computeFairness, countChangedCells } from "./stats";
