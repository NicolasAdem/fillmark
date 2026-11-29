/**
 * Turning conflicts (precheck issues and solver conflicts) into the cards the generate flow
 * and the rules page show, with their one-click fixes.
 *
 * Precheck issues come from lib/precheck.ts (solver agent) as message codes + values with
 * ready-made fixes; we keep those fixes as they are. The one thing we add is grouping: "only
 * 3 are free but 4 are needed" on every weekday is one problem, not 52 runs of five days, so
 * ordinary short days with the same numbers share a card whose fix changes the C1 rule for
 * that kind of day (a team setting), not hundreds of per-date overrides.
 */
import type { Conflict, ConflictFix, ISODate, RuleTemplateId, SolveRequest } from "@/lib/types";
import type { IssueFix } from "@/lib/solver/issues";
import { categoryOf, type DayCategory } from "./patch";
import type { PrecheckIssue } from "./precheck";

export interface ConflictCardFix {
  /** Plain words (solver conflicts are worded server-side). */
  label?: string;
  /** A precheck fix: rendered with `solver.fixes.<code>`. */
  issueFix?: IssueFix;
  /** A grouped coverage fix: rendered with `team.generate.fixes.lowerCoverage`. */
  kind?: "lowerCoverage";
  values?: Record<string, string | number>;
  patch: ConflictFix["patch"];
}

export interface ConflictCard {
  id: string;
  /** Present when the message is a message key + values (precheck); else `text`. */
  code?: PrecheckIssue["code"];
  values?: PrecheckIssue["values"];
  text?: string;
  /** Set for grouped short-staffed days: rendered with `team.generate.groups.*`. */
  group?: { count: number };
  /** The rule card it belongs under on the rules page. */
  templateId?: RuleTemplateId;
  dates: ISODate[];
  fixes: ConflictCardFix[];
}

const SHORT = new Set<PrecheckIssue["code"]>(["notEnoughPeople", "notEnoughPeopleMany"]);

export function cardsFromIssues(issues: PrecheckIssue[], req: SolveRequest): ConflictCard[] {
  const templateOf = new Map(req.rules.map((r) => [r.id, r.templateId]));
  const dayOf = new Map(req.days.map((d) => [d.date, d]));
  const cards: ConflictCard[] = [];
  const groups = new Map<string, { issues: PrecheckIssue[]; dates: ISODate[] }>();

  issues.forEach((issue, index) => {
    const card: ConflictCard = {
      id: `${issue.code}-${issue.dates[0] ?? issue.memberIds[0] ?? index}-${index}`,
      code: issue.code,
      values: issue.values,
      dates: issue.dates,
      templateId: templateOf.get(issue.ruleId) ?? (SHORT.has(issue.code) ? "C1" : undefined),
      fixes: issue.fixes.map((f) => ({ issueFix: f, patch: f.patch })),
    };
    // Holidays (and runs that include one) keep their own card: their fixes are specific.
    const ordinary =
      SHORT.has(issue.code) && issue.dates.every((d) => dayOf.get(d) && !dayOf.get(d)!.holidayName);
    if (!ordinary) {
      cards.push(card);
      return;
    }
    const key = `${issue.values.available}/${issue.values.required}`;
    const g = groups.get(key) ?? { issues: [], dates: [] };
    g.issues.push(issue);
    g.dates.push(...issue.dates);
    groups.set(key, g);
  });

  for (const [key, g] of groups) {
    const first = g.issues[0]!;
    if (g.issues.length === 1) {
      // A single run: the solver's own card and fixes are the most precise.
      cards.push({
        id: `${first.code}-${key}`,
        code: first.code,
        values: first.values,
        dates: first.dates,
        templateId: "C1",
        fixes: first.fixes.map((f) => ({ issueFix: f, patch: f.patch })),
      });
      continue;
    }
    const available = Number(first.values.available ?? 0);
    const required = Number(first.values.required ?? 0);
    cards.push({
      id: `group-${key}`,
      code: "notEnoughPeople",
      values: { date: g.dates[0]!, available, required },
      group: { count: g.dates.length },
      dates: g.dates,
      templateId: "C1",
      fixes: [lowerCoverageFix(g.dates, available, req)],
    });
  }
  return cards;
}

/** Lower the per-kind-of-day coverage (team setting) for the kinds of day these dates are. */
function lowerCoverageFix(dates: ISODate[], available: number, req: SolveRequest): ConflictCardFix {
  const holidays = req.days
    .filter((d) => d.holidayName)
    .map((d) => ({ date: d.date, enabled: true }));
  const categories = [...new Set(dates.map((d) => categoryOf(d, holidays)))] as DayCategory[];
  const c1 = req.rules.find((r) => r.templateId === "C1");
  return {
    kind: "lowerCoverage",
    values: { required: available, categories: categories.join(",") },
    patch: c1
      ? {
          kind: "rule",
          ruleId: c1.id,
          params: Object.fromEntries(categories.map((c) => [c, available])),
        }
      : { kind: "coverage", dates, required: available },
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
