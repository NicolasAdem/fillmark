"use client";

import * as React from "react";
import type { ISODate, PaintState } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { DaySlot, MonthModel, YearModel } from "./calendar";
import { DayCell } from "./day-cell";
import type { Marks } from "./types";

export interface MonthGridProps {
  model: MonthModel;
  year: number;
  weekdays: YearModel["weekdays"];
  marks: Marks;
  today: ISODate | null;
  /** The roving-tabindex day, if it is in this month. */
  focusDate: ISODate | null;
  readOnly: boolean;
  describe: (slot: DaySlot, state: PaintState, today: boolean) => string;
  monthLabel: string;
  pnCounter: string | null;
  holidaysLabel: string;
}

export const MonthGrid = React.memo(function MonthGrid({
  model,
  weekdays,
  marks,
  today,
  focusDate,
  readOnly,
  describe,
  monthLabel,
  pnCounter,
  holidaysLabel,
}: MonthGridProps) {
  const titleId = React.useId();
  const rows = [0, 1, 2, 3, 4, 5];
  return (
    <section
      data-month={model.month}
      aria-labelledby={titleId}
      className="w-full shrink-0 snap-center snap-always px-1 [contain-intrinsic-size:auto_420px] [content-visibility:auto] md:px-0 md:[content-visibility:visible]"
    >
      <div className="mb-2 hidden items-baseline justify-between gap-2 md:flex">
        <h2 id={titleId} className="text-sm font-semibold tracking-tight">
          <span className="sr-only">{monthLabel}</span>
          <span aria-hidden>{model.name}</span>
        </h2>
        {pnCounter ? (
          <span className="tabular text-[11px] text-muted-foreground">{pnCounter}</span>
        ) : null}
      </div>
      <div role="grid" aria-labelledby={titleId} aria-readonly={readOnly || undefined}>
        <div role="row" className="mb-1 grid grid-cols-7 gap-1.5 md:gap-[3px]">
          {weekdays.map((w) => (
            <div
              key={w.weekday}
              role="columnheader"
              aria-label={w.long}
              className={cn(
                "text-center text-[11px] font-medium text-subtle-foreground md:text-[10px]",
                (w.weekday === 6 || w.weekday === 7) && "text-muted-foreground",
              )}
            >
              <abbr title={w.long} className="no-underline" aria-hidden>
                {w.narrow}
              </abbr>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-1.5 md:gap-[3px]">
          {rows.map((r) => (
            <div key={r} role="row" className="grid grid-cols-7 gap-1.5 md:gap-[3px]">
              {model.slots.slice(r * 7, r * 7 + 7).map((slot, i) => {
                if (!slot) {
                  return (
                    <div
                      key={`pad-${r}-${i}`}
                      role="gridcell"
                      aria-hidden
                      className="aspect-square min-h-10 md:min-h-7"
                    />
                  );
                }
                const state = marks[slot.date] ?? "A";
                const isToday = today === slot.date;
                return (
                  <DayCell
                    key={slot.date}
                    slot={slot}
                    state={state}
                    today={isToday}
                    focused={focusDate === slot.date}
                    readOnly={readOnly}
                    ariaLabel={describe(slot, state, isToday)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {model.holidays.length ? (
        <div className="mt-4 md:hidden">
          <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{holidaysLabel}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {model.holidays.map((h) => (
              <li key={h.date} className="flex items-center gap-2">
                <span className="tabular inline-flex size-6 items-center justify-center rounded-[5px] border-[1.5px] border-primary/80 text-[11px] font-medium">
                  {h.day}
                </span>
                <span className="truncate">{h.name}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
});
