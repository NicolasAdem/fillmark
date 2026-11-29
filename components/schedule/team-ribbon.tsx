"use client";

import {
  CalendarHeart,
  CalendarRange,
  LocateFixed,
  TriangleAlert,
  User,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { datesOfYear, diffDays, isWeekend } from "@/lib/dates";
import { formatDate, weekdayLabels } from "@/lib/i18n/format";
import type { Assignments } from "@/lib/types";
import { cn } from "@/lib/utils";
import { dayOutcomes, missedDates } from "./derive";
import { InitialsTag, personStyle } from "./person";
import type { ScheduleModel, ViewPerson } from "./types";
import { dayWidth, labelDetail, stepZoom, ZOOMS, type Zoom } from "./zoom";

const LENSES = ["holidays", "weekends", "me", "missed"] as const;
type Lens = (typeof LENSES)[number];
const LENS_ICON = {
  holidays: CalendarHeart,
  weekends: CalendarRange,
  me: User,
  missed: TriangleAlert,
} as const;

export interface TeamRibbonProps {
  model: ScheduleModel;
  /** The version before this one, to outline the cells that moved. */
  previousAssignments?: Assignments | null;
  /** Outline the cells that differ from `previousAssignments`. */
  highlightChanges?: boolean;
  className?: string;
}

/**
 * One row per person, one column per day. Year zoom is colour blocks, quarter adds
 * initials, month adds names. Lenses dim everything except what you ask about.
 * Zoom with the buttons, pinch, or Ctrl + scroll.
 */
export function TeamRibbon({
  model,
  previousAssignments,
  highlightChanges,
  className,
}: TeamRibbonProps) {
  const t = useTranslations("schedule.ribbon");
  const format = useFormatter();
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = React.useState(0);
  const [zoom, setZoom] = React.useState<Zoom>("year");
  const [lenses, setLenses] = React.useState<ReadonlySet<Lens>>(new Set());
  const [hover, setHover] = React.useState<{ personId: string; date: string } | null>(null);

  const dates = React.useMemo(() => datesOfYear(model.year), [model.year]);
  const labelW = viewW >= 640 ? 120 : 44;
  const dw = viewW ? dayWidth(zoom, viewW - labelW, dates.length) : 0;
  const todayIdx = Math.min(dates.length - 1, Math.max(0, diffDays(dates[0]!, model.today)));

  // Measure the visible width (SSR renders the skeleton; the real ribbon needs pixels).
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* ------------------------------- zooming -------------------------------- */
  // Keep the same day in the middle of the screen when the zoom changes.
  const centerIdx = React.useRef<number | null>(null);
  const zoomRef = React.useRef(zoom);

  const changeZoom = React.useCallback(
    (next: Zoom) => {
      const el = scrollRef.current;
      if (!el || next === zoomRef.current) return;
      const scrolls = el.scrollWidth > el.clientWidth + 1;
      const currentDw = dw || 1;
      centerIdx.current = scrolls
        ? (el.scrollLeft + (el.clientWidth - labelW) / 2) / currentDw
        : todayIdx; // nothing scrolled yet: zoom into today
      setZoom(next);
    },
    [dw, labelW, todayIdx],
  );
  const changeZoomRef = React.useRef(changeZoom);
  React.useLayoutEffect(() => {
    zoomRef.current = zoom;
    changeZoomRef.current = changeZoom;
  });

  const scrollToIdx = React.useCallback(
    (idx: number, behavior: ScrollBehavior = "auto") => {
      const el = scrollRef.current;
      if (!el || !dw) return;
      el.scrollTo({
        left: Math.max(0, idx * dw + dw / 2 - (el.clientWidth - labelW) / 2),
        behavior,
      });
    },
    [dw, labelW],
  );

  React.useLayoutEffect(() => {
    if (centerIdx.current === null) return;
    scrollToIdx(centerIdx.current);
    centerIdx.current = null;
  }, [dw, scrollToIdx]);

  // Ctrl + scroll and pinch (touch) step through the zoom levels.
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let lastStep = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const now = performance.now();
      if (now - lastStep < 220) return;
      lastStep = now;
      changeZoomRef.current(stepZoom(zoomRef.current, e.deltaY < 0 ? "in" : "out"));
    };
    const pointers = new Map<number, { x: number; y: number }>();
    let base = 0;
    const gap = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) base = gap();
    };
    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size !== 2 || !base) return;
      const ratio = gap() / base;
      if (ratio > 1.3 || ratio < 1 / 1.3) {
        changeZoomRef.current(stepZoom(zoomRef.current, ratio > 1 ? "in" : "out"));
        base = gap();
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      base = 0;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };
  }, []);

  /* ------------------------------ derived data ----------------------------- */
  const byId = React.useMemo(() => new Map(model.people.map((p) => [p.id, p])), [model.people]);
  const missed = React.useMemo(() => {
    const set = new Set<string>();
    for (const p of model.people)
      for (const d of missedDates(model.assignments, model.prefs, p.id)) set.add(`${p.id}|${d}`);
    return set;
  }, [model]);
  const changed = React.useMemo(() => {
    const set = new Set<string>();
    if (!previousAssignments) return set;
    for (const d of dates)
      for (const p of model.people) {
        const was = previousAssignments[d]?.includes(p.id) ?? false;
        const now = model.assignments[d]?.includes(p.id) ?? false;
        if (was !== now) set.add(`${p.id}|${d}`);
      }
    return set;
  }, [dates, model, previousAssignments]);
  const changedDays = React.useMemo(
    () => new Set([...changed].map((k) => k.split("|")[1]!)),
    [changed],
  );
  const broken = React.useMemo(() => new Set(model.broken), [model.broken]);

  const toggleLens = (lens: Lens) =>
    setLenses((cur) => {
      const next = new Set(cur);
      if (next.has(lens)) next.delete(lens);
      else next.add(lens);
      return next;
    });

  const onPoint = (e: React.PointerEvent) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-date]");
    const row = cell?.closest<HTMLElement>("[data-person]");
    if (cell?.dataset.date && row?.dataset.person) {
      setHover({ personId: row.dataset.person, date: cell.dataset.date });
    }
  };

  const hoverPerson = hover ? byId.get(hover.personId) : undefined;
  const hoverOutcome =
    hover &&
    dayOutcomes(hover.date, model.assignments, model.prefs).find(
      (o) => o.memberId === hover.personId,
    );

  return (
    <div className={cn("flex flex-col gap-3", className)} data-testid="team-ribbon">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="group" aria-label={t("zoom")} className="flex rounded-lg border bg-card p-0.5">
          {ZOOMS.map((z) => (
            <button
              key={z}
              type="button"
              aria-pressed={zoom === z}
              data-testid={`ribbon-zoom-${z}`}
              onClick={() => changeZoom(z)}
              className={cn(
                "h-8 rounded-md px-3 text-[13px] font-medium transition-colors",
                zoom === z
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {t(`zoomLevels.${z}`)}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("zoomIn")}
            disabled={zoom === "month"}
            onClick={() => changeZoom(stepZoom(zoom, "in"))}
          >
            <ZoomIn />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("zoomOut")}
            disabled={zoom === "year"}
            onClick={() => changeZoom(stepZoom(zoom, "out"))}
          >
            <ZoomOut />
          </Button>
        </div>
        <Button
          variant="soft"
          size="sm"
          className="ml-auto"
          data-testid="ribbon-today"
          onClick={() => scrollToIdx(todayIdx, "smooth")}
        >
          <LocateFixed aria-hidden /> {t("jumpToToday")}
        </Button>
      </div>

      <div role="group" aria-label={t("lensLabel")} className="flex flex-wrap items-center gap-2">
        {LENSES.map((lens) => {
          const Icon = LENS_ICON[lens];
          const on = lenses.has(lens);
          return (
            <button
              key={lens}
              type="button"
              aria-pressed={on}
              data-testid={`ribbon-lens-${lens}`}
              onClick={() => toggleLens(lens)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors",
                on
                  ? "border-primary bg-primary-soft text-primary-soft-foreground"
                  : "bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {t(`lenses.${lens}`)}
            </button>
          );
        })}
        <span className="hidden text-xs text-muted-foreground sm:inline">{t("zoomHint")}</span>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <div
          ref={scrollRef}
          className="overflow-x-auto overscroll-x-contain"
          style={{ touchAction: "pan-x pan-y" }}
          onPointerMove={(e) => e.pointerType === "mouse" && onPoint(e)}
          onPointerDown={onPoint}
        >
          {dw ? (
            <div
              className="relative"
              style={{ width: labelW + dw * dates.length }}
              role="group"
              aria-label={t("aria", { year: model.year })}
            >
              <Header
                model={model}
                dates={dates}
                dw={dw}
                labelW={labelW}
                changedDays={highlightChanges ? changedDays : null}
                broken={broken}
              />
              {model.people.map((person) => (
                <RibbonRow
                  key={person.id}
                  person={person}
                  model={model}
                  dates={dates}
                  dw={dw}
                  labelW={labelW}
                  lit={lenses}
                  missed={missed}
                  changed={highlightChanges ? changed : null}
                  broken={broken}
                />
              ))}
              {model.today.startsWith(`${model.year}-`) ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-primary"
                  style={{ left: labelW + todayIdx * dw + dw / 2 - 1 }}
                />
              ) : null}
            </div>
          ) : (
            <RibbonSkeleton rows={model.people.length} />
          )}
        </div>
      </div>

      <p className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 text-sm" aria-live="polite">
        {hover && hoverPerson ? (
          <>
            <span className="font-medium">{formatDate(hover.date, "long", model.country)}</span>
            {model.holidays[hover.date] ? (
              <span className="text-muted-foreground">{model.holidays[hover.date]}</span>
            ) : null}
            {(model.assignments[hover.date] ?? []).length === 0 ? (
              <span className="text-muted-foreground">{t("nobody")}</span>
            ) : (
              (model.assignments[hover.date] ?? []).map((id) => {
                const p = byId.get(id);
                return p ? (
                  <span key={id} className="flex items-center gap-1">
                    <InitialsTag person={p} /> {p.name}
                  </span>
                ) : null;
              })
            )}
            {hoverOutcome ? (
              <span className={hoverOutcome.honored ? "text-success" : "text-warning"}>
                {t(`pref.${hoverOutcome.pref}.${hoverOutcome.honored ? "honored" : "missed"}`, {
                  name: hoverPerson.name,
                })}
              </span>
            ) : null}
            {broken.has(hover.date) ? (
              <span className="text-destructive">{t("brokenDay")}</span>
            ) : null}
          </>
        ) : (
          <span className="text-muted-foreground">{t("hint")}</span>
        )}
      </p>
      <span className="sr-only">{format.list(model.people.map((p) => p.name))}</span>
    </div>
  );
}

/* --------------------------------- header --------------------------------- */

function Header({
  model,
  dates,
  dw,
  labelW,
  changedDays,
  broken,
}: {
  model: ScheduleModel;
  dates: string[];
  dw: number;
  labelW: number;
  changedDays: Set<string> | null;
  broken: Set<string>;
}) {
  const format = useFormatter();
  const months = React.useMemo(() => {
    const out: Array<{ month: number; days: number }> = [];
    for (const d of dates) {
      const m = Number(d.slice(5, 7));
      const last = out[out.length - 1];
      if (last?.month === m) last.days++;
      else out.push({ month: m, days: 1 });
    }
    return out;
  }, [dates]);
  const labels = weekdayLabels(model.weekStart, "narrow", model.country);
  const letter = (d: string) =>
    labels.find((l) => l.weekday === (new Date(`${d}T00:00:00Z`).getUTCDay() || 7))?.label ?? "";
  const showDays = dw >= 20;

  return (
    <div className="flex border-b border-hairline" aria-hidden>
      <div className="sticky left-0 z-30 shrink-0 bg-card" style={{ width: labelW }} />
      <div className="relative" style={{ width: dw * dates.length }}>
        <div className="flex h-6">
          {months.map((m) => (
            <div
              key={m.month}
              className="overflow-hidden border-l border-hairline px-1.5 text-[11px] leading-6 font-medium whitespace-nowrap text-muted-foreground"
              style={{ width: m.days * dw }}
            >
              {format.dateTime(new Date(Date.UTC(model.year, m.month - 1, 1)), "monthShort")}
            </div>
          ))}
        </div>
        {showDays ? (
          <div className="flex h-9">
            {dates.map((d) => (
              <div
                key={d}
                className={cn(
                  "flex shrink-0 flex-col items-center justify-center text-[10px] leading-tight text-muted-foreground",
                  isWeekend(d) && "bg-muted/60",
                  model.holidays[d] !== undefined && "font-semibold text-foreground",
                )}
                style={{ width: dw }}
              >
                {dw >= 40 ? <span>{letter(d)}</span> : null}
                <span className="tabular">{Number(d.slice(8))}</span>
              </div>
            ))}
          </div>
        ) : null}
        <div className="relative h-2.5">
          {dates.map((d, i) =>
            model.holidays[d] !== undefined ? (
              <span
                key={`h-${d}`}
                className="absolute top-0 h-1 rounded-b-[1px] bg-foreground/80"
                style={{ left: i * dw, width: Math.max(dw, 2) }}
              />
            ) : null,
          )}
          {dates.map((d, i) =>
            broken.has(d) || changedDays?.has(d) ? (
              <span
                key={`f-${d}`}
                data-testid={broken.has(d) ? "ribbon-broken" : "ribbon-changed"}
                data-date={d}
                className={cn(
                  "absolute bottom-0 h-1 rounded-b-[1px]",
                  broken.has(d) ? "bg-destructive" : "bg-primary",
                )}
                style={{ left: i * dw, width: Math.max(dw, 2) }}
              />
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------- row ---------------------------------- */

const RibbonRow = React.memo(function RibbonRow({
  person,
  model,
  dates,
  dw,
  labelW,
  lit,
  missed,
  changed,
  broken,
}: {
  person: ViewPerson;
  model: ScheduleModel;
  dates: string[];
  dw: number;
  labelW: number;
  lit: ReadonlySet<Lens>;
  missed: Set<string>;
  changed: Set<string> | null;
  broken: Set<string>;
}) {
  const t = useTranslations("schedule.ribbon");
  const detail = labelDetail(dw);
  const firstName = person.name.split(/\s+/)[0] ?? person.name;
  const dim = lit.size > 0;
  const total = dates.filter((d) => model.assignments[d]?.includes(person.id)).length;

  return (
    <div
      className="flex h-9 border-b border-hairline last:border-b-0"
      data-person={person.id}
      data-testid={`ribbon-row-${person.name}`}
      role="row"
      aria-label={t("rowLabel", { name: person.name, count: total })}
    >
      <div
        className={cn(
          "sticky left-0 z-10 flex shrink-0 items-center gap-2 bg-card px-2 text-sm font-medium",
        )}
        style={{ width: labelW }}
      >
        <InitialsTag person={person} className="h-6 min-w-6" />
        <span className="hidden truncate sm:inline">{person.name}</span>
      </div>
      <div className="flex" style={{ width: dw * dates.length }}>
        {dates.map((d) => {
          const on = model.assignments[d]?.includes(person.id) ?? false;
          const holiday = model.holidays[d] !== undefined;
          const weekend = isWeekend(d);
          const key = `${person.id}|${d}`;
          const isMissed = missed.has(key);
          const isChanged = !!changed?.has(key);
          const shown =
            !dim ||
            (lit.has("holidays") && holiday) ||
            (lit.has("weekends") && weekend) ||
            (lit.has("me") && person.id === model.meId) ||
            (lit.has("missed") && isMissed);
          return (
            <div
              key={d}
              data-date={d}
              data-on={on || undefined}
              className={cn(
                "relative h-full shrink-0 transition-opacity duration-150",
                weekend && "bg-muted/60",
                broken.has(d) && "bg-destructive/30",
                !shown && "opacity-15",
              )}
              style={{ width: dw }}
            >
              {on ? (
                <span
                  className={cn(
                    "absolute inset-y-1 flex items-center justify-center overflow-hidden text-[11px] leading-none font-semibold",
                    dw >= 6 ? "inset-x-px rounded-[4px]" : "inset-x-0",
                    holiday && "ring-2 ring-foreground ring-inset",
                    isChanged && "ring-2 ring-primary ring-offset-1 ring-offset-card",
                  )}
                  style={personStyle(person.color)}
                >
                  {detail === "name" ? firstName : detail === "initials" ? person.initials : null}
                </span>
              ) : isChanged ? (
                <span className="absolute inset-x-px inset-y-1 rounded-[4px] border-2 border-dashed border-primary" />
              ) : null}
              {isMissed ? (
                <span
                  aria-hidden
                  className={cn(
                    "absolute bottom-0.5 left-1/2 -translate-x-1/2 bg-warning",
                    dw >= 6 ? "size-1.5 rounded-full ring-1 ring-card" : "h-0.5 w-full",
                  )}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
});

/** Same height as the real thing, so nothing jumps when the ribbon measures itself. */
export function RibbonSkeleton({ rows }: { rows: number }) {
  return (
    <div aria-hidden className="flex flex-col" data-testid="ribbon-skeleton">
      <div className="h-[34px] border-b border-hairline" />
      {Array.from({ length: Math.max(rows, 1) }, (_, i) => (
        <div key={i} className="h-9 border-b border-hairline p-1.5 last:border-b-0">
          <div className="h-full animate-shimmer rounded-md bg-[linear-gradient(90deg,var(--muted)_0%,var(--hairline)_50%,var(--muted)_100%)] bg-[length:200%_100%]" />
        </div>
      ))}
    </div>
  );
}
