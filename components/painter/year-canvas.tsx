"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { addDays, isoWeekday } from "@/lib/dates";
import type { ISODate, ISOWeekday, PaintState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addMonthsClamped, clampToYear, type DaySlot, type YearModel } from "./calendar";
import { usePaintGestures } from "./gestures";
import { useLatest } from "./hooks";
import { MonthGrid } from "./month-grid";
import type { Marks } from "./types";

export interface YearCanvasProps {
  model: YearModel;
  weekStart: ISOWeekday;
  marks: Marks;
  today: ISODate | null;
  focusDate: ISODate;
  readOnly: boolean;
  preferNotCap: number;
  initialMonth: number;
  describe: (slot: DaySlot, state: PaintState, today: boolean) => string;
  onFocusDate: (date: ISODate) => void;
  /** `toggle: false` paints with the brush even if the day already has it. */
  onStrokeStart: (date: ISODate, toggle?: boolean) => void;
  onStrokeMove: (date: ISODate) => void;
  onStrokeEnd: () => void;
  onRange: (date: ISODate) => void;
  /** A day was painted from the keyboard (for the screen-reader announcement). */
  onKeyboardPaint: (date: ISODate) => void;
}

interface MonthSlice {
  marks: Marks;
  pn: number;
}

/**
 * Split the year's marks per month, reusing the previous object for months that didn't
 * change, so a stroke in July re-renders July only.
 */
/** Beyond this many changed days in one render, cells appear without the ink-in. */
export const BULK_ANIMATION_LIMIT = 24;

interface Slices {
  months: MonthSlice[];
  /** Days whose state changed since the previous render. */
  changed: number;
}

/**
 * Split the year's marks per month, reusing the previous object for months that didn't
 * change, so a stroke in July re-renders July only.
 */
function createMonthSlicer() {
  let prev: MonthSlice[] | null = null;
  let prevMarks: Marks | null = null;
  return (marks: Marks): Slices => {
    let changed = 0;
    if (prevMarks) {
      for (const [d, s] of Object.entries(marks)) if (prevMarks[d] !== s) changed++;
      for (const d of Object.keys(prevMarks)) if (!(d in marks)) changed++;
    }
    const buckets: Array<Record<ISODate, Marks[string]>> = Array.from({ length: 12 }, () => ({}));
    for (const [d, s] of Object.entries(marks)) buckets[Number(d.slice(5, 7)) - 1]![d] = s;
    const next = buckets.map((b, i): MonthSlice => {
      const old = prev?.[i];
      const keys = Object.keys(b);
      if (
        old &&
        keys.length === Object.keys(old.marks).length &&
        keys.every((k) => old.marks[k] === b[k])
      ) {
        return old;
      }
      let pn = 0;
      for (const k of keys) if (b[k] === "PN") pn++;
      return { marks: b, pn };
    });
    prev = next;
    prevMarks = marks;
    return { months: next, changed };
  };
}

function useMonthSlices(marks: Marks): Slices {
  const [slicer] = React.useState(createMonthSlicer);
  return React.useMemo(() => slicer(marks), [slicer, marks]);
}

function focusCell(root: HTMLElement | null, date: ISODate, preventScroll: boolean) {
  const el = root?.querySelector<HTMLElement>(`[data-date="${date}"]`);
  el?.focus({ preventScroll });
}

