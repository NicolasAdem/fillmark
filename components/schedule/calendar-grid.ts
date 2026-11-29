/** Calendar layout helpers for the year heatmap and the month grid. Pure and tested. */
import { addDays, diffDays, monthOf, startOfWeek } from "@/lib/dates";
import type { ISODate, ISOWeekday } from "@/lib/types";

export interface YearGrid {
  /** `weeks[col][row]`: a date inside the year, or null for padding. Row 0 = week start. */
  weeks: Array<Array<ISODate | null>>;
  /** First column that contains the 1st of each month (1-12). */
  monthCols: Array<{ month: number; col: number }>;
}

/** GitHub-contribution layout: one column per week (53 or 54 of them), 7 rows. */
export function yearGrid(year: number, weekStart: ISOWeekday): YearGrid {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const start = startOfWeek(first, weekStart);
  const cols = Math.floor(diffDays(start, startOfWeek(last, weekStart)) / 7) + 1;
  const weeks: YearGrid["weeks"] = [];
  const monthCols: YearGrid["monthCols"] = [];
  for (let c = 0; c < cols; c++) {
    const col: Array<ISODate | null> = [];
    for (let r = 0; r < 7; r++) {
      const d = addDays(start, c * 7 + r);
      const inYear = d >= first && d <= last;
      col.push(inYear ? d : null);
      if (inYear && d.endsWith("-01")) monthCols.push({ month: monthOf(d), col: c });
    }
    weeks.push(col);
  }
  return { weeks, monthCols };
}

/** Rows of 7 for one month, padded with null before the 1st and after the last day. */
export function monthGrid(
  year: number,
  month: number,
  weekStart: ISOWeekday,
): Array<Array<ISODate | null>> {
  const mm = String(month).padStart(2, "0");
  const first = `${year}-${mm}-01`;
  const next =
    month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const days = diffDays(first, next);
  const lead = diffDays(startOfWeek(first, weekStart), first);
  const cells: Array<ISODate | null> = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: Array<Array<ISODate | null>> = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}
