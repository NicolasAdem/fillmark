/**
 * The local HiGHS backend: main solve, and the elastic explanation when the rules can't
 * all hold.
 *
 *   1. Precheck (pure, milliseconds). A certain contradiction skips straight to step 3.
 *   2. Main MILP (model.ts), warm-started from the greedy schedule when that one is valid.
 *      Optimal within mip_rel_gap -> "optimal"; time limit with an incumbent -> "feasible".
 *   3. Elastic solve: minimise the weighted number of relaxed rule instances.
 *   4. Deletion loop: re-enforce each relaxed instance; drop it from the set when the model
 *      stays feasible. Skipped when step 3 proved optimality: a minimum-weight set with
 *      positive weights is already irreducible.
 *   5. Polish: with only that set relaxable, optimise the full objective plus a large
 *      per-unit violation cost, so the "relaxed" schedule bends rules as little as it can.
 *
 * Budgets: main solve <= MAIN_TIME_S; steps 3-5 share <= ELASTIC_BUDGET_S; everything stays
 * under HARD_CAP_S (Hostinger kills requests at 120 s; we aim far below).
 */
import "server-only";
import type { Highs } from "highs";
import { LIMITS, type ConflictPatch, type SolveRequest, type SolveStatus } from "@/lib/types";
import { violations, type Grid, type Violation } from "./check";
import { greedy } from "./greedy";
import type { Issue } from "./issues";
import { loadHighs } from "./highs";
import {
  buildModel,
  decode,
  startVector,
  violatedGroups,
  type BuiltModel,
  type Group,
} from "./model";
import { PROOF_CODES, precheckPrepared } from "./precheck-core";
import { applyPatches } from "./patch";
import { prepare, type Prepared } from "./prepare";
import { runModel } from "./run";

export const MAIN_TIME_S = 8;
export const ELASTIC_BUDGET_S = 10;
/** LIMITS.solveTimeLimitMs (15 s, contract v1.1). */
export const HARD_CAP_S = LIMITS.solveTimeLimitMs / 1000;
/** HiGHS overruns `time_limit` a little (model load, presolve, extraction). */
const OVERRUN_S = 1.2;

export interface LocalResult {
  status: SolveStatus;
  prep: Prepared;
  grid: Grid;
  /** Minimal set of relaxed hard-rule instances (empty unless status is "relaxed"). */
  relaxed: Group[];
  /** Hard-rule instances the returned schedule actually breaks. */
  broken: Violation[];
  /** Diagnostics for benchmarks and tests. */
  trace: Array<{ step: string; status: string; ms: number; objective?: number | null }>;
}

export interface LocalOptions {
  mainTimeS?: number;
  elasticBudgetS?: number;
  hardCapS?: number;
}

export async function solveLocal(req: SolveRequest, opts: LocalOptions = {}): Promise<LocalResult> {
  const started = performance.now();
  const hardCap = opts.hardCapS ?? HARD_CAP_S;
  const remaining = () => hardCap - OVERRUN_S - (performance.now() - started) / 1000;
  const highs = await loadHighs();
  const prep = prepare(req);
  const trace: LocalResult["trace"] = [];

  // Warm start: the greedy schedule, or (when regenerating) one that follows `previous`.
  const candidates = [greedy(prep)];
  if (prep.prevOn) candidates.unshift(greedy(prep, true));
  const valid = candidates.filter((g) => violations(prep, g).length === 0);
  const g0 = valid[0] ?? candidates[candidates.length - 1]!;
  const greedyValid = valid.length > 0;
  const pre = precheckPrepared(prep);
  const certain = pre.some((i) => i.severity === "error" && PROOF_CODES.has(i.code));

  if (!certain) {
    const model = buildModel(prep, { elastic: false, objective: "full" });
    if (!model.trivialInfeasible) {
      const start = greedyValid ? startVector(model, prep, (p, d) => g0[p]![d]!) : null;
      const r = runModel(highs, model.lp, {
        timeLimitS: Math.min(opts.mainTimeS ?? MAIN_TIME_S, remaining() - 1),
        start,
      });
      trace.push({ step: "main", status: r.status, ms: r.ms, objective: r.objective });
      if (r.col) {
        const grid = decode(model, prep, r.col);
        const broken = violations(prep, grid);
        if (broken.length === 0) {
          return {
            status: r.status === "optimal" ? "optimal" : "feasible",
            prep,
            grid,
            relaxed: [],
            broken,
            trace,
          };
        }
      }
      if (r.status !== "infeasible" && greedyValid) {
        return { status: "feasible", prep, grid: g0, relaxed: [], broken: [], trace };
      }
    }
  }

  const elastic = solveElastic(
    highs,
    prep,
    g0,
    pre,
    Math.min(opts.elasticBudgetS ?? ELASTIC_BUDGET_S, remaining()),
    trace,
  );
  if (!elastic) {
    return {
      status: "infeasible",
      prep,
      grid: g0,
      relaxed: [],
      broken: violations(prep, g0),
      trace,
    };
  }
  const broken = violations(prep, elastic.grid);
  return {
    status: broken.length === 0 ? "feasible" : "relaxed",
    prep,
    grid: elastic.grid,
    relaxed: broken.length === 0 ? [] : elastic.relaxed,
    broken,
    trace,
  };
}

