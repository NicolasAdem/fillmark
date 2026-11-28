/**
 * Public holidays via date-holidays. Server-side only in practice: the dataset is large,
 * so don't import this from client components (fetch holidays from the DB instead).
 */
import Holidays from "date-holidays";
import type { ISODate } from "@/lib/types";

export interface PublicHoliday {
  date: ISODate;
  name: string;
}

/**
 * Public holidays for a country (ISO 3166-1 alpha-2) and optional region (e.g. "CA").
 * Only type "public"; observances, bank and school holidays are excluded.
 * Multiple holidays on one date are merged ("A / B").
 */
export function getPublicHolidays(
  year: number,
  country: string,
  region?: string | null,
): PublicHoliday[] {
  const hd = region ? new Holidays(country, region) : new Holidays(country);
  const byDate = new Map<ISODate, string[]>();
  for (const h of hd.getHolidays(year, "en") ?? []) {
    if (h.type !== "public") continue;
    const date = h.date.slice(0, 10);
    if (!date.startsWith(`${year}-`)) continue;
    const names = byDate.get(date) ?? [];
    if (!names.includes(h.name)) names.push(h.name);
    byDate.set(date, names);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, names]) => ({ date, name: names.join(" / ") }));
}

export function listCountries(): Array<{ code: string; name: string }> {
  const all = new Holidays().getCountries("en") as Record<string, string>;
  return Object.entries(all)
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function listRegions(country: string): Array<{ code: string; name: string }> {
  const all = (new Holidays().getStates(country, "en") ?? {}) as Record<string, string>;
  return Object.entries(all)
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
