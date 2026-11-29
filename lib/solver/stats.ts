/**
 * Pure helpers to measure a schedule. Shared by the solver, the stats page and exports, so
 * every surface reports the same numbers.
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
import {
  bandBounds,
  classTargets,
  inClass,
  isFairnessTemplate,
  proportionalSplit,
  waterFill,
  type FairnessTemplate,
} from "./targets";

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

/**
 * Fairness report for every enabled F1/F2/F3 rule in the request. `ok` uses exactly the
 * bands the solver enforces (lib/solver/targets.ts), with demand taken from the schedule
 * itself (so locked and relaxed days count as they are). `target` is the mean ideal count;
 * with proportional F1 each person's own target follows their availability.
 */
export function computeFairness(
  req: SolveRequest,
  stats: Record<UUID, MemberStats>,
): FairnessResult[] {
  const t = getTranslator("solver.fairness");
  const out: FairnessResult[] = [];
  const ids = req.members.map((m) => m.id);
  const names = new Map(req.members.map((m) => [m.id, m.name]));

  for (const rule of req.rules) {
    if (!isFairnessTemplate(rule.templateId)) continue;
    const template = rule.templateId;
    const key = template === "F1" ? "total" : template === "F2" ? "weekends" : "holidays";
    const actual = Object.fromEntries(ids.map((id) => [id, stats[id]?.[key] ?? 0]));
    const values = ids.map((id) => actual[id]!);
    const demand = values.reduce((a, b) => a + b, 0);
    const band = (rule.params as RuleParamsMap["F1"]).band;
    const proportional =
      template === "F1" ? (rule.params as RuleParamsMap["F1"]).proportional : false;
    const base = classTargets(req, template, band, proportional);
    const targets =
      template === "F1" && proportional
        ? proportionalSplit(demand, base.available)
        : waterFill(demand, base.available);
    const ok = ids.every((id, p) => {
      const [lo, hi] = bandBounds(targets[p]!, band);
      return actual[id]! >= lo && actual[id]! <= hi;
    });
    const mean = ids.length ? demand / ids.length : 0;
    const result: FairnessResult = {
      ruleId: rule.id,
      label: t(template),
      target: Math.round(mean * 10) / 10,
      actual,
      ok,
    };
    const note = fairnessNote(req, template, values, base.available, demand, proportional, names);
    if (note) result.note = note;
    out.push(result);
  }
  return out;
}

/** Why the split isn't perfectly even, in one sentence (or undefined when it is). */
function fairnessNote(
  req: SolveRequest,
  template: FairnessTemplate,
  values: number[],
  available: number[],
  demand: number,
  proportional: boolean,
  names: Map<string, string>,
): string | undefined {
  if (values.length < 2) return undefined;
  const max = Math.max(...values);
  const min = Math.min(...values);
  if (max === min) return undefined;
  const t = getTranslator("solver.fairness.notes");
  const ids = req.members.map((m) => m.id);
  const low = values.map((v, i) => (v === min ? i : -1)).filter((i) => i >= 0);
  const others = values.filter((v) => v !== min);
  const lo = Math.min(...others);
  const hi = Math.max(...others);
  const othersLabel = lo === hi ? String(lo) : `${lo}–${hi}`;
  if (low.length === 1) {
    const i = low[0]!;
    const needed = req.days.filter((d) => d.required > 0 && inClass(template, d));
    const marks = req.availability[ids[i]!] ?? {};
    const unavailable = needed.filter((d) => marks[d.date] === "U").length;
    // Blame availability only when it's a real share of the class; a 1-day gap from an
    // uneven split ("365 shifts, 3 people") is explained as such below.
    const uneven = demand % values.length !== 0 && max - min === 1;
    if (unavailable > 0 && (!uneven || unavailable >= 0.25 * needed.length))
      return t("unavailable", {
        name: names.get(ids[i]!) ?? "",
        value: min,
        others: othersLabel,
        unavailable,
        total: needed.length,
        cls: template,
      });
  }
  if (template === "F1" && proportional && new Set(available).size > 1) return t("proportional");
  if (demand % values.length !== 0 && max - min === 1)
    return t("uneven", { demand, people: values.length, cls: template });
  return t("rules");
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