/** Fix every relax indicator outside `allowed` to 0. */
function boundsFor(model: BuiltModel, allowed: ReadonlySet<string>) {
  return model.groups.filter((g) => !allowed.has(g.key)).map((g) => ({ col: g.col, lb: 0, ub: 0 }));
}

/**
 * A good elastic warm start when the precheck proved a contradiction: apply the first
 * one-click fix of each proof (e.g. "make rest days a preference") and solve normally.
 * The schedule keeps every other hard rule, so it is close to a minimal relaxation.
 */
function fixedStart(
  highs: Highs,
  prep: Prepared,
  pre: Issue[],
  timeS: number,
  trace: LocalResult["trace"],
): Grid | null {
  const patches = pre
    .filter((i) => i.severity === "error" && (PROOF_CODES.has(i.code) || i.code === "restExact"))
    .map((i) => i.fixes[0]?.patch)
    .filter((p): p is ConflictPatch => p !== undefined);
  if (!patches.length || timeS < 0.3) return null;
  const fixed = prepare(applyPatches(prep.req, patches));
  const model = buildModel(fixed, { elastic: false, objective: "full" });
  if (model.trivialInfeasible) return null;
  const g = greedy(fixed);
  const start =
    violations(fixed, g).length === 0 ? startVector(model, fixed, (p, d) => g[p]![d]!) : null;
  const r = runModel(highs, model.lp, { timeLimitS: timeS, start });
  trace.push({ step: "fixed-start", status: r.status, ms: r.ms, objective: r.objective });
  // Same members (sorted by id) and days, so the grid lines up with `prep`.
  return r.col ? decode(model, fixed, r.col) : null;
}

function solveElastic(
  highs: Highs,
  prep: Prepared,
  g0: Grid,
  pre: Issue[],
  budgetS: number,
  trace: LocalResult["trace"],
): { grid: Grid; relaxed: Group[] } | null {
  const started = performance.now();
  const left = () => budgetS - (performance.now() - started) / 1000;

  // Step 3: minimum weighted relaxation, warm-started from the best candidate schedule.
  const relax = buildModel(prep, { elastic: true, objective: "relax" });
  const starts = [g0];
  const f = fixedStart(highs, prep, pre, Math.min(2.5, left() * 0.25), trace);
  if (f) starts.unshift(f);
  const vectors = starts.map((g) => startVector(relax, prep, (p, d) => g[p]![d]!));
  const best = vectors.reduce((a, b) => (relax.lp.objective(b) < relax.lp.objective(a) ? b : a));
  const a = runModel(highs, relax.lp, {
    timeLimitS: Math.max(0.5, left() * 0.4),
    start: best,
    relGap: 0,
  });
  trace.push({ step: "elastic", status: a.status, ms: a.ms, objective: a.objective });
  if (!a.col) return null;
  let col: Float64Array = a.col;
  // Only what the schedule really breaks (an incumbent may carry needless indicators).
  const actual = (c: Float64Array) => {
    const grid = decode(relax, prep, c);
    return new Set(violatedGroups(relax, prep, (p, d) => grid[p]![d]!).map((g) => g.key));
  };
  const set = actual(col);

  // Step 4: deletion loop (only needed when step 3 stopped early).
  if (a.status !== "optimal") {
    const order = relax.groups
      .filter((g) => set.has(g.key))
      .sort((x, y) => y.weight - x.weight || x.id - y.id);
    // At most ~1/3 of what's left; the rest polishes the schedule people will see.
    const loopEnd = left() * 0.35;
    for (const g of order) {
      if (left() - loopEnd < 1.0 || left() < 1.5) break;
      if (!set.has(g.key)) continue;
      const trial = new Set(set);
      trial.delete(g.key);
      const r = runModel(highs, relax.lp, {
        timeLimitS: Math.min(1.0, left() * 0.2),
        firstSolution: true,
        bounds: boundsFor(relax, trial),
      });
      trace.push({ step: `delete:${g.kind}`, status: r.status, ms: r.ms });
      if (r.col) {
        col = r.col;
        const now = actual(col);
        for (const k of [...set]) if (!now.has(k)) set.delete(k);
      }
    }
  }
  const grid0 = decode(relax, prep, col);

  // Step 5: polish with only the minimal set relaxable.
  let grid = grid0;
  if (left() > 0.5) {
    const full = buildModel(prep, { elastic: true, objective: "full" });
    const b = runModel(highs, full.lp, {
      timeLimitS: Math.max(0.3, left() - 0.2),
      start: startVector(full, prep, (p, d) => grid0[p]![d]!),
      bounds: boundsFor(full, set),
      relGap: 1e-4,
    });
    trace.push({ step: "polish", status: b.status, ms: b.ms, objective: b.objective });
    if (b.col) grid = decode(full, prep, b.col);
  }
  // Report only instances the final schedule breaks.
  const final = new Set(violatedGroups(relax, prep, (p, d) => grid[p]![d]!).map((g) => g.key));
  return { grid, relaxed: relax.groups.filter((g) => set.has(g.key) && final.has(g.key)) };
}
