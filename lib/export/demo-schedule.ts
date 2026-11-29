/**
 * Demo mode only: `/t/demo` has no approved schedule (nobody generates one in a sandbox), so
 * exports would be empty. This builds a plain, fair round-robin from the Dream Team fixture so
 * every export can be tried without a database. Real teams never go through here.
 */
import { addDays, datesOfYear, isoWeekday } from "@/lib/dates";
import type {
  Assignments,
  AvailabilityRow,
  HolidayRow,
  MemberStats,
  ScheduleRow,
  TeamRow,
} from "@/lib/types";

export function demoSchedule(args: {
  team: TeamRow;
  members: Array<{ id: string }>;
  availability: AvailabilityRow[];
  holidays: HolidayRow[];
}): ScheduleRow {
  const { team, members, availability, holidays } = args;
  const cell = new Map(availability.map((a) => [`${a.member_id}|${a.date}`, a.state] as const));
  const holiday = new Set(holidays.filter((h) => h.enabled).map((h) => h.date));
  const dates = datesOfYear(team.year);

  const counts = new Map(members.map((m) => [m.id, { total: 0, weekends: 0, holidays: 0 }]));
  const assignments: Assignments = {};
  for (const date of dates) {
    const weekend = isoWeekday(date) >= 6;
    const yesterday = new Set(assignments[addDays(date, -1)] ?? []);
    const open = members.filter((m) => cell.get(`${m.id}|${date}`) !== "U");
    const rested = open.filter((m) => !yesterday.has(m.id));
    const pool = rested.length > 0 ? rested : open;
    const pick = [...pool].sort((a, b) => {
      const ca = counts.get(a.id)!;
      const cb = counts.get(b.id)!;
      const keyA = holiday.has(date) ? ca.holidays : weekend ? ca.weekends : ca.total;
      const keyB = holiday.has(date) ? cb.holidays : weekend ? cb.weekends : cb.total;
      return (
        keyA - keyB ||
        ca.total - cb.total ||
        (cell.get(`${b.id}|${date}`) === "PW" ? 1 : 0) -
          (cell.get(`${a.id}|${date}`) === "PW" ? 1 : 0) ||
        members.indexOf(a) - members.indexOf(b)
      );
    })[0];
    if (!pick) continue;
    assignments[date] = [pick.id];
    const c = counts.get(pick.id)!;
    c.total += 1;
    if (weekend) c.weekends += 1;
    if (holiday.has(date)) c.holidays += 1;
  }

  const stats: Record<string, MemberStats> = {};
  for (const m of members) {
    const c = counts.get(m.id)!;
    let prefHonored = 0;
    let prefTotal = 0;
    let streak = 0;
    let longest = 0;
    for (const date of dates) {
      const state = cell.get(`${m.id}|${date}`);
      const on = (assignments[date] ?? []).includes(m.id);
      if (state === "PW" || state === "PN") {
        prefTotal += 1;
        if ((state === "PW") === on) prefHonored += 1;
      }
      streak = on ? streak + 1 : 0;
      longest = Math.max(longest, streak);
    }
    stats[m.id] = {
      total: c.total,
      weekends: c.weekends,
      holidays: c.holidays,
      hours: c.total * 24,
      prefHonored,
      prefTotal,
      longestStreak: longest,
    };
  }

  return {
    id: "00000000-0000-4000-8000-00000000d3a0",
    team_id: team.id,
    version: 1,
    status: "approved",
    assignments,
    stats,
    fairness: [],
    conflicts: [],
    rules_snapshot: {
      rules: [],
      coverage: {
        weekday: team.coverage_weekday,
        weekend: team.coverage_weekend,
        holiday: team.coverage_holiday,
      },
      holidays: [],
      solveStatus: "optimal",
      solveMs: 0,
    },
    created_at: `${team.year - 1}-12-01T09:00:00.000Z`,
  };
}