export function YearCanvas(props: YearCanvasProps) {
  const {
    model,
    weekStart,
    marks,
    today,
    focusDate,
    readOnly,
    preferNotCap,
    initialMonth,
    describe,
  } = props;
  const t = useTranslations("painter");
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const latest = useLatest(props);
  const [visibleMonth, setVisibleMonth] = React.useState(initialMonth);
  const kbStroke = React.useRef(false);

  usePaintGestures(
    scrollerRef,
    {
      onStrokeStart: (d) => latest.current.onStrokeStart(d),
      onStrokeMove: (d) => latest.current.onStrokeMove(d),
      onStrokeEnd: () => latest.current.onStrokeEnd(),
      onRange: (d) => latest.current.onRange(d),
      onFocusDate: (d) => {
        latest.current.onFocusDate(d);
        focusCell(scrollerRef.current, d, true);
      },
    },
    !readOnly,
  );

  // Phones: start on the right month without animating there.
  React.useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (el && initialMonth > 1 && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = (initialMonth - 1) * el.clientWidth;
    }
  }, [initialMonth]);

  const onScroll = React.useCallback(() => {
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    setVisibleMonth(Math.min(12, Math.max(1, idx + 1)));
  }, []);

  const goToMonth = (month: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const m = Math.min(12, Math.max(1, month));
    el.scrollTo({ left: (m - 1) * el.clientWidth, behavior: "smooth" });
    setVisibleMonth(m);
  };

  const endKeyboardStroke = () => {
    if (kbStroke.current) {
      kbStroke.current = false;
      latest.current.onStrokeEnd();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const cell = (e.target as Element).closest?.("[data-date]") as HTMLElement | null;
    const date = cell?.dataset.date;
    if (!date) return;
    let next: ISODate | null = null;
    switch (e.key) {
      case "ArrowLeft":
        next = addDays(date, -1);
        break;
      case "ArrowRight":
        next = addDays(date, 1);
        break;
      case "ArrowUp":
        next = addDays(date, -7);
        break;
      case "ArrowDown":
        next = addDays(date, 7);
        break;
      case "Home":
        next = addDays(date, -((isoWeekday(date) - weekStart + 7) % 7));
        break;
      case "End":
        next = addDays(date, 6 - ((isoWeekday(date) - weekStart + 7) % 7));
        break;
      case "PageUp":
        next = addMonthsClamped(date, -1);
        break;
      case "PageDown":
        next = addMonthsClamped(date, 1);
        break;
      case " ":
      case "Enter":
        e.preventDefault();
        if (readOnly || e.repeat) return;
        endKeyboardStroke();
        latest.current.onStrokeStart(date);
        latest.current.onStrokeEnd();
        latest.current.onKeyboardPaint(date);
        return;
      default:
        return;
    }
    e.preventDefault();
    next = clampToYear(next, model.year);
    if (e.shiftKey && !readOnly && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (!kbStroke.current) {
        kbStroke.current = true;
        latest.current.onStrokeStart(date, false);
      }
      latest.current.onStrokeMove(next);
    } else {
      endKeyboardStroke();
    }
    latest.current.onFocusDate(next);
    focusCell(scrollerRef.current, next, false);
  };

  const onKeyUp = (e: React.KeyboardEvent) => {
    if (e.key === "Shift") endKeyboardStroke();
  };

  const { months: slices, changed } = useMonthSlices(marks);
  const visible = model.months[visibleMonth - 1]!;
  const visiblePn = slices[visibleMonth - 1]!.pn;

  return (
    <div data-coach="canvas">
      {/* Phones: one month per screen, swipe or tap the arrows. */}
      <div className="mb-3 flex items-center gap-2 md:hidden">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("pager.previous")}
          disabled={visibleMonth === 1}
          onClick={() => goToMonth(visibleMonth - 1)}
        >
          <ChevronLeft />
        </Button>
        <div className="flex min-w-0 flex-1 flex-col items-center" aria-live="polite">
          <span className="text-lg font-semibold tracking-tight">
            {t("monthLabel", { month: visible.name, year: model.year })}
          </span>
          <span className="tabular text-xs text-muted-foreground">
            {visiblePn
              ? t("summary.pnCounter", { count: visiblePn, max: preferNotCap })
              : t("pager.position", { index: visibleMonth })}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("pager.next")}
          disabled={visibleMonth === 12}
          onClick={() => goToMonth(visibleMonth + 1)}
        >
          <ChevronRight />
        </Button>
      </div>

      <div
        ref={scrollerRef}
        role="group"
        aria-label={t("canvasLabel", { year: model.year })}
        aria-describedby="painter-canvas-help"
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) endKeyboardStroke();
        }}
        onScroll={onScroll}
        // Hundreds of simultaneous ink-ins cost a compositor layer each; big changes just appear.
        data-bulk={changed > BULK_ANIMATION_LIMIT ? "true" : undefined}
        className={cn(
          "flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overscroll-x-contain [&::-webkit-scrollbar]:hidden",
          "md:grid md:snap-none md:grid-cols-3 md:gap-x-6 md:gap-y-8 md:overflow-visible lg:grid-cols-4 lg:gap-x-7",
          readOnly && "opacity-90",
        )}
      >
        {model.months.map((m) => {
          const slice = slices[m.month - 1]!;
          const pn = slice.pn;
          return (
            <MonthGrid
              key={m.month}
              model={m}
              year={model.year}
              weekdays={model.weekdays}
              marks={slice.marks}
              today={today}
              focusDate={Number(focusDate.slice(5, 7)) === m.month ? focusDate : null}
              readOnly={readOnly}
              describe={describe}
              monthLabel={t("monthLabel", { month: m.name, year: model.year })}
              pnCounter={pn ? t("summary.pnCounter", { count: pn, max: preferNotCap }) : null}
              holidaysLabel={t("pager.holidays")}
            />
          );
        })}
      </div>
      <p id="painter-canvas-help" className="sr-only">
        {t("canvasHelp")}
      </p>
    </div>
  );
}
