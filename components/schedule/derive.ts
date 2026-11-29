/**
 * Derived numbers behind the schedule views: counts, streaks, team averages, preference
 * outcomes and version diffs. Pure functions over `Assignments`, unit tested.
 */
import { addDays, diffDays, isWeekend } from "@/lib/dates";
import type { Assignments, ISODate, UUID } from "@/lib/types";
import type { PrefMark } from "./types";

type HolidayLookup = Record<ISODate, string>;

/** Days this person works, ascending. */
export function datesWorked(assignments: Assignments, memberId: UUID): ISODate[] {
  return Object.keys(assignments)
    .filter((d) => assignments[d]?.includes(memberId))
    .sort();
}

/** Longest run of consecutive calendar days in an ascending list. */
export function longestStreak(dates: readonly ISODate[]): number {
  let best = 0;
  let run = 0;
  let prev: ISODate | null = null;
  for (const d of dates) {
    run = prev !== null && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export interface PersonCounts {
  total: number;
  /** Saturday and Sunday shifts (what the solver's F2 counts). */
  weekendDays: number;
  holidays: number;
  longestStreak: number;
}

export function personCounts(
  assignments: Assignments,
  holidays: HolidayLookup,
  memberId: UUID,
): PersonCounts {
  const dates = datesWorked(assignments, memberId);
  return {
    total: dates.length,
    weekendDays: dates.filter((d) => isWeekend(d)).length,
    holidays: dates.filter((d) => holidays[d] !== undefined).length,
    longestStreak: longestStreak(dates),
  };
}

/** Mean of each count over the given people (0s when there is nobody). */
export function teamAverages(
  assignments: Assignments,
  holidays: HolidayLookup,
  memberIds: readonly UUID[],
): PersonCounts {
  const all = memberIds.map((id) => personCounts(assignments, holidays, id));
  const mean = (pick: (c: PersonCounts) => number) =>
    all.length ? all.reduce((sum, c) => sum + pick(c), 0) / all.length : 0;
  return {
    total: mean((c) => c.total),
    weekendDays: mean((c) => c.weekendDays),
    holidays: mean((c) => c.holidays),
    longestStreak: mean((c) => c.longestStreak),
  };
}

export interface NextShift {
  date: ISODate;
  /** 0 = today. */
  inDays: number;
  holidayName?: string;
  weekend: boolean;
  /** Teammates on the same day. */
  withIds: UUID[];
}

/** The next `limit` shifts on or after `today` (earliest first). */
export function nextShifts(
  assignments: Assignments,
  holidays: HolidayLookup,
  memberId: UUID,
  today: ISODate,
  limit = 2,
): NextShift[] {
  return datesWorked(assignments, memberId)
    .filter((d) => d >= today)
    .slice(0, limit)
    .map((date) => ({
      date,
      inDays: diffDays(today, date),
      ...(holidays[date] !== undefined ? { holidayName: holidays[date] } : {}),
      weekend: isWeekend(date),
      withIds: (assignments[date] ?? []).filter((id) => id !== memberId),
    }));
}

/* ------------------------------ preferences ------------------------------- */

export interface PrefOutcome {
  memberId: UUID;
  pref: PrefMark;
  /** Prefer-to-work and on, or prefer-not and off. */
  honored: boolean;
}

/** Everyone who painted a preference on `date`, and whether the schedule honoured it. */
export function dayOutcomes(
  date: ISODate,
  assignments: Assignments,
  prefs: Record<UUID, Record<ISODate, PrefMark>>,
): PrefOutcome[] {
  const on = new Set(assignments[date] ?? []);
  const out: PrefOutcome[] = [];
  for (const [memberId, marks] of Object.entries(prefs)) {
    const pref = marks[date];
    if (!pref) continue;
    const working = on.has(memberId);
    out.push({ memberId, pref, honored: pref === "PW" ? working : !working });
  }
  return out;
}

export interface PrefRate {
  honored: number;
  total: number;
}
export interface PrefRates {
  prefer: PrefRate;
  preferNot: PrefRate;
}

export function preferenceRates(
  assignments: Assignments,
  prefs: Record<UUID, Record<ISODate, PrefMark>>,
  memberId?: UUID,
): PrefRates {
  const rates: PrefRates = {
    prefer: { honored: 0, total: 0 },
    preferNot: { honored: 0, total: 0 },
  };
  for (const [id, marks] of Object.entries(prefs)) {
    if (memberId && id !== memberId) continue;
    for (const [date, pref] of Object.entries(marks)) {
      const working = assignments[date]?.includes(id) ?? false;
      const rate = pref === "PW" ? rates.prefer : rates.preferNot;
      rate.total++;
      if (pref === "PW" ? working : !working) rate.honored++;
    }
  }
  return rates;
}

/** Whole-number percent, or null when nobody painted that mark (so the UI can skip it). */
export function percent(rate: PrefRate): number | null {
  return rate.total === 0 ? null : Math.round((rate.honored / rate.total) * 100);
}

/** Dates (within `dates`, if given) where this person's preference was missed. */
export function missedDates(
  assignments: Assignments,
  prefs: Record<UUID, Record<ISODate, PrefMark>>,
  memberId: UUID,
): ISODate[] {
  return Object.entries(prefs[memberId] ?? {})
    .filter(([date, pref]) => {
      const working = assignments[date]?.includes(memberId) ?? false;
      return pref === "PW" ? !working : working;
    })
    .map(([date]) => date)
    .sort();
}

/* ------------------------------- versions --------------------------------- */

export interface VersionDiff {
  /** Days that are newly yours. */
  added: ISODate[];
  /** Days that are no longer yours. */
  removed: ISODate[];
  /** Net change in my counts, next minus previous. */
  delta: { shifts: number; weekendDays: number; holidays: number };
  /** Days where anybody's assignment changed (for highlighting the whole team). */
  changedDays: ISODate[];
  /** Days where my assignment changed. */
  myChangedDays: ISODate[];
}

export function diffVersions(
  previous: Assignments,
  next: Assignments,
  holidays: HolidayLookup,
  memberId: UUID | null,
): VersionDiff {
  const dates = [...new Set([...Object.keys(previous), ...Object.keys(next)])].sort();
  const key = (ids: UUID[] | undefined) => [...(ids ?? [])].sort().join(",");
  const changedDays = dates.filter((d) => key(previous[d]) !== key(next[d]));
  const added: ISODate[] = [];
  const removed: ISODate[] = [];
  if (memberId) {
    for (const d of changedDays) {
      const was = previous[d]?.includes(memberId) ?? false;
      const now = next[d]?.includes(memberId) ?? false;
      if (now && !was) added.push(d);
      if (was && !now) removed.push(d);
    }
  }
  const weekend = (ds: ISODate[]) => ds.filter((d) => isWeekend(d)).length;
  const holiday = (ds: ISODate[]) => ds.filter((d) => holidays[d] !== undefined).length;
  return {
    added,
    removed,
    delta: {
      shifts: added.length - removed.length,
      weekendDays: weekend(added) - weekend(removed),
      holidays: holiday(added) - holiday(removed),
    },
    changedDays,
    myChangedDays: [...added, ...removed].sort(),
  };
}

/** "+2", "-1", "0": signed integers for the change chips. */
export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}
