"use client";

import { Check, LocateFixed, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { datesOfYear, isoWeekday } from "@/lib/dates";
import { formatDate, weekdayLabels } from "@/lib/i18n/format";
import type { Assignments } from "@/lib/types";
import { cn } from "@/lib/utils";
import { dayOutcomes } from "./derive";
import { buildItems, monthAt, ROW_HEIGHT, visibleRange } from "./list-layout";
import { InitialsTag } from "./person";
import type { ScheduleModel } from "./types";

export interface ScheduleListProps {
  model: ScheduleModel;
  previousAssignments?: Assignments | null;
  highlightChanges?: boolean;
  className?: string;
}

const VIEW_MIN = 420;

/**
 * Every day of the year in one scrollable list. Rendering is windowed (only the rows on
 * screen exist), month headers pin to the top, and a filter narrows it to one person.
 */
export function ScheduleList({
  model,
  previousAssignments,
  highlightChanges,
  className,
}: ScheduleListProps) {
  const t = useTranslations("schedule.list");
  const format = useFormatter();
  const [filter, setFilter] = React.useState<string>("all");
  const [scrollTop, setScrollTop] = React.useState(0);
  const [viewH, setViewH] = React.useState(VIEW_MIN);
  const ref = React.useRef<HTMLDivElement>(null);
  const raf = React.useRef(0);

  const byId = React.useMemo(() => new Map(model.people.map((p) => [p.id, p])), [model.people]);
  const dates = React.useMemo(
    () =>
      datesOfYear(model.year).filter(
        (d) => filter === "all" || (model.assignments[d]?.includes(filter) ?? false),
      ),
    [model.year, model.assignments, filter],
  );
  const { items, total } = React.useMemo(() => buildItems(dates), [dates]);
  const [start, end] = visibleRange(items, scrollTop, viewH);
  const pinned = monthAt(items, scrollTop);

  const changedDays = React.useMemo(() => {
    const set = new Set<string>();
    if (!previousAssignments) return set;
    for (const d of datesOfYear(model.year)) {
      const a = [...(previousAssignments[d] ?? [])].sort().join();
      const b = [...(model.assignments[d] ?? [])].sort().join();
      if (a !== b) set.add(d);
    }
    return set;
  }, [model.year, model.assignments, previousAssignments]);
  const broken = React.useMemo(() => new Set(model.broken), [model.broken]);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setViewH(el.clientHeight || VIEW_MIN);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const jumpToToday = React.useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      const el = ref.current;
      if (!el) return;
      const target =
        items.find((i) => i.kind === "day" && i.date >= model.today) ?? items[items.length - 1];
      if (target) el.scrollTo({ top: Math.max(0, target.top - 56), behavior });
    },
    [items, model.today],
  );

  // Open on today when it is inside this year.
  React.useEffect(() => {
    if (filter === "all" && model.today.startsWith(`${model.year}-`)) jumpToToday("auto");
    // Only on first mount and when the filter changes back to everyone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const weekdays = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const w of weekdayLabels(1, "short", model.country)) map.set(w.weekday, w.label);
    return map;
  }, [model.country]);

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const top = e.currentTarget.scrollTop;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => setScrollTop(top));
  };

  const monthName = (m: number) =>
    format.dateTime(new Date(Date.UTC(model.year, m - 1, 1)), "monthYear");

  return (
    <div className={cn("flex flex-col gap-3", className)} data-testid="schedule-list">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("filterLabel")} className="flex flex-wrap gap-2">
          <FilterChip
            active={filter === "all"}
            onClick={() => setFilter("all")}
            testId="list-filter-all"
          >
            {t("everyone")}
          </FilterChip>
          {model.people.map((p) => (
            <FilterChip
              key={p.id}
              active={filter === p.id}
              onClick={() => setFilter(p.id)}
              testId={`list-filter-${p.name}`}
            >
              <InitialsTag person={p} className="h-4 min-w-4 text-[9px]" />
              {p.name}
            </FilterChip>
          ))}
        </div>
        <span className="tabular ml-auto text-xs text-muted-foreground" aria-live="polite">
          {t("count", { count: dates.length })}
        </span>
        <Button variant="soft" size="sm" onClick={() => jumpToToday()}>
          <LocateFixed aria-hidden /> {t("today")}
        </Button>
      </div>

      <div className="relative overflow-hidden rounded-xl border bg-card shadow-xs">
        {pinned ? (
          <div
            aria-hidden
            data-testid="list-pinned-month"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-10 items-center border-b bg-card/95 px-4 text-sm font-semibold tracking-tight backdrop-blur-sm"
          >
            {monthName(pinned)}
          </div>
        ) : null}
        <div
          ref={ref}
          onScroll={onScroll}
          role="list"
          aria-label={t("aria", { year: model.year })}
          tabIndex={0}
          className="h-[68dvh] min-h-[420px] overflow-y-auto overscroll-contain"
        >
          {items.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <div className="relative" style={{ height: total }}>
              {items.slice(start, end).map((item) => {
                if (item.kind === "month") {
                  return (
                    <div
                      key={item.key}
                      role="presentation"
                      className="absolute inset-x-0 flex items-center border-b bg-muted/60 px-4 text-sm font-semibold tracking-tight"
                      style={{ top: item.top, height: item.height }}
                    >
                      {monthName(item.month)}
                    </div>
                  );
                }
                const { date } = item;
                const on = (model.assignments[date] ?? [])
                  .map((id) => byId.get(id))
                  .filter((p): p is NonNullable<typeof p> => !!p);
                const holiday = model.holidays[date];
                const outcomes = dayOutcomes(date, model.assignments, model.prefs);
                const isChanged = !!highlightChanges && changedDays.has(date);
                const isBroken = broken.has(date);
                return (
                  <div
                    key={item.key}
                    role="listitem"
                    data-date={date}
                    data-changed={isChanged || undefined}
                    data-broken={isBroken || undefined}
                    className={cn(
                      "absolute inset-x-0 flex items-center gap-3 border-b border-hairline px-4",
                      isoWeekday(date) >= 6 && "bg-primary-soft/40",
                      isChanged && "bg-primary-soft",
                      isBroken && "border-l-4 border-l-destructive bg-destructive/10",
                      date === model.today && "ring-2 ring-primary ring-inset",
                    )}
                    style={{ top: item.top, height: ROW_HEIGHT }}
                  >
                    <div className="flex w-12 shrink-0 flex-col items-center leading-tight">
                      <span className="text-[11px] text-muted-foreground uppercase">
                        {weekdays.get(isoWeekday(date))}
                      </span>
                      <span className="tabular text-lg font-semibold">{Number(date.slice(8))}</span>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                        {on.length === 0 ? (
                          <span className="text-sm text-muted-foreground">{t("nobody")}</span>
                        ) : (
                          on.map((p) => (
                            <span
                              key={p.id}
                              className="flex items-center gap-1.5 text-sm font-medium"
                            >
                              <InitialsTag person={p} />
                              <span className="truncate">{p.name}</span>
                            </span>
                          ))
                        )}
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 empty:hidden">
                        {holiday ? (
                          <Chip size="sm" variant="warning" className="max-w-full truncate">
                            {holiday}
                          </Chip>
                        ) : null}
                        {isChanged ? (
                          <Chip size="sm" variant="primary">
                            {t("changed")}
                          </Chip>
                        ) : null}
                        {isBroken ? (
                          <Chip size="sm" variant="danger" icon={<TriangleAlert aria-hidden />}>
                            {t("broken")}
                          </Chip>
                        ) : null}
                        {date === model.today ? (
                          <Chip size="sm" variant="outline">
                            {t("todayChip")}
                          </Chip>
                        ) : null}
                      </div>
                    </div>
                    {outcomes.length > 0 ? (
                      <ul className="flex shrink-0 items-center gap-1.5">
                        {outcomes.map((o) => {
                          const p = byId.get(o.memberId);
                          if (!p) return null;
                          const label = t(`pref.${o.pref}.${o.honored ? "honored" : "missed"}`, {
                            name: p.name,
                          });
                          return (
                            <li
                              key={o.memberId}
                              title={label}
                              aria-label={label}
                              data-pref={`${o.pref}-${o.honored ? "honored" : "missed"}`}
                              className={cn(
                                "flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px]",
                                o.honored
                                  ? "border-state-pw/40 bg-state-pw-soft text-state-pw-ink"
                                  : "border-state-pn/50 bg-state-pn-soft text-state-pn-ink",
                              )}
                            >
                              {o.honored ? (
                                <Check className="size-3" aria-hidden />
                              ) : (
                                <TriangleAlert className="size-3" aria-hidden />
                              )}
                              <span aria-hidden>{p.initials}</span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                    <span className="sr-only">{formatDate(date, "long", model.country)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
  testId,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors",
        active
          ? "border-primary bg-primary-soft text-primary-soft-foreground"
          : "bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
