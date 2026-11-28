import type { Formats } from "next-intl";

export const locales = ["en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

/**
 * Calendar dates are UTC midnights (see lib/dates.ts), so every formatter runs in UTC.
 * Never format an ISODate in the viewer's local zone: 1 Jan would become 31 Dec in the US.
 */
export const timeZone = "UTC";

/** Named formats for next-intl's `useFormatter().dateTime(date, "short")`. */
export const formats = {
  dateTime: {
    /** 24 Dec (en-GB) / Dec 24 (en-US) */
    short: { day: "numeric", month: "short" },
    /** Fri, 24 Dec */
    shortWeekday: { weekday: "short", day: "numeric", month: "short" },
    /** Friday, 24 December 2027 */
    long: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
    /** 24 December 2027 */
    full: { day: "numeric", month: "long", year: "numeric" },
    /** December 2027 */
    monthYear: { month: "long", year: "numeric" },
    /** Dec */
    monthShort: { month: "short" },
    /** Fri */
    weekdayShort: { weekday: "short" },
    /** F */
    weekdayNarrow: { weekday: "narrow" },
  },
  number: {
    percent: { style: "percent", maximumFractionDigits: 0 },
    oneDecimal: { maximumFractionDigits: 1 },
  },
} satisfies Formats;
