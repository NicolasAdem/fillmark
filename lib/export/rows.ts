import { datesOfYear, isoWeekday } from "@/lib/dates";
import { formattingLocale } from "@/lib/i18n/format";
import { timeZone } from "@/lib/i18n/config";
import type { ISODate } from "@/lib/types";
import type { ExportInput, ExportMember } from "./types";

export interface ListRow {
  date: ISODate;
  weekday: string;
  holiday: string;
  people: ExportMember[];
}

/** One row per day of the year, in date order, including days nobody is on. */
export function listRows(input: ExportInput): ListRow[] {
  const fmt = new Intl.DateTimeFormat(formattingLocale(input.country), {
    weekday: "long",
    timeZone,
  });
  const byId = new Map(input.members.map((m) => [m.id, m]));
  return datesOfYear(input.year).map((date) => {
    const [y, m, d] = date.split("-").map(Number) as [number, number, number];
    return {
      date,
      weekday: fmt.format(new Date(Date.UTC(y, m - 1, d))),
      holiday: input.holidays[date] ?? "",
      people: (input.assignments[date] ?? [])
        .map((id) => byId.get(id))
        .filter((p): p is ExportMember => !!p),
    };
  });
}

export function isWeekendDate(date: ISODate): boolean {
  return isoWeekday(date) >= 6;
}
