/**
 * Pattern engine: turns a pattern ("every other Friday from 8 Jan") into the dates it covers,
 * and parses typed ranges ("Jul 14 - Aug 2", "Vacation: 20 Dec – 3 Jan").
 *
 * Pure and UTC-only (lib/dates.ts). Everything is clipped to the painter's year, because a
 * person paints one year at a time.
 */
import { addDays, dateRange, isoWeekday, isWeekend, parseISODate, toISODate } from "@/lib/dates";
import type { ISODate, ISOWeekday } from "@/lib/types";
import type { Holiday, Pattern } from "./types";

export interface PatternContext {
  year: number;
  holidays: readonly Holiday[];
}

const yearStart = (year: number): ISODate => `${year}-01-01`;
const yearEnd = (year: number): ISODate => `${year}-12-31`;

function clip(dates: ISODate[], year: number): ISODate[] {
  const prefix = `${year}-`;
  return dates.filter((d) => d.startsWith(prefix));
}

/** First date on or after `date` that falls on `weekday`. */
export function nextWeekday(date: ISODate, weekday: ISOWeekday): ISODate {
  return addDays(date, (weekday - isoWeekday(date) + 7) % 7);
}

function ordered(a: ISODate, b: ISODate): [ISODate, ISODate] {
  return a <= b ? [a, b] : [b, a];
}

/** Every date a pattern covers in `ctx.year`, ascending, without duplicates. */
export function expandPattern(pattern: Pattern, ctx: PatternContext): ISODate[] {
  const { year } = ctx;
  switch (pattern.kind) {
    case "weekly": {
      const [from, to] = ordered(pattern.from, pattern.to);
      const lo = from < yearStart(year) ? yearStart(year) : from;
      const hi = to > yearEnd(year) ? yearEnd(year) : to;
      const out: ISODate[] = [];
      for (let d = nextWeekday(lo, pattern.weekday); d <= hi; d = addDays(d, 7)) out.push(d);
      return out;
    }
    case "biweekly": {
      // Walk from the real start so the fortnight rhythm survives a start in another year.
      const out: ISODate[] = [];
      const end = yearEnd(year);
      let d = nextWeekday(pattern.start, pattern.weekday);
      if (d < yearStart(year)) {
        const weeks = Math.floor(
          (parseISODate(yearStart(year)).getTime() - parseISODate(d).getTime()) / (14 * 86_400_000),
        );
        d = addDays(d, weeks * 14);
        if (d < yearStart(year)) d = addDays(d, 14);
      }
      for (; d <= end; d = addDays(d, 14)) out.push(d);
      return clip(out, year);
    }
    case "range": {
      const [from, to] = ordered(pattern.from, pattern.to);
      const lo = from < yearStart(year) ? yearStart(year) : from;
      const hi = to > yearEnd(year) ? yearEnd(year) : to;
      return lo > hi ? [] : dateRange(lo, hi);
    }
    case "holidays":
      return [
        ...new Set(
          clip(
            ctx.holidays.map((h) => h.date),
            year,
          ),
        ),
      ].sort();
    case "weekends": {
      const m = String(pattern.month).padStart(2, "0");
      const first: ISODate = `${year}-${m}-01`;
      const out: ISODate[] = [];
      for (let d = first; d.slice(5, 7) === m; d = addDays(d, 1)) if (isWeekend(d)) out.push(d);
      return out;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Typed ranges                                                               */
/* -------------------------------------------------------------------------- */

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

function monthFromWord(word: string): number | null {
  const w = word.toLowerCase().replace(/\.$/, "");
  if (w.length < 3) return null;
  if (w === "sept") return 9;
  const i = MONTHS.findIndex((m) => m.startsWith(w));
  return i === -1 ? null : i + 1;
}

interface DatePart {
  day?: number;
  month?: number;
  year?: number;
}

/** "Jul 14", "14 July", "14th Jul 2027", "7/14" (month-first) or "14/7" (day-first). */
function parsePart(text: string, dayFirst: boolean): DatePart | null {
  const s = text.trim().replace(/,/g, " ");
  if (!s) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  const numeric = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?$/.exec(s);
  if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    const y = numeric[3]
      ? Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3])
      : undefined;
    return dayFirst ? { day: a, month: b, year: y } : { day: b, month: a, year: y };
  }
  const out: DatePart = {};
  for (const token of s.split(/\s+/)) {
    const num = /^(\d{1,4})(?:st|nd|rd|th)?$/i.exec(token);
    if (num) {
      const n = Number(num[1]);
      if (num[1]!.length === 4) {
        if (out.year !== undefined) return null;
        out.year = n;
      } else {
        if (out.day !== undefined) return null;
        out.day = n;
      }
      continue;
    }
    const month = monthFromWord(token);
    if (month === null || out.month !== undefined) return null;
    out.month = month;
  }
  return out.day !== undefined || out.month !== undefined ? out : null;
}

