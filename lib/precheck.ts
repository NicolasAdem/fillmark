/**
 * Instant feasibility checks that run in the browser before calling the solver, so people
 * see "Christmas has nobody free" while they paint, not after pressing Generate.
 *
 * Owner: solver agent. Pure, synchronous, no HiGHS, a few milliseconds for a full year.
 * Returns message *keys* + ICU values (namespace "solver": `conflicts.<code>` and
 * `fixes.<code>`) so the UI renders copy via next-intl, plus the same machine-readable fix
 * patches the solver returns. `renderPrecheckIssue()` turns one into the contract's
 * `Conflict` shape (plain English) when you don't need custom rendering.
 *
 * Checks: days with fewer free people than needed; total capacity vs demand with the rest
 * bound; a Hall / max-flow check over days x people (tightest window of dates); the tight
 * rest pattern (3 people, 1 per day, 2 hard rest days); contradictory rules (fixed day vs
 * never-together, fixed day on an unavailable day, fixed days vs in-a-row / rest / band).
 * See lib/solver/precheck-core.ts.
 */
import { getTranslator } from "@/lib/i18n/translator";
import { renderIssue, type Issue, type SolverT } from "@/lib/solver/issues";
import { precheckPrepared } from "@/lib/solver/precheck-core";
import { prepare } from "@/lib/solver/prepare";
import type { Conflict, SolveRequest } from "@/lib/types";

export type { ConflictCode as PrecheckCode, FixCode, IssueFix } from "@/lib/solver/issues";

/** One finding. `severity: "error"` means the hard rules can't all hold. */
export type PrecheckIssue = Issue;

export function precheck(req: SolveRequest): PrecheckIssue[] {
  return precheckPrepared(prepare(req));
}

/** Plain-English rendering (same copy the solver uses for `conflicts`). */
export function renderPrecheckIssue(issue: PrecheckIssue, country?: string | null): Conflict {
  return renderIssue(issue, getTranslator("solver") as unknown as SolverT, country);
}
