/**
 * Turning conflicts (precheck issues and solver conflicts) into the cards the generate flow
 * shows, with their one-click fixes.
 */
import type { Conflict, ConflictFix, ISODate, SolveRequest } from "@/lib/types";
import { categoryOf } from "./patch";
import type { PrecheckIssue } from "./precheck";

export interface ConflictCard {
  id: string;
  /** Present when the message is a message key + values (precheck); else `text`. */
  code?: PrecheckIssue["code"];
  values?: PrecheckIssue["values"];
  text?: string;
  dates: ISODate[];
  fixes: Array<{
    /** Key under team.generate.fixes when `label` is absent. */
    kind?: "lowerCoverage" | "dropHoliday";
    label?: string;
    values?: Record<string, string | number>;
    patch: ConflictFix["patch"];
  }>;
}

/**
 * Precheck issues -> cards. "Only 3 are free but 4 are needed" on 261 weekdays is one
 * problem, not 261: ordinary days with the same numbers share a card (and one fix);
 * public holidays get their own, because "treat it as a normal day" is specific to each.
 */
export function cardsFromIssues(issues: PrecheckIssue[], req: SolveRequest): ConflictCard[] {
  const cards: ConflictCard[] = [];
  const groups = new Map<string, PrecheckIssue[]>();

  issues.forEach((issue, index) => {
    const date = issue.dates[0];
    const day = date ? req.days.find((d) => d.date === date) : undefined;
    if (issue.code !== "notEnoughPeople" || !date || !day) {
      cards.push({
        id: `${issue.code}-${issue.memberIds[0] ?? index}`,
        code: issue.code,
        values: issue.values,
        dates: issue.dates,
        fixes: [],
      });
      return;
    }
    const available = Number(issue.values.available ?? 0);
    if (day.holidayName) {
      cards.push({
        id: `${issue.code}-${date}`,
        code: issue.code,
        values: issue.values,
        dates: [date],
        fixes: [
          {
            kind: "dropHoliday",
            values: { name: day.holidayName },
            patch: { kind: "holiday", date, enabled: false },
          },
          lowerCoverageFix([date], available, req),
        ],
      });
      return;
    }
    const key = `${available}/${issue.values.required}`;
    groups.set(key, [...(groups.get(key) ?? []), issue]);
  });

  for (const [key, group] of groups) {
    const first = group[0]!;
    const dates = group.flatMap((i) => i.dates);
    const available = Number(first.values.available ?? 0);
    cards.push({
      id: `${first.code}-${key}`,
      code: first.code,
      values: first.values,
      dates,
      fixes: [lowerCoverageFix(dates, available, req)],
    });
  }
  return cards;
}

function lowerCoverageFix(
  dates: ISODate[],
  available: number,
  req: SolveRequest,
): ConflictCard["fixes"][number] {
  const holidays = req.days
    .filter((d) => d.holidayName)
    .map((d) => ({ date: d.date, enabled: true }));
  const categories = [...new Set(dates.map((d) => categoryOf(d, holidays)))];
  return {
    kind: "lowerCoverage",
    values: { required: available, categories: categories.join(",") },
    patch: { kind: "coverage", dates, required: available },
  };
}

/** Solver conflict (already worded server-side) -> card. */
export function cardFromConflict(conflict: Conflict, index: number): ConflictCard {
  return {
    id: `${conflict.ruleId}-${conflict.dates[0] ?? index}-${index}`,
    text: conflict.message,
    dates: conflict.dates,
    fixes: conflict.fixes.map((f) => ({ label: f.label, patch: f.patch })),
  };
}
