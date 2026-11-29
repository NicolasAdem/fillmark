/**
 * Painter state: the person's marks, applied patterns, and a full-session undo history.
 *
 * Every user action is one history entry (a whole drag stroke, a pattern, a chip removal),
 * so Cmd/Ctrl+Z always undoes what the person thinks of as "one thing". History stores
 * snapshots: a year is at most 366 small entries, so copying is cheaper than diffing.
 */
import { dateRange, monthOf } from "@/lib/dates";
import type { AvailabilityState, ISODate, PaintState } from "@/lib/types";
import { expandPattern, type PatternContext } from "./patterns";
import type { AppliedPattern, Brush, Marks, Pattern, Snapshot } from "./types";

export interface PainterConfig extends PatternContext {
  /** A3 maxPerMonth: how many "prefer not" days a person may paint per month. */
  preferNotCap: number;
}

/** What the last committed action did, for toasts and inline messages. */
export interface Notice {
  /** Increments on every notice so effects can react to repeats. */
  seq: number;
  kind: "paint" | "pattern" | "unpattern";
  /** Days whose state changed. */
  count: number;
  target: PaintState;
  /** Months (1-12) where the prefer-not cap stopped some days from being painted. */
  capped: number[];
  /** Pattern label source, for pattern notices. */
  pattern?: Pattern;
}

interface Stroke {
  base: Snapshot;
  anchor: ISODate;
  current: ISODate;
  target: PaintState;
  capped: number[];
}

export interface PainterState {
  config: PainterConfig;
  present: Snapshot;
  past: Snapshot[];
  future: Snapshot[];
  stroke: Stroke | null;
  notice: Notice | null;
}

export type PainterAction =
  /** Paint dates in one go (click, shift-click range, keyboard space). */
  | { type: "paint"; dates: ISODate[]; target: PaintState }
  /** `toggle: false` always paints with the brush (keyboard extend); default true. */
  | { type: "strokeStart"; date: ISODate; brush: Brush; toggle?: boolean }
  | { type: "strokeMove"; date: ISODate }
  | { type: "strokeEnd" }
  | { type: "applyPattern"; id: string; pattern: Pattern; brush: Brush }
  | { type: "removePattern"; id: string }
  | { type: "undo" }
  | { type: "redo" }
  /** Replace everything without history (initial load). */
  | { type: "reset"; marks: Marks; patterns?: readonly AppliedPattern[] };

export function initPainterState(
  config: PainterConfig,
  marks: Marks,
  patterns: readonly AppliedPattern[] = [],
): PainterState {
  return {
    config,
    present: { marks, patterns },
    past: [],
    future: [],
    stroke: null,
    notice: null,
  };
}

export function stateOf(marks: Marks, date: ISODate): PaintState {
  return marks[date] ?? "A";
}

/**
 * Clicking a day that already has the brush clears it; otherwise it takes the brush.
 * Drags use the anchor day to decide, so dragging from a red day erases red.
 */
export function resolveTarget(marks: Marks, date: ISODate, brush: Brush): PaintState {
  return brush !== "A" && stateOf(marks, date) === brush ? "A" : brush;
}

export function countPreferNot(marks: Marks, month: number): number {
  let n = 0;
  for (const [d, s] of Object.entries(marks)) if (s === "PN" && monthOf(d) === month) n++;
  return n;
}

interface ApplyResult {
  marks: Marks;
  changed: ISODate[];
  prev: Record<ISODate, PaintState>;
  capped: number[];
}

/** Paint `dates` with `target`, respecting the year and the prefer-not cap. */
export function applyDates(
  marks: Marks,
  dates: readonly ISODate[],
  target: PaintState,
  config: PainterConfig,
): ApplyResult {
  const prefix = `${config.year}-`;
  const next: Record<ISODate, AvailabilityState> = { ...marks };
  const changed: ISODate[] = [];
  const prev: Record<ISODate, PaintState> = {};
  const capped = new Set<number>();
  const pnCount = new Map<number, number>();
  const pn = (m: number) => {
    if (!pnCount.has(m)) pnCount.set(m, countPreferNot(marks, m));
    return pnCount.get(m)!;
  };

  for (const d of dates) {
    if (!d.startsWith(prefix)) continue;
    const before = next[d] ?? "A";
    if (before === target) continue;
    if (target === "PN") {
      const m = monthOf(d);
      if (pn(m) >= config.preferNotCap) {
        capped.add(m);
        continue;
      }
      pnCount.set(m, pn(m) + 1);
    }
    if (before === "PN") {
      const m = monthOf(d);
      pnCount.set(m, pn(m) - 1);
    }
    if (target === "A") delete next[d];
    else next[d] = target;
    changed.push(d);
    prev[d] = before;
  }
  return { marks: changed.length ? next : marks, changed, prev, capped: [...capped].sort() };
}

