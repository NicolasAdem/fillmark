/**
 * Locale-aware date helpers that work anywhere (server, client, solver, emails, exports).
 * UI components can also use next-intl's `useFormatter()` with the named formats in
 * ./config.ts; both run in UTC.
 *
 * Fillmark is English-only, but formats follow the team's country: a UK team reads
 * "24 Dec" and weeks start on Monday, a US team reads "Dec 24" and weeks start on Sunday.
 */
import { parseISODate } from "@/lib/dates";
import type { ISODate, ISOWeekday } from "@/lib/types";
import { formats, timeZone } from "./config";

/** Regions whose week starts on Sunday (CLDR weekData). Everything else: Monday, except SAT_START. */
const SUN_START = new Set(
  "AG AS BD BR BS BT BW BZ CA CN CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW".split(
    " ",
  ),
);
const SAT_START = new Set("AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY".split(" "));

/** BCP 47 tag used for formatting: English with the team's region, e.g. "en-GB". */
export function formattingLocale(country?: string | null): string {
  if (!country) return "en-US";
  const tag = `en-${country.toUpperCase()}`;
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([tag])[0] ?? "en-US";
  } catch {
    return "en-US";
  }
}

/** Default first day of week for a country (used for teams.week_start at creation). */
export function weekStartForCountry(country?: string | null): ISOWeekday {
  const region = (country ?? "US").toUpperCase();
  // Prefer the runtime's CLDR data when available (Intl.Locale#getWeekInfo / weekInfo).
  try {
    const loc = new Intl.Locale(`en-${region}`) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const firstDay = loc.getWeekInfo?.().firstDay ?? loc.weekInfo?.firstDay;
    if (firstDay && firstDay >= 1 && firstDay <= 7) return firstDay as ISOWeekday;
  } catch {
    // fall through to the table
  }
  if (SUN_START.has(region)) return 7;
  if (SAT_START.has(region)) return 6;
  return 1;
}

export type DateStyle = keyof typeof formats.dateTime;

export function formatDate(date: ISODate, style: DateStyle = "short", country?: string | null) {
  return new Intl.DateTimeFormat(formattingLocale(country), {
    ...formats.dateTime[style],
    timeZone,
  }).format(parseISODate(date));
}

/** "24 Dec – 2 Jan", collapsing shared month/year like Intl does. */
export function formatDateRange(start: ISODate, end: ISODate, country?: string | null) {
  const fmt = new Intl.DateTimeFormat(formattingLocale(country), {
    ...formats.dateTime.short,
    timeZone,
  });
  return fmt.formatRange(parseISODate(start), parseISODate(end));
}

/** "Anna, Ben and Chloe" */
export function formatList(items: readonly string[], country?: string | null) {
  return new Intl.ListFormat(formattingLocale(country), {
    style: "long",
    type: "conjunction",
  }).format(items);
}

/** Weekday labels in display order for a week starting on `weekStart`. */
export function weekdayLabels(
  weekStart: ISOWeekday,
  width: "narrow" | "short" | "long" = "short",
  country?: string | null,
): Array<{ weekday: ISOWeekday; label: string }> {
  const fmt = new Intl.DateTimeFormat(formattingLocale(country), { weekday: width, timeZone });
  // 2024-01-01 is a Monday.
  return Array.from({ length: 7 }, (_, i) => {
    const weekday = (((weekStart - 1 + i) % 7) + 1) as ISOWeekday;
    const label = fmt.format(new Date(Date.UTC(2024, 0, weekday)));
    return { weekday, label };
  });
}
