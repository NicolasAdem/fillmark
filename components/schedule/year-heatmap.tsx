"use client";

import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Card } from "@/components/ui/card";
import { addDays, isWeekend } from "@/lib/dates";
import { formatDate, weekdayLabels } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import { yearGrid } from "./calendar-grid";
import { InitialsTag, personStyle } from "./person";
import type { ScheduleModel } from "./types";

type HeatmapModel = Pick<
  ScheduleModel,
  "year" | "country" | "weekStart" | "people" | "meId" | "assignments" | "holidays" | "today"
>;

/**
 * GitHub-contribution-style year: 53 weeks x 7 days. My shifts are filled in my colour,
 * holidays are ringed, weekends are tinted. Hover, focus or tap a day to see who is on.
 */
export function YearHeatmap({ model, className }: { model: HeatmapModel; className?: string }) {
  const t = useTranslations("schedule.heatmap");
  const format = useFormatter();
  const me = model.people.find((p) => p.id === model.meId) ?? null;
  const byId = React.useMemo(() => new Map(model.people.map((p) => [p.id, p])), [model.people]);
  const grid = React.useMemo(() => yearGrid(model.year, model.weekStart), [model]);
  const dayLabels = React.useMemo(
    () => weekdayLabels(model.weekStart, "short", model.country),
    [model.weekStart, model.country],
  );
  const inYear = model.today.startsWith(`${model.year}-`);
  const first = Object.keys(model.assignments)
    .filter((d) => me && model.assignments[d]?.includes(me.id))
    .sort()[0];
  const [active, setActive] = React.useState<string | null>(null);
  const [focusDate, setFocusDate] = React.useState<string>(
    inYear ? model.today : (first ?? `${model.year}-01-01`),
  );
  const gridRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  // On narrow screens the year scrolls sideways; start near today.
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth || !inYear) return;
    const cell = gridRef.current?.querySelector<HTMLElement>(`[data-date="${model.today}"]`);
    if (cell) el.scrollLeft = Math.max(0, cell.offsetLeft - el.clientWidth / 2);
  }, [inYear, model.today]);

  const names = (date: string) => {
    const on = (model.assignments[date] ?? []).map((id) => byId.get(id)?.name ?? "");
    return on.filter(Boolean);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const delta = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (delta === undefined) return;
    const next = addDays(focusDate, delta);
    if (!next.startsWith(`${model.year}-`)) return;
    e.preventDefault();
    setFocusDate(next);
    setActive(next);
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
  };

  const activeNames = active ? names(active) : [];
  const activeHoliday = active ? model.holidays[active] : undefined;

  return (
    <Card className={cn("flex flex-col gap-3 p-5", className)} data-testid="year-heatmap">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{t("title", { year: model.year })}</h2>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <span
              className="size-3 rounded-[3px]"
              style={me ? personStyle(me.color) : undefined}
              aria-hidden
            />
            {t("legend.mine")}
          </li>
          <li className="flex items-center gap-1.5">
            <span
              className="size-3 rounded-[3px] bg-muted ring-2 ring-foreground ring-inset"
              aria-hidden
            />
            {t("legend.holiday")}
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-3 rounded-[3px] bg-primary-soft" aria-hidden />
            {t("legend.weekend")}
          </li>
        </ul>
      </div>

      <div ref={scrollRef} className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="flex min-w-[700px] gap-2">
          <div
            aria-hidden
            className="grid grid-rows-7 gap-[3px] pt-[18px] text-[10px] text-muted-foreground"
          >
            {dayLabels.map((d, i) => (
              <span key={d.weekday} className="flex items-center leading-none">
                {i % 2 === 1 ? d.label : ""}
              </span>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div
              aria-hidden
              className="grid h-3.5 gap-[3px] text-[10px] leading-none text-muted-foreground"
              style={{ gridTemplateColumns: `repeat(${grid.weeks.length}, minmax(0, 1fr))` }}
            >
              {grid.monthCols.map(({ month, col }) => (
                <span key={month} className="whitespace-nowrap" style={{ gridColumn: col + 1 }}>
                  {format.dateTime(new Date(Date.UTC(model.year, month - 1, 1)), "monthShort")}
                </span>
              ))}
            </div>
            <div
              ref={gridRef}
              role="group"
              aria-label={t("aria", { year: model.year })}
              onKeyDown={onKey}
              className="grid gap-[3px]"
              style={{
                gridTemplateColumns: `repeat(${grid.weeks.length}, minmax(0, 1fr))`,
                gridTemplateRows: "repeat(7, auto)",
                gridAutoFlow: "column",
              }}
            >
              {grid.weeks.flat().map((date, i) => {
                if (!date) return <span key={`pad-${i}`} aria-hidden className="aspect-square" />;
                const on = model.assignments[date] ?? [];
                const mine = !!me && on.includes(me.id);
                const weekend = isWeekend(date);
                const holiday = model.holidays[date];
                const label = names(date);
                return (
                  <button
                    key={date}
                    type="button"
                    data-date={date}
                    data-mine={mine || undefined}
                    tabIndex={date === focusDate ? 0 : -1}
                    aria-label={`${formatDate(date, "shortWeekday", model.country)}${
                      holiday ? `, ${holiday}` : ""
                    }, ${label.length ? format.list(label) : t("nobody")}`}
                    onPointerEnter={() => setActive(date)}
                    onFocus={() => {
                      setActive(date);
                      setFocusDate(date);
                    }}
                    onClick={() => setActive(date)}
                    style={mine && me ? personStyle(me.color) : undefined}
                    className={cn(
                      "aspect-square min-w-0 rounded-[3px] transition-transform duration-100 hover:scale-125 focus-visible:z-10",
                      !mine && (weekend ? "bg-primary-soft" : "bg-muted"),
                      holiday && "ring-2 ring-foreground ring-inset",
                      date === model.today && "outline-2 outline-offset-1 outline-primary",
                      active === date && "scale-125",
                    )}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <p
        className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 text-sm"
        aria-live="polite"
        data-testid="heatmap-detail"
      >
        {active ? (
          <>
            <span className="font-medium">{formatDate(active, "long", model.country)}</span>
            {activeHoliday ? <span className="text-muted-foreground">{activeHoliday}</span> : null}
            <span className="flex items-center gap-1.5">
              {activeNames.length === 0 ? (
                <span className="text-muted-foreground">{t("nobody")}</span>
              ) : (
                (model.assignments[active] ?? []).map((id) => {
                  const p = byId.get(id);
                  return p ? (
                    <span key={id} className="flex items-center gap-1">
                      <InitialsTag person={p} />
                      {p.name}
                    </span>
                  ) : null;
                })
              )}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">{t("hint")}</span>
        )}
      </p>
    </Card>
  );
}
