/**
 * Building the solve request from database rows, and the schedule row from the response.
 * Pure: the generate flow, its tests and the fix loop all go through here.
 */
import { addDays, datesOfYear } from "@/lib/dates";
import { buildSolveRequest } from "@/lib/solve-request";
import type {
  ISODate,
  RuleInstanceRow,
  SolveRequest,
  SolveResponse,
  SolveStatus,
} from "@/lib/types";
import type { GenerateSnapshot, NewSchedule } from "./types";

/** relaxed / infeasible schedules are saved (so people can see why) but can't be reviewed. */
export function isReviewable(status: SolveStatus): boolean {
  return status === "optimal" || status === "feasible";
}

/**
 * ST1 "lock past days": when regenerating mid-year, days up to yesterday keep the previous
 * assignments. Only meaningful for the calendar year that is actually running.
 */
export function lockedUntilFor(
  year: number,
  today: ISODate,
  lockPast: boolean,
): ISODate | undefined {
  if (!lockPast) return undefined;
  const dates = datesOfYear(year);
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  if (today <= first) return undefined;
  if (today > last) return last;
  return addDays(today, -1);
}

function st1(rules: RuleInstanceRow[]): RuleInstanceRow | undefined {
  return rules.find((r) => r.template_id === "ST1" && r.enabled);
}

export function buildGenerateRequest(snapshot: GenerateSnapshot, today: ISODate): SolveRequest {
  const { team, previous } = snapshot;
  const keep = st1(snapshot.rules);
  const hasPrevious = !!previous && Object.keys(previous.assignments).length > 0;
  const lockPast = keep ? (keep.params as { lockPast?: boolean }).lockPast !== false : false;
  const lockedUntil = hasPrevious ? lockedUntilFor(team.year, today, lockPast) : undefined;

  return buildSolveRequest({
    team,
    members: snapshot.members,
    availability: snapshot.availability,
    holidays: snapshot.holidays,
    rules: snapshot.rules,
    coverageOverrides: snapshot.coverageOverrides,
    ...(hasPrevious && keep ? { previous: previous.assignments } : {}),
    ...(lockedUntil && hasPrevious && keep ? { lockedUntil } : {}),
  });
}

/**
 * The columns of a new `schedules` row (version and status are the database's business).
 * Coverage is frozen from the team's numbers and overrides, not recovered from `days`.
 */
export function toScheduleRecord(
  req: SolveRequest,
  res: SolveResponse,
  source?: Pick<GenerateSnapshot, "team" | "coverageOverrides">,
): NewSchedule {
  const overrides = source?.coverageOverrides.map((o) => ({ date: o.date, required: o.required }));
  return {
    assignments: res.assignments,
    stats: res.stats,
    fairness: res.fairness,
    conflicts: res.conflicts,
    rules_snapshot: {
      rules: req.rules,
      coverage: source
        ? {
            weekday: source.team.coverage_weekday,
            weekend: source.team.coverage_weekend,
            holiday: source.team.coverage_holiday,
          }
        : coverageOf(req),
      ...(overrides?.length ? { coverageOverrides: overrides } : {}),
      holidays: req.days
        .filter((d) => d.holidayName)
        .map((d) => ({ date: d.date, name: d.holidayName! })),
      solveStatus: res.status,
      ...(res.brokenRules?.length ? { brokenRules: res.brokenRules } : {}),
      solveMs: res.solveMs,
    },
  };
}

/** Recover per-category coverage from the days array (weekday / weekend / holiday). */
function coverageOf(req: SolveRequest) {
  const pick = (f: (d: SolveRequest["days"][number]) => boolean) => req.days.find(f)?.required ?? 0;
  return {
    weekday: pick((d) => !d.isWeekend && !d.holidayName),
    weekend: pick((d) => d.isWeekend && !d.holidayName),
    holiday: pick((d) => !!d.holidayName),
  };
}