function rangeBetween(a: ISODate, b: ISODate): ISODate[] {
  return a <= b ? dateRange(a, b) : dateRange(b, a);
}

function commit(
  state: PainterState,
  next: Snapshot,
  notice: Omit<Notice, "seq"> | null,
): PainterState {
  return {
    ...state,
    past: [...state.past, state.present],
    future: [],
    present: next,
    stroke: null,
    notice: notice ? { ...notice, seq: (state.notice?.seq ?? 0) + 1 } : state.notice,
  };
}

function noticeOnly(state: PainterState, notice: Omit<Notice, "seq">): PainterState {
  return { ...state, stroke: null, notice: { ...notice, seq: (state.notice?.seq ?? 0) + 1 } };
}

export function painterReducer(state: PainterState, action: PainterAction): PainterState {
  const { config } = state;
  switch (action.type) {
    case "paint": {
      const r = applyDates(state.present.marks, action.dates, action.target, config);
      const notice = {
        kind: "paint" as const,
        count: r.changed.length,
        target: action.target,
        capped: r.capped,
      };
      if (!r.changed.length) return r.capped.length ? noticeOnly(state, notice) : state;
      return commit(state, { ...state.present, marks: r.marks }, notice);
    }
    case "strokeStart": {
      const base = state.present;
      const target =
        action.toggle === false
          ? action.brush
          : resolveTarget(base.marks, action.date, action.brush);
      const r = applyDates(base.marks, [action.date], target, config);
      return {
        ...state,
        stroke: { base, anchor: action.date, current: action.date, target, capped: r.capped },
        present: { ...base, marks: r.marks },
      };
    }
    case "strokeMove": {
      const s = state.stroke;
      if (!s || s.current === action.date) return state;
      const r = applyDates(s.base.marks, rangeBetween(s.anchor, action.date), s.target, config);
      return {
        ...state,
        stroke: { ...s, current: action.date, capped: r.capped },
        present: { ...s.base, marks: r.marks },
      };
    }
    case "strokeEnd": {
      const s = state.stroke;
      if (!s) return state;
      const r = applyDates(s.base.marks, rangeBetween(s.anchor, s.current), s.target, config);
      const notice = {
        kind: "paint" as const,
        count: r.changed.length,
        target: s.target,
        capped: s.capped,
      };
      const restored = { ...state, present: s.base, stroke: null };
      if (!r.changed.length) return s.capped.length ? noticeOnly(restored, notice) : restored;
      return commit(restored, { ...s.base, marks: r.marks }, notice);
    }
    case "applyPattern": {
      const dates = expandPattern(action.pattern, config);
      const r = applyDates(state.present.marks, dates, action.brush, config);
      const applied: AppliedPattern = {
        id: action.id,
        pattern: action.pattern,
        brush: action.brush,
        dates,
        prev: r.prev,
      };
      return commit(
        state,
        { marks: r.marks, patterns: [...state.present.patterns, applied] },
        {
          kind: "pattern",
          count: r.changed.length,
          target: action.brush,
          capped: r.capped,
          pattern: action.pattern,
        },
      );
    }
    case "removePattern": {
      const p = state.present.patterns.find((x) => x.id === action.id);
      if (!p) return state;
      const rest = state.present.patterns.filter((x) => x.id !== action.id);
      const next: Record<ISODate, AvailabilityState> = { ...state.present.marks };
      let count = 0;
      for (const [d, before] of Object.entries(p.prev)) {
        // Only undo days that still look the way this pattern left them, and that no
        // other remaining pattern paints the same way.
        if ((next[d] ?? "A") !== p.brush) continue;
        if (rest.some((q) => q.brush === p.brush && q.dates.includes(d))) continue;
        if (before === "A") delete next[d];
        else next[d] = before;
        count++;
      }
      return commit(
        state,
        { marks: next, patterns: rest },
        { kind: "unpattern", count, target: p.brush, capped: [], pattern: p.pattern },
      );
    }
    case "undo": {
      if (state.stroke || !state.past.length) return state;
      const previous = state.past[state.past.length - 1]!;
      return {
        ...state,
        past: state.past.slice(0, -1),
        future: [state.present, ...state.future],
        present: previous,
      };
    }
    case "redo": {
      if (state.stroke || !state.future.length) return state;
      const [next, ...future] = state.future;
      return { ...state, past: [...state.past, state.present], future, present: next! };
    }
    case "reset":
      return initPainterState(config, action.marks, action.patterns ?? []);
  }
}

export interface Summary {
  U: number;
  PW: number;
  PN: number;
  total: number;
}

export function summarize(marks: Marks): Summary {
  const s: Summary = { U: 0, PW: 0, PN: 0, total: 0 };
  for (const v of Object.values(marks)) {
    s[v]++;
    s.total++;
  }
  return s;
}
