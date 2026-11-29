"use client";

import { Lock, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { dateRange, daysInYear } from "@/lib/dates";
import { formatDate, formatList, formattingLocale } from "@/lib/i18n/format";
import type { ISODate, ISOWeekday, PaintState, Timestamp, UUID } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrushToolbar, MobileDock } from "./brush-toolbar";
import { buildYearModel, type DaySlot } from "./calendar";
import { CoachMarks } from "./coach-marks";
import { HomeworkButton } from "./homework-button";
import { useIsMac, useLatest, useMediaQuery, useToday } from "./hooks";
import { PainterToaster, PAINTER_TOASTER } from "./painter-toaster";
import { PatternChips, PatternsPanel, usePatternLabel } from "./patterns-panel";
import {
  demoStore,
  demoWriter,
  localDrafts,
  submitHomeworkRemote,
  serverWriter,
} from "./persistence";
import { initPainterState, type PainterConfig, painterReducer, summarize } from "./state";
import { InlineNote, SaveIndicator, SummaryBar } from "./summary-bar";
import { SyncEngine } from "./sync";
import {
  BRUSHES,
  type Brush,
  type Holiday,
  type Marks,
  type Pattern,
  type SaveStatus,
} from "./types";
import { YearCanvas } from "./year-canvas";

export interface PainterProps {
  teamId: string;
  year: number;
  country: string;
  weekStart: ISOWeekday;
  holidays: Holiday[];
  /** A3 maxPerMonth from the team's rules (registry default 6). */
  preferNotCap: number;
  me: { id: UUID; name: string; submittedAt: Timestamp | null };
  /** Everyone else on the team, for "Anna and Chloe are still painting". */
  others: Array<{ id: UUID; name: string; submitted: boolean }>;
  initialMarks: Marks;
  /** A schedule exists: the year is read-only. */
  locked: boolean;
  demo: boolean;
  /** Demo/test only: pretend today is this date. */
  todayOverride?: ISODate;
}

const BULK_TOAST = "painter-bulk";
const NUDGE_SHARE = 0.4;

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el?.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog']");
}

type Describe = (slot: DaySlot, state: PaintState, today: boolean) => string;

function makeDescriber(
  base: (slot: DaySlot, state: PaintState) => string,
  today: (label: string) => string,
): Describe {
  const cache = new Map<string, string>();
  return (slot, state, isToday) => {
    const key = `${slot.date}|${state}|${isToday ? 1 : 0}`;
    let label = cache.get(key);
    if (label === undefined) {
      label = base(slot, state);
      if (isToday) label = today(label);
      cache.set(key, label);
    }
    return label;
  };
}

/** Does this locale write the day before the month ("14/7")? */
function dayFirstFor(locale: string) {
  const parts = new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric" }).formatToParts(
    new Date(Date.UTC(2027, 6, 14)),
  );
  return parts.findIndex((p) => p.type === "day") < parts.findIndex((p) => p.type === "month");
}

