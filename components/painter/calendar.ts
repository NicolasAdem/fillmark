/** Month-grid layout for the painter. Pure, UTC-only. */
import { addDays, parseISODate, startOfWeek } from "@/lib/dates";
import type { ISODate, ISOWeekday } from "@/lib/types";

/**
 * Six rows of seven slots for a month (null = padding), so every month has the same height
 * and nothing shifts while swiping between them.
 */
export function monthSlots(year: number, month: number, weekStart: ISOWeekday): (ISODate | null)[] {
  const m = String(month).padStart(2, "0");
  const first: ISODate = `${year}-${m}-01`;
  const start = startOfWeek(first, weekStart);
  const out: (ISODate | null)[] = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    out.push(d.slice(0, 7) === `${year}-${m}` ? d : null);
  }
  return out;
}

export const MONTHS_OF_YEAR = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

/** Clamp a date into the year (keyboard navigation stops at the edges). */
export function clampToYear(date: ISODate, year: number): ISODate {
  if (date < `${year}-01-01`) return `${year}-01-01`;
  if (date > `${year}-12-31`) return `${year}-12-31`;
  return date;
}

/** Same day-of-month in the month `delta` months away, clamped to that month's length. */
export function addMonthsClamped(date: ISODate, delta: number): ISODate {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + delta, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

/* -------------------------------------------------------------------------- */
/* Year model: everything static about the canvas, computed once per year     */
/* -------------------------------------------------------------------------- */

export interface DaySlot {
  date: ISODate;
  day: number;
  weekend: boolean;
  holiday?: string;
  /** "Tuesday 14 July" in the team's locale. */
  label: string;
}

export interface MonthModel {
  month: number;
  name: string;
  /** 42 slots, null = padding. */
  slots: (DaySlot | null)[];
  holidays: Array<{ date: ISODate; day: number; name: string }>;
}

export interface YearModel {
  year: number;
  months: MonthModel[];
  weekdays: Array<{ weekday: ISOWeekday; narrow: string; long: string }>;
}

export function buildYearModel(
  year: number,
  weekStart: ISOWeekday,
  locale: string,
  holidays: ReadonlyArray<{ date: ISODate; name: string }>,
): YearModel {
  const holidayByDate = new Map(holidays.map((h) => [h.date, h.name]));
  const dayLabel = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const narrow = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });

  const months = MONTHS_OF_YEAR.map((month): MonthModel => {
    const slots = monthSlots(year, month, weekStart).map((date): DaySlot | null => {
      if (!date) return null;
      const dt = parseISODate(date);
      const wd = dt.getUTCDay();
      const holiday = holidayByDate.get(date);
      return {
        date,
        day: dt.getUTCDate(),
        weekend: wd === 0 || wd === 6,
        ...(holiday ? { holiday } : {}),
        label: dayLabel.format(dt),
      };
    });
    return {
      month,
      name: monthName.format(new Date(Date.UTC(year, month - 1, 1))),
      slots,
      holidays: slots.flatMap((s) =>
        s?.holiday ? [{ date: s.date, day: s.day, name: s.holiday }] : [],
      ),
    };
  });

  // 2024-01-01 is a Monday, so ISO weekday n is 2024-01-n.
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const weekday = (((weekStart - 1 + i) % 7) + 1) as ISOWeekday;
    const dt = new Date(Date.UTC(2024, 0, weekday));
    return { weekday, narrow: narrow.format(dt), long: long.format(dt) };
  });
  return { year, months, weekdays };
}
