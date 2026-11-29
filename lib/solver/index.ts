/**
 * Solver entry point: `solve(request) -> SolveResponse`. The /api/solve route calls it with
 * a validated request.
 *
 * Backends:
 *   - local (default): HiGHS WebAssembly in this Node process (lib/solver/solve.ts).
 *   - remote: when SOLVER_URL is set, the request is POSTed there (same JSON contract, e.g. a
 *     future OR-Tools CP-SAT service). Its response is validated; on any failure we fall back
 *     to the local backend so a schedule is still returned.
 */
import "server-only";
import { getTranslator } from "@/lib/i18n/translator";
import type { Assignments, SolveRequest, SolveResponse } from "@/lib/types";
import { validateSolveResponse } from "@/lib/validate";
import { brokenRules, explainRelaxed } from "./explain";
import { renderIssue, type SolverT } from "./issues";
import { precheckPrepared } from "./precheck-core";
import { HARD_CAP_S, solveLocal, type LocalOptions } from "./solve";
import { computeFairness, computeStats, countChangedCells } from "./stats";

export interface SolveOptions extends LocalOptions {
  /** Override SOLVER_URL (tests). Empty string forces the local backend. */
  solverUrl?: string;
}

export async function solve(req: SolveRequest, opts: SolveOptions = {}): Promise<SolveResponse> {
  const url = opts.solverUrl ?? process.env.SOLVER_URL ?? "";
  if (url) {
    const remote = await solveRemote(url, req, opts.hardCapS ?? HARD_CAP_S);
    if (remote) return remote;
  }
  return solveWithHighs(req, opts);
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

export async function solveWithHighs(
  req: SolveRequest,
  opts: LocalOptions = {},
): Promise<SolveResponse> {
  const started = performance.now();
  const local = await solveLocal(req, opts);
  const { prep, grid } = local;
  const t = getTranslator("solver") as unknown as SolverT;

  // Assignments in the request's member order; every requested day is present.
  const assignments: Assignments = {};
  prep.dates.forEach((date, d) => {
    assignments[date] = req.members
      .filter((m) => grid[prep.memberIndex.get(m.id)!]![d])
      .map((m) => m.id);
  });

  const stats = computeStats(req, assignments);
  const fairness = computeFairness(req, stats);
  let conflicts: SolveResponse["conflicts"] = [];
  let broken: SolveResponse["brokenRules"];
  if (local.status === "relaxed" || local.status === "infeasible") {
    let issues = explainRelaxed(prep, local.relaxed, grid, local.broken);
    if (issues.length === 0) issues = precheckPrepared(prep).filter((i) => i.severity === "error");
    conflicts = issues.map((i) => renderIssue(i, t));
    broken = brokenRules(prep, local.broken, grid, t);
  }

  const res: SolveResponse = {
    status: local.status,
    assignments,
    stats,
    fairness,
    conflicts,
    changedCells: countChangedCells(req.previous, assignments),
    solveMs: Math.round(performance.now() - started),
  };
  if (broken && broken.length) res.brokenRules = broken;
  return res;
}

export { computeStats, computeFairness, countChangedCells } from "./stats";