function toDate(part: Required<DatePart>): ISODate | null {
  const d = new Date(Date.UTC(part.year, part.month - 1, part.day));
  if (d.getUTCMonth() !== part.month - 1 || d.getUTCDate() !== part.day) return null;
  return toISODate(d);
}

export interface ParsedRange {
  from: ISODate;
  to: ISODate;
  /** Words before the dates, e.g. "Vacation" in "Vacation: Jul 14 - Aug 2". */
  label?: string;
}

const SEPARATOR = /\s*(?:–|—|-|\bto\b|\buntil\b|\bthrough\b|\bthru\b)\s*/i;

/**
 * Parse a typed date or range in the context of `year`.
 * A range whose end comes before its start wraps into the next year ("Dec 28 - Jan 3").
 * Returns null when the text isn't a date we understand.
 */
export function parseRangeText(
  input: string,
  year: number,
  options: { dayFirst?: boolean } = {},
): ParsedRange | null {
  const dayFirst = options.dayFirst ?? false;
  let text = input.trim().replace(/\s+/g, " ");
  if (!text) return null;

  // Optional label: "Vacation: Jul 14 - Aug 2" or "Vacation Jul 14 - Aug 2".
  let label: string | undefined;
  const colon = /^([^:\d]+):\s*(.+)$/.exec(text);
  if (colon) {
    label = colon[1]!.trim();
    text = colon[2]!;
  } else {
    const words = text.split(" ");
    let i = 0;
    while (i < words.length && !/\d/.test(words[i]!) && monthFromWord(words[i]!) === null) i++;
    if (i > 0 && i < words.length) {
      label = words.slice(0, i).join(" ");
      text = words.slice(i).join(" ");
    }
  }

  // ISO ranges contain hyphens, so match them before splitting on separators.
  const isoRange =
    /^(\d{4}-\d{2}-\d{2})(?:\s*(?:–|—|-|to|until|through|thru)\s*(\d{4}-\d{2}-\d{2}))?$/i.exec(
      text,
    );
  let left: DatePart | null;
  let right: DatePart | null;
  if (isoRange) {
    left = parsePart(isoRange[1]!, dayFirst);
    right = isoRange[2] ? parsePart(isoRange[2], dayFirst) : null;
  } else {
    const sides = text.split(SEPARATOR).filter(Boolean);
    if (sides.length > 2 || sides.length === 0) return null;
    left = parsePart(sides[0]!, dayFirst);
    right = sides[1] !== undefined ? parsePart(sides[1], dayFirst) : null;
    if (sides[1] !== undefined && !right) return null;
  }
  if (!left) return null;

  // "14-18 Jul" borrows the month from the right; "Jul 14-18" from the left.
  if (right) {
    left.month ??= right.month;
    right.month ??= left.month;
    if (left.year === undefined && right.year !== undefined && left.month! > right.month!) {
      left.year = right.year - 1;
    }
    left.year ??= right.year;
  }
  if (left.day === undefined || left.month === undefined) return null;
  const from = toDate({ day: left.day, month: left.month, year: left.year ?? year });
  if (!from) return null;
  if (!right) return { from, to: from, ...(label ? { label } : {}) };

  if (right.day === undefined || right.month === undefined) return null;
  const startYear = Number(from.slice(0, 4));
  let to = toDate({ day: right.day, month: right.month, year: right.year ?? startYear });
  if (!to) return null;
  if (to < from && right.year === undefined) {
    to = toDate({ day: right.day, month: right.month, year: startYear + 1 });
    if (!to) return null;
  }
  if (to < from) return null;
  return { from, to, ...(label ? { label } : {}) };
}

/** Convenience for the UI: number of days a pattern would touch. */
export function countPattern(pattern: Pattern, ctx: PatternContext): number {
  return expandPattern(pattern, ctx).length;
}
