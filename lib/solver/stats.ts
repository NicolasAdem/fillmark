/**
 * Pure helpers to measure a schedule. Shared by the stub, the real solver, the stats page
 * and exports, so every surface reports the same numbers.
 */
import { addDays } from "@/lib/dates";
import { getTranslator } from "@/lib/i18n/translator";
import type {
  Assignments,
  FairnessResult,
  MemberStats,
  RuleParamsMap,
  SolveRequest,
  UUID,
} from "@/lib/types";

/** v1 has no shift length setting; a day of on-call counts as 24 h. */
export const HOURS_PER_SHIFT = 24;

export function computeStats(
  req: SolveRequest,
  assignments: Assignments,
  hoursPerShift = HOURS_PER_SHIFT,
): Record<UUID, MemberStats> {
  const stats: Record<UUID, MemberStats> = {};
  for (const m of req.members) {
    stats[m.id] = {
      total: 0,
      weekends: 0,
      holidays: 0,
      hours: 0,
      prefHonored: 0,
      prefTotal: 0,
      longestStreak: 0,
    };
  }
  const streak: Record<UUID, number> = {};
  let prevDate: string | null = null;

  for (const day of req.days) {
    const working = new Set(assignments[day.date] ?? []);
    const consecutive = prevDate !== null && addDays(prevDate, 1) === day.date;
    for (const m of req.members) {
      const s = stats[m.id]!;
      const on = working.has(m.id);
      if (on) {
        s.total++;
        s.hours += hoursPerShift;
        if (day.isWeekend) s.weekends++;
        if (day.holidayName) s.holidays++;
        streak[m.id] = consecutive ? (streak[m.id] ?? 0) + 1 : 1;
        s.longestStreak = Math.max(s.longestStreak, streak[m.id]!);
      } else {
        streak[m.id] = 0;
      }
      const pref = req.availability[m.id]?.[day.date];
      if (pref === "PW" || pref === "PN") {
        s.prefTotal++;
        if ((pref === "PW" && on) || (pref === "PN" && !on)) s.prefHonored++;
      }
    }
    prevDate = day.date;
  }
  return stats;
}

/** Days each member is not Unavailable: the basis for proportional targets (F1). */
export function availableDays(req: SolveRequest): Record<UUID, number> {
  const out: Record<UUID, number> = {};
  for (const m of req.members) {
    const marks = req.availability[m.id] ?? {};
    out[m.id] = req.days.filter((d) => marks[d.date] !== "U").length;
  }
  return out;
}

/** Fairness report for every enabled F1/F2/F3 rule in the request. */
export function computeFairness(
  req: SolveRequest,
  stats: Record<UUID, MemberStats>,
): FairnessResult[] {
  const t = getTranslator("solver.fairness");
  const out: FairnessResult[] = [];
  const ids = req.members.map((m) => m.id);
  const avail = availableDays(req);
  const totalAvail = ids.reduce((sum, id) => sum + (avail[id] ?? 0), 0) || 1;

  for (const rule of req.rules) {
    if (rule.templateId !== "F1" && rule.templateId !== "F2" && rule.templateId !== "F3") continue;
    const key =
      rule.templateId === "F1" ? "total" : rule.templateId === "F2" ? "weekends" : "holidays";
    const actual = Object.fromEntries(ids.map((id) => [id, stats[id]?.[key] ?? 0]));
    const values = Object.values(actual);
    const sum = values.reduce((a, b) => a + b, 0);
    const mean = ids.length ? sum / ids.length : 0;
    const band = (rule.params as RuleParamsMap["F1"]).band;
    let ok: boolean;
    if (rule.templateId === "F1" && (rule.params as RuleParamsMap["F1"]).proportional) {
      ok = ids.every((id) => Math.abs(actual[id]! - (sum * avail[id]!) / totalAvail) <= band + 0.5);
    } else {
      ok = values.length === 0 || Math.max(...values) - Math.min(...values) <= band;
    }
    out.push({
      ruleId: rule.id,
      label: t(rule.templateId),
      target: Math.round(mean * 10) / 10,
      actual,
      ok,
    });
  }
  return out;
}

/** Number of (date, member) cells that differ between two versions. */
export function countChangedCells(previous: Assignments | undefined, next: Assignments): number {
  if (!previous) return 0;
  let changed = 0;
  const dates = new Set([...Object.keys(previous), ...Object.keys(next)]);
  for (const date of dates) {
    const a = new Set(previous[date] ?? []);
    const b = new Set(next[date] ?? []);
    for (const id of a) if (!b.has(id)) changed++;
    for (const id of b) if (!a.has(id)) changed++;
  }
  return changed;
}
