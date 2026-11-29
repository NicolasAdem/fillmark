/**
 * Run one MILP in HiGHS (persistent API) with Fillmark's deterministic settings.
 * Synchronous inside: it blocks the event loop for at most `timeLimitS`.
 */
import type { Highs } from "highs";
import type { LinearProgram } from "./lp";

export const SOLVER_OPTIONS = {
  random_seed: 20_270,
  // The Wasm build is single-threaded by construction (no `threads` option to set).
  mip_rel_gap: 0.01,
  output_flag: false,
  presolve: "on",
} as const;

export type RunStatus = "optimal" | "feasible" | "infeasible" | "unknown";

export interface RunResult {
  status: RunStatus;
  /** Best incumbent column values (null when none was found). */
  col: Float64Array | null;
  objective: number | null;
  /** Best proven lower bound on the objective (MIP), when available. */
  bound: number | null;
  ms: number;
}

export interface RunOptions {
  timeLimitS: number;
  start?: Float64Array | null;
  /** Stop at the first feasible solution (feasibility checks). */
  firstSolution?: boolean;
  relGap?: number;
  /** Column bound overrides applied after loading the model. */
  bounds?: Array<{ col: number; lb: number; ub: number }>;
}

export function runModel(highs: Highs, lp: LinearProgram, opts: RunOptions): RunResult {
  const started = performance.now();
  const model = highs.createModel(lp.toModelData(highs));
  try {
    model.options.set({
      ...SOLVER_OPTIONS,
      time_limit: Math.max(0.05, opts.timeLimitS),
      mip_rel_gap: opts.relGap ?? SOLVER_OPTIONS.mip_rel_gap,
    });
    if (opts.firstSolution) model.options.set("mip_max_improving_sols", 1);
    for (const b of opts.bounds ?? []) model.changeColBounds(b.col, b.lb, b.ub);
    if (opts.start) {
      try {
        model.setSolution({ colValue: opts.start });
      } catch {
        // An unusable start is not fatal.
      }
    }
    const { modelStatus } = model.run();
    const S = highs.constants.modelStatus;
    let col: Float64Array | null = null;
    let objective: number | null = null;
    const primal = Number(model.info.get("primal_solution_status"));
    if (primal === highs.constants.solutionStatus.feasible) {
      col = Float64Array.from(model.getSolution().colValue);
      objective = model.getObjectiveValue();
    }
    let bound: number | null = null;
    try {
      const b = Number(model.info.get("mip_dual_bound"));
      bound = Number.isFinite(b) ? b : null;
    } catch {
      bound = null;
    }
    let status: RunStatus;
    if (modelStatus === S.optimal) status = col ? "optimal" : "unknown";
    else if (modelStatus === S.infeasible) status = "infeasible";
    else status = col ? "feasible" : "unknown";
    return { status, col, objective, bound, ms: performance.now() - started };
  } finally {
    model.dispose();
  }
}
