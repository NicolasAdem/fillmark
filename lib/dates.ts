/**
 * Calendar-date helpers. Fillmark dates are `YYYY-MM-DD` strings (ISODate) interpreted in
 * UTC, so a day never shifts because of the viewer's time zone. Never use `new Date("2027-01-01")`
 * + local getters on calendar days; use these helpers.
 */
import type { ISODate, ISOWeekday } from "@/lib/types";

export function toISODate(date: Date): ISODate {
  return date.toISOString().slice(0, 10);
}

/** Parse an ISODate as midnight UTC. */
export function parseISODate(date: ISODate): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(date: ISODate, days: number): ISODate {
  const dt = parseISODate(date);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toISODate(dt);
}

/** Whole days from `a` to `b` (positive when b is later). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

/** Every date of `year`, ascending. */
export function datesOfYear(year: number): ISODate[] {
  const out: ISODate[] = [];
  const start = Date.UTC(year, 0, 1);
  for (let i = 0; i < daysInYear(year); i++) out.push(toISODate(new Date(start + i * 86_400_000)));
  return out;
}

/** Inclusive range from `start` to `end`. */
export function dateRange(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** ISO weekday, 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: ISODate): ISOWeekday {
  const js = parseISODate(date).getUTCDay(); // 0 = Sunday
  return (js === 0 ? 7 : js) as ISOWeekday;
}

/** Saturday and Sunday by default. */
export const DEFAULT_WEEKEND: readonly ISOWeekday[] = [6, 7];

export function isWeekend(
  date: ISODate,
  weekend: readonly ISOWeekday[] = DEFAULT_WEEKEND,
): boolean {
  return weekend.includes(isoWeekday(date));
}

/** 1-12 */
export function monthOf(date: ISODate): number {
  return Number(date.slice(5, 7));
}

/** The first day of the week containing `date`, for a team's `week_start`. */
export function startOfWeek(date: ISODate, weekStart: ISOWeekday): ISODate {
  const offset = (isoWeekday(date) - weekStart + 7) % 7;
  return addDays(date, -offset);
}

/**
 * Weekend key: the date of that weekend's Saturday (Sunday maps back to Saturday).
 * Used to count "weekends" for F2/S5 consistently everywhere.
 */
export function weekendKey(date: ISODate): ISODate | null {
  const wd = isoWeekday(date);
  if (wd === 6) return date;
  if (wd === 7) return addDays(date, -1);
  return null;
}

/** Today in UTC as ISODate (server-safe; pass `now` in tests). */
export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}
