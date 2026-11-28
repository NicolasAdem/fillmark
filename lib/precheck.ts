/**
 * Instant feasibility checks that run in the browser before calling the solver, so people
 * see "Christmas has nobody free" while they paint, not after pressing Generate.
 *
 * Owner: solver agent. Pure, synchronous, no HiGHS. Returns message *keys* + values so the
 * UI renders copy via next-intl (namespace "solver.conflicts").
 */
import type { ISODate, SolveRequest, UUID } from "@/lib/types";

export type PrecheckCode = "notEnoughPeople" | "nobodyAvailable";

export interface PrecheckIssue {
  code: PrecheckCode;
  severity: "error" | "warning";
  dates: ISODate[];
  memberIds: UUID[];
  /** ICU values for `solver.conflicts.<code>`. Dates are ISODates; format them in the UI. */
  values: Record<string, string | number>;
}

export function precheck(req: SolveRequest): PrecheckIssue[] {
  const issues: PrecheckIssue[] = [];

  for (const day of req.days) {
    if (day.required === 0) continue;
    const free = req.members
      .filter((m) => req.availability[m.id]?.[day.date] !== "U")
      .map((m) => m.id);
    if (free.length < day.required) {
      issues.push({
        code: "notEnoughPeople",
        severity: "error",
        dates: [day.date],
        memberIds: free,
        values: { date: day.date, available: free.length, required: day.required },
      });
    }
  }

  for (const m of req.members) {
    const marks = req.availability[m.id] ?? {};
    if (req.days.length > 0 && req.days.every((d) => marks[d.date] === "U")) {
      issues.push({
        code: "nobodyAvailable",
        severity: "warning",
        dates: [],
        memberIds: [m.id],
        values: { name: m.name },
      });
    }
  }

  return issues;
}
