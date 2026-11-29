"use client";

import * as React from "react";
import { STATE_CLASSES, StateIcon } from "@/components/ui/availability-state";
import type { PaintState } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { DaySlot } from "./calendar";

export interface DayCellProps {
  slot: DaySlot;
  state: PaintState;
  today: boolean;
  focused: boolean;
  readOnly: boolean;
  /** Full screen-reader label, e.g. "Tuesday 14 July, Unavailable". */
  ariaLabel: string;
}

/**
 * One day. Composes the shared state language (STATE_CLASSES + StateIcon) and adds the
 * painter's affordances: weekend tint, holiday ring, today marker, and a 120 ms ink-in.
 *
 * Contrast: day numbers sit on state fills; a halo in the fill's own ink keeps them at
 * WCAG AA (see the report's token request for `--state-u`).
 */
export const DayCell = React.memo(function DayCell({
  slot,
  state,
  today,
  focused,
  readOnly,
  ariaLabel,
}: DayCellProps) {
  return (
    <div
      role="gridcell"
      data-date={slot.date}
      data-state={state}
      data-holiday={slot.holiday ? "true" : undefined}
      tabIndex={focused ? 0 : -1}
      aria-label={ariaLabel}
      aria-readonly={readOnly || undefined}
      aria-current={today ? "date" : undefined}
      className={cn(
        "group/cell relative flex aspect-square min-h-10 min-w-10 items-center justify-center rounded-[5px] select-none md:min-h-7 md:min-w-7",
        "tabular text-[15px] font-medium md:text-[11px]",
        "[touch-action:manipulation] [-webkit-touch-callout:none]",
        STATE_CLASSES.A,
        "text-foreground/85",
        slot.weekend && "bg-muted",
        !readOnly && "cursor-pointer hover:border-ring/60",
        // Public holidays: a ring in the accent, outside the state fill.
        slot.holiday &&
          "before:pointer-events-none before:absolute before:-inset-[3px] before:z-10 before:rounded-[7px] before:border-[1.5px] before:border-primary/80",
      )}
    >
      {state !== "A" ? (
        <span
          key={state}
          aria-hidden
          className={cn(
            "absolute -inset-px animate-in rounded-[5px] duration-[120ms] fade-in-0 zoom-in-75 [[data-bulk]_&]:animate-none",
            STATE_CLASSES[state],
          )}
        />
      ) : null}
      <span
        aria-hidden
        className={cn(
          "relative z-[1] leading-none",
          state === "PW" && "text-state-pw-ink",
          state === "PN" &&
            "text-state-pn-ink [text-shadow:0_0_2px_var(--state-pn-soft),0_0_3px_var(--state-pn-soft)]",
          state === "U" &&
            "font-semibold text-state-u-ink [text-shadow:0_0_1px_color-mix(in_oklch,var(--state-u)_45%,black),0_0_2px_color-mix(in_oklch,var(--state-u)_45%,black)]",
          today && state === "A" && "font-bold text-primary",
        )}
      >
        {slot.day}
      </span>
      {state === "PW" || state === "U" ? (
        <StateIcon
          key={`i-${state}`}
          state={state}
          className={cn(
            "absolute top-[3px] right-[3px] z-[1] size-2.5 animate-in duration-[120ms] zoom-in-50 md:top-0.5 md:right-0.5 md:size-2 [[data-bulk]_&]:animate-none",
            state === "PW" ? "text-state-pw-ink" : "text-state-u-ink",
          )}
        />
      ) : null}
      {today ? (
        <span
          aria-hidden
          className={cn(
            "absolute bottom-[3px] left-1/2 z-[1] size-1 -translate-x-1/2 rounded-full md:bottom-0.5",
            state === "U" ? "bg-state-u-ink" : "bg-primary",
          )}
        />
      ) : null}
      {slot.holiday ? (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden -translate-x-1/2 rounded-md bg-foreground px-2 py-1 text-[11px] font-medium whitespace-nowrap text-background opacity-0 shadow-md transition-opacity delay-200 duration-150 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 md:block [[data-painting]_&]:hidden"
        >
          {slot.holiday}
        </span>
      ) : null}
    </div>
  );
});
