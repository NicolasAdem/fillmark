/**
 * Build a SolveRequest from database rows. The one place that maps tables -> contract, so
 * the rules page, the generate button and tests all send the same thing.
 */
import { datesOfYear, isWeekend } from "@/lib/dates";
import type {
  Assignments,
  AvailabilityMap,
  AvailabilityRow,
  HolidayRow,
  ISODate,
  MemberRow,
  RuleInstanceRow,
  SolveDay,
  SolveRequest,
  SolveWeights,
  TeamRow,
} from "@/lib/types";

export const DEFAULT_WEIGHTS: SolveWeights = { fairness: 10, preferences: 5, stability: 3 };

export interface BuildSolveRequestInput {
  team: Pick<TeamRow, "year" | "coverage_weekday" | "coverage_weekend" | "coverage_holiday">;
  members: Pick<MemberRow, "id" | "name">[];
  availability: AvailabilityRow[];
  holidays: Pick<HolidayRow, "date" | "name" | "enabled">[];
  rules: RuleInstanceRow[];
  previous?: Assignments;
  /** Usually yesterday, when ST1.lockPast is on and a previous version exists. */
  lockedUntil?: ISODate;
  weights?: SolveWeights;
}

export function buildDays(
  team: BuildSolveRequestInput["team"],
  holidays: BuildSolveRequestInput["holidays"],
): SolveDay[] {
  const holidayByDate = new Map(holidays.filter((h) => h.enabled).map((h) => [h.date, h.name]));
  return datesOfYear(team.year).map((date) => {
    const holidayName = holidayByDate.get(date);
    const weekend = isWeekend(date);
    const required = holidayName
      ? team.coverage_holiday
      : weekend
        ? team.coverage_weekend
        : team.coverage_weekday;
    return holidayName
      ? { date, required, isWeekend: weekend, holidayName }
      : { date, required, isWeekend: weekend };
  });
}

export function buildSolveRequest(input: BuildSolveRequestInput): SolveRequest {
  const memberIds = new Set(input.members.map((m) => m.id));
  const yearPrefix = `${input.team.year}-`;
  const availability: AvailabilityMap = Object.fromEntries(input.members.map((m) => [m.id, {}]));
  for (const row of input.availability) {
    if (!memberIds.has(row.member_id) || !row.date.startsWith(yearPrefix)) continue;
    availability[row.member_id]![row.date] = row.state;
  }

  const req: SolveRequest = {
    year: input.team.year,
    days: buildDays(input.team, input.holidays),
    // v1: members.fte does not exist yet; everyone is full-time.
    members: input.members.map((m) => ({ id: m.id, name: m.name, fte: 1 })),
    availability,
    rules: input.rules
      .filter((r) => r.enabled)
      .map((r) => ({ id: r.id, templateId: r.template_id, params: r.params, hard: r.hard })),
    weights: input.weights ?? DEFAULT_WEIGHTS,
  };
  if (input.previous) req.previous = input.previous;
  if (input.lockedUntil) req.lockedUntil = input.lockedUntil;
  return req;
}
