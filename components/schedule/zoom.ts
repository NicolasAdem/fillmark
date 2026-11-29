/** Zoom levels for the team ribbon, and the pixel width of one day at each. Pure and tested. */
export const ZOOMS = ["year", "quarter", "month"] as const;
export type Zoom = (typeof ZOOMS)[number];

/** Month zoom is wide enough to print a first name inside a one-day block. */
export const MONTH_DAY_PX = 48;
const MIN_YEAR_DAY_PX = 2;
const MIN_QUARTER_DAY_PX = 18;

/**
 * Pixels per day. `available` is the width the day columns may use. Year fits the whole year
 * on screen when it can (never thinner than 2 px, then it scrolls), quarter shows about a
 * quarter, month about three weeks with names.
 */
export function dayWidth(zoom: Zoom, available: number, days: number): number {
  const fit = available / days;
  switch (zoom) {
    case "year":
      return Math.max(MIN_YEAR_DAY_PX, fit);
    case "quarter":
      return Math.max(MIN_QUARTER_DAY_PX, fit * 4);
    case "month":
      return MONTH_DAY_PX;
  }
}

/** Next zoom level in or out, clamped. */
export function stepZoom(zoom: Zoom, direction: "in" | "out"): Zoom {
  const i = ZOOMS.indexOf(zoom) + (direction === "in" ? 1 : -1);
  return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i))]!;
}

/** What a block of this width can say: nothing, initials, or the whole first name. */
export function labelDetail(px: number): "none" | "initials" | "name" {
  if (px >= 42) return "name";
  if (px >= 16) return "initials";
  return "none";
}
