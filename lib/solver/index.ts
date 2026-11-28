/**
 * Solver entry point. The /api/solve route calls `solve()` with a validated request.
 *
 * Owner: solver agent. Replace the stub below with the real model (model builder ->
 * HiGHS -> conflict explainer). Keep the signature: the route, tests and the client depend on it.
 */
import type { SolveRequest, SolveResponse } from "@/lib/types";
import { roundRobin } from "./round-robin";

export async function solve(req: SolveRequest): Promise<SolveResponse> {
  const started = performance.now();
  const result = roundRobin(req);
  return { ...result, solveMs: Math.round(performance.now() - started) };
}

export { computeStats, computeFairness, countChangedCells } from "./stats";
