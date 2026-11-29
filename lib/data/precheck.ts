/**
 * Thin wrapper around lib/precheck.ts (owned by the solver agent). Falls back to "no
 * issues" if the module throws, so a solver-side change can never block the generate flow.
 */
import { precheck as rawPrecheck, type PrecheckIssue } from "@/lib/precheck";
import type { SolveRequest } from "@/lib/types";

export type { PrecheckIssue };

export function safePrecheck(req: SolveRequest): PrecheckIssue[] {
  try {
    const issues = rawPrecheck(req);
    return Array.isArray(issues) ? issues : [];
  } catch (err) {
    console.warn("[precheck] skipped", err);
    return [];
  }
}

/** Errors stop Generate; warnings are shown but never block. */
export function blocking(issues: PrecheckIssue[]): PrecheckIssue[] {
  return issues.filter((i) => i.severity === "error");
}
