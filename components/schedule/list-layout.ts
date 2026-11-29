/**
 * Windowing maths for the virtualised day list: fixed-height rows and month headers laid
 * out on one tall spacer, and a binary search for what is on screen. Pure and tested.
 */
import type { ISODate } from "@/lib/types";

export type ListItem =
  | { kind: "month"; key: string; month: number; top: number; height: number }
  | { kind: "day"; key: string; date: ISODate; top: number; height: number };

export const MONTH_HEIGHT = 40;
export const ROW_HEIGHT = 64;

/** Month header, then that month's days; months with no days are skipped. */
export function buildItems(
  dates: readonly ISODate[],
  heights = { month: MONTH_HEIGHT, row: ROW_HEIGHT },
): { items: ListItem[]; total: number } {
  const items: ListItem[] = [];
  let top = 0;
  let month = 0;
  for (const date of dates) {
    const m = Number(date.slice(5, 7));
    if (m !== month) {
      month = m;
      items.push({
        kind: "month",
        key: `m-${date.slice(0, 7)}`,
        month: m,
        top,
        height: heights.month,
      });
      top += heights.month;
    }
    items.push({ kind: "day", key: date, date, top, height: heights.row });
    top += heights.row;
  }
  return { items, total: top };
}

/** Index of the last item whose top is at or above `y` (0 when above everything). */
export function indexAt(items: readonly ListItem[], y: number): number {
  let lo = 0;
  let hi = items.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (items[mid]!.top <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** `[start, end)` of the items to render for a viewport, with `overscan` extra on each side. */
export function visibleRange(
  items: readonly ListItem[],
  scrollTop: number,
  viewHeight: number,
  overscan = 6,
): [number, number] {
  if (items.length === 0) return [0, 0];
  const start = Math.max(0, indexAt(items, scrollTop) - overscan);
  const end = Math.min(items.length, indexAt(items, scrollTop + viewHeight) + 1 + overscan);
  return [start, end];
}

/** The month whose header should be pinned at the top for this scroll position. */
export function monthAt(items: readonly ListItem[], scrollTop: number): number | null {
  for (let i = indexAt(items, scrollTop); i >= 0; i--) {
    const item = items[i]!;
    if (item.kind === "month") return item.month;
  }
  return null;
}
