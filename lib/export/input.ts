import type { HolidayRow, ScheduleRow, TeamRow } from "@/lib/types";
import type { MemberSummary } from "@/lib/data/types";
import type { ExportInput } from "./types";

/**
 * Shapes database rows into exporter input. Throws if the schedule is not approved: drafts
 * and rejected versions never leave Fillmark.
 */
export function toExportInput(args: {
  team: TeamRow;
  members: Pick<MemberSummary, "id" | "name" | "color">[];
  holidays: HolidayRow[];
  schedule: ScheduleRow;
  origin: string;
}): ExportInput {
  const { team, members, holidays, schedule, origin } = args;
  if (schedule.status !== "approved") {
    throw new Error("Only approved schedules can be exported.");
  }
  return {
    teamId: team.id,
    teamName: team.name,
    year: team.year,
    country: team.country,
    weekStart: team.week_start,
    members: members.map((m) => ({ id: m.id, name: m.name, color: m.color })),
    assignments: schedule.assignments,
    stats: schedule.stats,
    holidays: Object.fromEntries(holidays.filter((h) => h.enabled).map((h) => [h.date, h.name])),
    version: schedule.version,
    createdAt: schedule.created_at,
    origin,
  };
}

/** A valid calendar with no events: a feed token that exists before anything is approved. */
export function emptyExportInput(
  team: { id: string; name: string; year: number },
  origin: string,
): ExportInput {
  return {
    teamId: team.id,
    teamName: team.name,
    year: team.year,
    country: "US",
    weekStart: 1,
    members: [],
    assignments: {},
    stats: {},
    holidays: {},
    version: 1,
    createdAt: "2000-01-01T00:00:00Z",
    origin,
  };
}
