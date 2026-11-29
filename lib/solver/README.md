# lib/solver

Owner: solver agent. Entry point: `solve(request): Promise<SolveResponse>` (`index.ts`),
called by `app/api/solve/route.ts`. Browser-side checks: `lib/precheck.ts`. The browser
sends the team id in the `x-fillmark-team` header (`requestSolve(req, { teamId })`); the
route allows one solve per team per 10 s (429 `rate_limited` with `retryAfterMs`).

## Solver backends

- **Local (default): HiGHS WebAssembly** (`highs` npm package), `local.ts`. Inside the
  Next.js server each solve runs in a `worker_thread` created for that request and
  terminated when it answers (`thread.ts` + `worker.ts`, bundled to plain `worker-dist/solver-worker.mjs` by `scripts/build-worker.mjs` before `next build`; hard kill at the cap + 3 s), so one
  team's solve never blocks other requests. Not a pool, nothing long-running. If the thread
  can't start, it solves in-process; `SOLVER_THREAD=off` forces in-process. Tests and
  scripts solve in-process. Pure Node, no native binaries. Single-threaded Wasm build,
  `random_seed` fixed, people and rules sorted by id: the same request gives the same
  schedule whenever the solve finishes inside its time limit.
- **Remote: `SOLVER_URL`.** When set, `solve()` POSTs the unchanged `SolveRequest` JSON to that
  URL and expects a `SolveResponse` (same contract, `lib/solver-contract.json`), e.g. a future
  Python OR-Tools CP-SAT service. The answer is validated; on HTTP error, timeout (15 s) or an
  invalid body the local HiGHS backend runs instead, so people always get a schedule.

## Pipeline (`solve.ts`)

1. `prepare.ts` normalises the request (sorted ids, dense arrays, PN cap from A3, locked days).
2. `precheck-core.ts`: instant proofs of infeasibility (shared with the browser precheck).
3. Main MILP (`model.ts`), warm-started from `greedy.ts` (or a greedy that follows `previous`
   when regenerating). `time_limit` 8 s, `mip_rel_gap` 0.01; the best incumbent is returned as
   `"feasible"` on timeout.
4. If infeasible: elastic MILP (a relax indicator per rule instance: rule x person x month,
   unavailability per person per month, coverage per day, band per rule x person), minimise
   the weighted number of relaxed instances (coverage 100, unavailability 30, W4/P1 10, S1 5,
   S2 4, S5 3, band 2). Warm start: the precheck's first fix applied and solved normally.
5. Deletion loop: re-enforce each relaxed instance; keep it enforced when still feasible.
6. Polish: only the minimal set may bend, at a large cost per unit of violation, plus the
   normal objective. Result: status `"relaxed"`, `brokenRules`, and `conflicts` from
   `explain.ts`. Steps 4-6 share 10 s; the whole call stays under 15 s.

## Model

Binary `x[p][d]` per person and open day (none on Unavailable, locked or zero-coverage days).
Coverage is an equality. S1/S2 are sliding-window sums; S5 uses weekend indicators linked both
ways; F1/F2/F3 use one integer count column per person with the hard band as its bounds.

Objective tiers (~10x apart; `request.weights` scale them relative to 10/5/3):
fairness spread (integer max - min of count - floor(target)) 10 000 > deviation from target
(exact convex interpolation over integers) 1 000 > worst-off person's missed preferences 100 >
total missed preferences 10 (A2/A3 weights) > spacing comfort (soft S2/S5/S1) 1 > stability
(Hamming distance to `previous`) 0.1, x10 for the first 28 open days. The unavoidable part of
the fairness tiers is subtracted so `mip_rel_gap` measures what can still improve.

## Benchmark

```
BENCH=all taskset -c 0 pnpm vitest run lib/solver/bench.test.ts --pool=forks
```