export function Painter(props: PainterProps) {
  const { year, country, weekStart, holidays, preferNotCap, me, demo, locked } = props;
  const t = useTranslations();
  const router = useRouter();
  const locale = React.useMemo(() => formattingLocale(country), [country]);
  const model = React.useMemo(
    () => buildYearModel(year, weekStart, locale, holidays),
    [year, weekStart, locale, holidays],
  );
  const config = React.useMemo<PainterConfig>(
    () => ({ year, holidays, preferNotCap }),
    [year, holidays, preferNotCap],
  );
  const patternLabel = usePatternLabel(country, locale);
  const touch = useMediaQuery("(pointer: coarse)");
  const today = useToday(props.todayOverride);
  const todayInYear = today?.startsWith(`${year}-`) ? today : null;

  /* State ------------------------------------------------------------------- */

  const [state, dispatch] = React.useReducer(painterReducer, undefined, () => {
    const mem = demo ? demoStore.get(me.id) : null;
    return initPainterState(config, mem?.marks ?? props.initialMarks, mem?.patterns ?? []);
  });
  const { marks, patterns } = state.present;
  const committed = state.stroke ? state.stroke.base.marks : marks;
  const summary = React.useMemo(() => summarize(marks), [marks]);
  const committedSummary = React.useMemo(() => summarize(committed), [committed]);

  const [brush, setBrush] = React.useState<Brush>("U");
  const brushRef = useLatest(brush);

  // Roving focus starts on today (when it's in this year) until the person moves it.
  const [focusChoice, setFocusDate] = React.useState<ISODate | null>(null);
  const focusDate = focusChoice ?? todayInYear ?? `${year}-01-01`;
  const anchorRef = React.useRef<ISODate | null>(null);

  const [patternsOpen, setPatternsOpen] = React.useState(false);

  // Real teams: restore chips and any edits that never reached the server.
  React.useEffect(() => {
    if (demo || locked) return;
    const saved = localDrafts.loadPatterns(me.id);
    const unsynced = localDrafts.loadUnsynced(me.id);
    if (saved.length || unsynced) {
      dispatch({ type: "reset", marks: unsynced ?? props.initialMarks, patterns: saved });
    }
    // Runs once per person; initialMarks is the server snapshot at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, locked, me.id]);

  /* Autosave ---------------------------------------------------------------- */

  const [save, setSave] = React.useState<{ status: SaveStatus; retryInMs?: number }>({
    status: "idle",
  });
  const engineRef = React.useRef<SyncEngine | null>(null);

  React.useEffect(() => {
    if (locked) return;
    const engine = new SyncEngine({
      writer: demo ? demoWriter : serverWriter(props.teamId, me.id),
      synced: (demo ? demoStore.get(me.id)?.marks : null) ?? props.initialMarks,
      onStatus: (status, info) => setSave({ status, ...info }),
      onPending: demo ? undefined : (m) => localDrafts.saveUnsynced(me.id, m),
    });
    engineRef.current = engine;
    const onOnline = () => engine.online();
    const onHide = () => {
      if (document.visibilityState === "hidden") void engine.flush();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (engine.pending) {
        void engine.flush();
        e.preventDefault();
      }
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      void engine.flush();
      engine.dispose();
      engineRef.current = null;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
    // The engine lives for the page; it reads later marks through update().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, locked, me.id]);

  React.useEffect(() => {
    if (state.stroke) return; // save whole strokes, not every frame of one
    engineRef.current?.update(marks);
    if (demo) demoStore.set(me.id, { marks, patterns });
    else localDrafts.savePatterns(me.id, patterns);
  }, [marks, patterns, state.stroke, demo, me.id]);

  /* Actions ----------------------------------------------------------------- */

  const undo = React.useCallback(() => {
    toast.dismiss(BULK_TOAST);
    dispatch({ type: "undo" });
  }, []);
  const redo = React.useCallback(() => {
    toast.dismiss(BULK_TOAST);
    dispatch({ type: "redo" });
  }, []);

  const onStrokeStart = React.useCallback(
    (date: ISODate, toggle = true) => {
      anchorRef.current = date;
      dispatch({ type: "strokeStart", date, brush: brushRef.current, toggle });
    },
    [brushRef],
  );
  const onStrokeMove = React.useCallback((date: ISODate) => {
    dispatch({ type: "strokeMove", date });
  }, []);
  const onStrokeEnd = React.useCallback(() => dispatch({ type: "strokeEnd" }), []);
  const onRange = React.useCallback(
    (date: ISODate) => {
      const anchor = anchorRef.current;
      if (!anchor) {
        onStrokeStart(date);
        dispatch({ type: "strokeEnd" });
        return;
      }
      const dates = anchor <= date ? dateRange(anchor, date) : dateRange(date, anchor);
      anchorRef.current = date;
      dispatch({ type: "paint", dates, target: brushRef.current });
    },
    [onStrokeStart, brushRef],
  );

  const applyPattern = React.useCallback((pattern: Pattern, b: Brush) => {
    dispatch({ type: "applyPattern", id: `p${Date.now().toString(36)}`, pattern, brush: b });
  }, []);
  const removePattern = React.useCallback(
    (id: string) => dispatch({ type: "removePattern", id }),
    [],
  );

  // Global shortcuts: 1-4 brushes, Cmd/Ctrl+Z undo, Shift+Cmd/Ctrl+Z (or Ctrl+Y) redo, P patterns.
  React.useEffect(() => {
    if (locked) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && key === "y") {
        e.preventDefault();
        redo();
      } else if (!mod && !e.altKey && /^[1-4]$/.test(e.key)) {
        setBrush(BRUSHES[Number(e.key) - 1]!);
      } else if (!mod && !e.altKey && key === "p") {
        setPatternsOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked, undo, redo]);

  /* Feedback ---------------------------------------------------------------- */

  const notice = state.notice;
  React.useEffect(() => {
    if (!notice) return;
    const bulk = notice.kind !== "paint" || notice.count >= 2;
    if (!bulk || (notice.count === 0 && notice.kind !== "unpattern")) {
      toast.dismiss(BULK_TOAST);
      return;
    }
    const message =
      notice.kind === "unpattern" && notice.pattern
        ? t("painter.toast.patternRemoved", { label: patternLabel(notice.pattern) })
        : notice.target === "A"
          ? t("painter.toast.cleared", { count: notice.count })
          : t("painter.toast.painted", {
              count: notice.count,
              state: t(`painter.brushes.${notice.target}`),
            });
    toast(message, {
      id: BULK_TOAST,
      toasterId: PAINTER_TOASTER,
      duration: 6000,
      action: { label: t("common.undo"), onClick: () => dispatch({ type: "undo" }) },
    });
  }, [notice, t, patternLabel]);

  // The cap note fades after a while; it comes back the next time the cap bites.
  const [capHiddenSeq, setCapHiddenSeq] = React.useState(0);
  const capMonths = notice && notice.seq !== capHiddenSeq ? notice.capped : [];
  React.useEffect(() => {
    if (!notice?.capped.length) return;
    const id = window.setTimeout(() => setCapHiddenSeq(notice.seq), 8000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const [nudgeDismissed, setNudgeDismissed] = React.useState(false);
  const showNudge = !nudgeDismissed && committedSummary.U / daysInYear(year) > NUDGE_SHARE;

  // Screen readers: say what a keyboard paint did.
  const [announcement, setAnnouncement] = React.useState("");
  const announceRef = React.useRef<ISODate | null>(null);
  const stateLabel = React.useCallback((s: PaintState) => t(`states.${s}.label`), [t]);
  // Labels are formatted once per (day, state) and cached: 365 ICU formats per stroke
  // frame would blow the 100 ms budget on slow phones.
  const describe = React.useMemo(
    () =>
      makeDescriber(
        (slot, s) =>
          slot.holiday
            ? t("painter.day.labelHoliday", {
                date: slot.label,
                holiday: slot.holiday,
                state: stateLabel(s),
              })
            : t("painter.day.label", { date: slot.label, state: stateLabel(s) }),
        (label) => t("painter.day.today", { label }),
      ),
    [t, stateLabel],
  );
  React.useEffect(() => {
    const d = announceRef.current;
    if (!d) return;
    announceRef.current = null;
    const slot = model.months[Number(d.slice(5, 7)) - 1]?.slots.find((s) => s?.date === d);
    if (slot) setAnnouncement(describe(slot, marks[d] ?? "A", d === todayInYear));
  }, [marks, model, describe, todayInYear]);

  /* Homework ---------------------------------------------------------------- */

  const [submittedAt, setSubmittedAt] = React.useState<Timestamp | null>(
    () => (demo ? demoStore.get(me.id)?.submittedAt : null) ?? me.submittedAt,
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [burst, setBurst] = React.useState(0);
  const [justSubmitted, setJustSubmitted] = React.useState(false);

  const submit = async () => {
    setSubmitting(true);
    try {
      await engineRef.current?.flush();
      const at = demo ? new Date().toISOString() : await submitHomeworkRemote(props.teamId, me.id);
      setSubmittedAt(at);
      if (demo) demoStore.set(me.id, { submittedAt: at });
      setBurst((b) => b + 1);
      setJustSubmitted(true);
      if (!demo) router.refresh();
    } catch {
      toast.error(t("painter.homework.error"), { toasterId: PAINTER_TOASTER });
    } finally {
      setSubmitting(false);
    }
  };

  const stillPainting = props.others.filter((o) => !o.submitted).map((o) => o.name);
  const homeworkLine = justSubmitted
    ? stillPainting.length
      ? t("painter.homework.othersPainting", {
          names: formatList(stillPainting, country),
          count: stillPainting.length,
        })
      : t("painter.homework.everyoneDone")
    : submittedAt
      ? t("painter.homework.doneHint", {
          date: formatDate(submittedAt.slice(0, 10), "short", country),
        })
      : null;

  /* Render ------------------------------------------------------------------ */

  const capText = capMonths.length
    ? t("painter.cap", {
        max: preferNotCap,
        months: formatList(
          capMonths.map((m) => model.months[m - 1]!.name),
          country,
        ),
      })
    : null;
  const isMac = useIsMac();
  const dayFirst = React.useMemo(() => dayFirstFor(locale), [locale]);
  const initialMonth = todayInYear ? Number(todayInYear.slice(5, 7)) : 1;
  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  const openPatterns = React.useCallback(() => {
    toast.dismiss(BULK_TOAST);
    setPatternsOpen(true);
  }, []);
  // Stable so the toolbars skip re-rendering on every stroke frame.
  const controls = React.useMemo(
    () => ({
      brush,
      onBrush: setBrush,
      canUndo,
      canRedo,
      onUndo: undo,
      onRedo: redo,
      onPatterns: openPatterns,
    }),
    [brush, canUndo, canRedo, undo, redo, openPatterns],
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        className="pb-2"
        title={t("availability.title")}
        subtitle={<span className="hidden sm:inline">{t("availability.subtitle")}</span>}
        actions={
          locked ? null : (
            <HomeworkButton
              submitted={!!submittedAt}
              busy={submitting}
              disabled={false}
              onSubmit={submit}
              burst={burst}
            />
          )
        }
      />
      {homeworkLine && !locked ? (
        <p
          role="status"
          data-testid="homework-line"
          className={cn(
            "-mt-2 text-sm text-pretty sm:text-right",
            justSubmitted
              ? "animate-in font-medium text-foreground duration-200 fade-in-0"
              : "text-muted-foreground",
          )}
        >
          {homeworkLine}
        </p>
      ) : null}

      {locked ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
            <Lock className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t("painter.locked.title")}</p>
            <p className="text-sm text-pretty text-muted-foreground">{t("painter.locked.body")}</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href={`/t/${props.teamId}/review`}>{t("painter.locked.cta")}</Link>
          </Button>
        </div>
      ) : null}

      <SummaryBar summary={summary}>
        {locked ? null : (
          <SaveIndicator status={save.status} retryInMs={save.retryInMs} demo={demo} />
        )}
      </SummaryBar>

      {/* One reserved line for notes, so painting never pushes the canvas around. */}
      {locked ? null : (
        <div
          className={cn(
            "items-start md:flex md:min-h-12",
            capText || showNudge || committedSummary.total === 0 || patterns.length
              ? "flex"
              : "hidden",
          )}
          data-testid="painter-notes"
        >
          {capText ? (
            <InlineNote tone="warn" className="w-full">
              <span data-testid="pn-cap">{capText}</span>
            </InlineNote>
          ) : showNudge ? (
            <div className="relative w-full" data-testid="nudge">
              <InlineNote title={t("painter.nudge.title")} className="w-full pr-10">
                {t("painter.nudge.body", {
                  percent: new Intl.NumberFormat(locale, { style: "percent" }).format(
                    committedSummary.U / daysInYear(year),
                  ),
                })}
              </InlineNote>
              <button
                type="button"
                aria-label={t("common.close")}
                onClick={() => setNudgeDismissed(true)}
                className="absolute top-2 right-2 press rounded-md p-1 text-muted-foreground hover:bg-accent"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          ) : committedSummary.total === 0 ? (
            <div
              data-testid="empty-state"
              className="flex w-full animate-in flex-wrap items-baseline gap-x-2 rounded-xl border border-dashed bg-planner px-4 py-3 duration-200 fade-in-0"
            >
              <span className="font-semibold tracking-tight">{t("painter.empty.title")}</span>
              <span className="text-muted-foreground">{t("painter.empty.body")}</span>
            </div>
          ) : patterns.length ? (
            <PatternChips
              patterns={patterns}
              label={patternLabel}
              onRemove={removePattern}
              readOnly={locked}
            />
          ) : (
            <p className="hidden pt-1 text-xs text-subtle-foreground md:block">
              {t("painter.toolbar.shortcuts", { mod: isMac ? "⌘" : "Ctrl+" })}
            </p>
          )}
        </div>
      )}
      {/* Chips stay visible when a note takes the line above. */}
      {!locked && patterns.length && (capText || showNudge) ? (
        <PatternChips
          patterns={patterns}
          label={patternLabel}
          onRemove={removePattern}
          readOnly={false}
        />
      ) : null}

      <div className="rounded-2xl border bg-card p-3 shadow-xs sm:p-5 lg:p-6">
        <YearCanvas
          model={model}
          weekStart={weekStart}
          marks={marks}
          today={todayInYear}
          focusDate={focusDate}
          readOnly={locked}
          preferNotCap={preferNotCap}
          initialMonth={initialMonth}
          describe={describe}
          onFocusDate={setFocusDate}
          onStrokeStart={onStrokeStart}
          onStrokeMove={onStrokeMove}
          onStrokeEnd={onStrokeEnd}
          onRange={onRange}
          onKeyboardPaint={(d) => {
            announceRef.current = d;
          }}
        />
      </div>

      {locked ? null : (
        <>
          <div aria-hidden className="h-24 md:h-16" />
          <BrushToolbar {...controls} />
          <MobileDock {...controls} />
          <PatternsPanel
            open={patternsOpen}
            onOpenChange={setPatternsOpen}
            year={year}
            country={country}
            locale={locale}
            weekStart={weekStart}
            holidays={holidays}
            defaultBrush={brush}
            defaultDate={focusDate}
            dayFirst={dayFirst}
            onApply={applyPattern}
          />
          <CoachMarks enabled={!locked} touch={touch} />
        </>
      )}
      <PainterToaster />
      <p className="sr-only" aria-live="polite" aria-atomic>
        {announcement}
      </p>
    </div>
  );
}
