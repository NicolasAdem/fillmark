/**
 * The local backend end to end: HiGHS solve (./solve.ts) plus stats, fairness and the
 * plain-English conflicts. Runs in a worker thread per request in the server (./thread.ts),
 * or in-process (tests, scripts).
 */
import { getTranslator } from "@/lib/i18n/translator";
import type { Assignments, SolveRequest, SolveResponse } from "@/lib/types";
import { brokenRules, explainRelaxed } from "./explain";
import { renderIssue, type SolverT } from "./issues";
import { precheckPrepared } from "./precheck-core";
import { solveLocal, type LocalOptions } from "./solve";
import { computeFairness, computeStats, countChangedCells } from "./stats";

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
