/**
 * Painter-local types. The shared contract (lib/types.ts) has `AvailabilityState` and
 * `PaintState`; everything here is internal to the year painter.
 */
import type { AvailabilityState, ISODate, ISOWeekday, PaintState } from "@/lib/types";

/** One person's year: only non-Available days are present (mirrors the availability table). */
export type Marks = Readonly<Record<ISODate, AvailabilityState>>;

/** The four brushes, in toolbar order (keys 1-4). Available is the eraser. */
export const BRUSHES = ["A", "PW", "PN", "U"] as const satisfies readonly PaintState[];
export type Brush = (typeof BRUSHES)[number];

export interface Holiday {
  date: ISODate;
  name: string;
}

/** Repeating or bulk selections, applied with a brush and shown as removable chips. */
export type Pattern =
  /** Every [weekday] from [date] to [date]. */
  | { kind: "weekly"; weekday: ISOWeekday; from: ISODate; to: ISODate }
  /** Every other [weekday] starting [date], to the end of the year. */
  | { kind: "biweekly"; weekday: ISOWeekday; start: ISODate }
  /** A date range, optionally labelled ("Vacation"). */
  | { kind: "range"; from: ISODate; to: ISODate; label?: string }
  /** All public holidays of the team's calendar. */
  | { kind: "holidays" }
  /** All Saturdays and Sundays in a month (1-12). */
  | { kind: "weekends"; month: number };

export type PatternKind = Pattern["kind"];

/** A pattern as applied: enough to undo it as one unit later. */
export interface AppliedPattern {
  id: string;
  pattern: Pattern;
  brush: Brush;
  /** Every date the pattern covers (after clipping to the year). */
  dates: ISODate[];
  /** The state each date had before the pattern changed it (only dates it changed). */
  prev: Readonly<Record<ISODate, PaintState>>;
}

export interface Snapshot {
  marks: Marks;
  patterns: readonly AppliedPattern[];
}

export type SaveStatus = "idle" | "saving" | "saved" | "offline" | "error";
