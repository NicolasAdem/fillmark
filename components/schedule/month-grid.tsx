"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isWeekend, monthOf } from "@/lib/dates";
import { weekdayLabels } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import { monthGrid } from "./calendar-grid";
import { personStyle } from "./person";
import type { ScheduleModel } from "./types";

type MonthModel = Pick<
  ScheduleModel,
  "year" | "country" | "weekStart" | "people" | "meId" | "assignments" | "holidays" | "today"
>;

/** One month at a time: my shifts are solid pills, teammates are faint initials. */
export function MonthGrid({ model, className }: { model: MonthModel; className?: string }) {
  const t = useTranslations("schedule.month");
  const format = useFormatter();
  const me = model.people.find((p) => p.id === model.meId) ?? null;
  const byId = React.useMemo(() => new Map(model.people.map((p) => [p.id, p])), [model.people]);
  const [month, setMonth] = React.useState(() =>
    model.today.startsWith(`${model.year}-`) ? monthOf(model.today) : 1,
  );
  const rows = React.useMemo(
    () => monthGrid(model.year, month, model.weekStart),
    [model.year, month, model.weekStart],
  );
  const headers = weekdayLabels(model.weekStart, "short", model.country);
  const title = format.dateTime(new Date(Date.UTC(model.year, month - 1, 1)), "monthYear");

  return (
    <Card className={cn("flex flex-col gap-3 p-5", className)} data-testid="month-grid">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight" aria-live="polite">
          {title}
        </h2>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("previous")}
            disabled={month === 1}
            onClick={() => setMonth((m) => Math.max(1, m - 1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("next")}
            disabled={month === 12}
            onClick={() => setMonth((m) => Math.min(12, m + 1))}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div role="grid" aria-label={title} className="flex flex-col gap-1">
        <div role="row" className="grid grid-cols-7 gap-1">
          {headers.map((h) => (
            <span
              key={h.weekday}
              role="columnheader"
              className="px-1 text-center text-[11px] text-muted-foreground"
            >
              {h.label}
            </span>
          ))}
        </div>
        {rows.map((row, r) => (
          <div role="row" key={r} className="grid grid-cols-7 gap-1">
            {row.map((date, c) => {
              if (!date) return <span key={c} role="gridcell" aria-hidden className="min-h-14" />;
              const on = model.assignments[date] ?? [];
              const mine = !!me && on.includes(me.id);
              const others = on.filter((id) => id !== me?.id).map((id) => byId.get(id));
              const holiday = model.holidays[date];
              return (
                <div
                  key={date}
                  role="gridcell"
                  data-date={date}
                  data-mine={mine || undefined}
                  title={holiday}
                  className={cn(
                    "flex min-h-14 flex-col gap-1 rounded-lg border border-hairline p-1.5 sm:min-h-16",
                    isWeekend(date) && "bg-primary-soft/60",
                    holiday && "ring-2 ring-foreground/70 ring-inset",
                    date === model.today && "border-primary",
                  )}
                >
                  <span className="tabular text-[11px] leading-none text-muted-foreground">
                    {Number(date.slice(8))}
                  </span>
                  {mine && me ? (
                    <span
                      className="flex h-6 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold"
                      style={personStyle(me.color)}
                    >
                      {me.initials}
                      <span className="sr-only"> {t("youAreOn")}</span>
                    </span>
                  ) : null}
                  <span className="flex flex-wrap gap-x-1 text-[11px] leading-none font-medium text-muted-foreground/70">
                    {others.map((p) =>
                      p ? (
                        <span key={p.id} title={p.name}>
                          {p.initials}
                        </span>
                      ) : null,
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </Card>
  );
}
