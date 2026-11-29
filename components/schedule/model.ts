/** Building the day-by-day view model from stored rows. Pure, so it is unit tested. */
import { teamInitials } from "@/lib/brand";
import type { MemberSummary } from "@/lib/data/types";
import type { AvailabilityRow, ISODate, ScheduleRow, TeamRow } from "@/lib/types";
import type { PrefMark, ScheduleModel, VersionInfo } from "./types";

export function buildModel(input: {
  team: Pick<TeamRow, "id" | "year" | "country" | "week_start">;
  members: Pick<MemberSummary, "id" | "name" | "color">[];
  meId: string | null;
  schedule: Pick<ScheduleRow, "assignments" | "rules_snapshot">;
  availability: Pick<AvailabilityRow, "member_id" | "date" | "state">[];
  today: ISODate;
}): ScheduleModel {
  const { team, members, schedule } = input;
  const initials = teamInitials(members.map((m) => m.name));
  const ids = new Set(members.map((m) => m.id));

  const prefs: ScheduleModel["prefs"] = {};
  for (const row of input.availability) {
    if ((row.state !== "PW" && row.state !== "PN") || !ids.has(row.member_id)) continue;
    (prefs[row.member_id] ??= {})[row.date] = row.state as PrefMark;
  }

  const broken = new Set<ISODate>();
  for (const rule of schedule.rules_snapshot.brokenRules ?? []) {
    for (const d of rule.dates) broken.add(d);
  }

  return {
    teamId: team.id,
    year: team.year,
    country: team.country,
    weekStart: team.week_start,
    people: members.map((m, i) => ({
      id: m.id,
      name: m.name,
      color: m.color,
      initials: initials[i] ?? m.name.slice(0, 1),
    })),
    meId: input.meId,
    assignments: schedule.assignments,
    holidays: Object.fromEntries(schedule.rules_snapshot.holidays.map((h) => [h.date, h.name])),
    prefs,
    broken: [...broken].sort(),
    today: input.today,
  };
}

export function versionInfo(
  s: Pick<ScheduleRow, "id" | "version" | "status" | "created_at" | "rules_snapshot">,
): VersionInfo {
  const solveStatus = s.rules_snapshot.solveStatus;
  return {
    id: s.id,
    version: s.version,
    status: s.status,
    solveStatus,
    reviewable: solveStatus === "optimal" || solveStatus === "feasible",
    createdAt: s.created_at,
  };
}
