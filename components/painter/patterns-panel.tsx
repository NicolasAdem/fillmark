"use client";

import { ChevronDown, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
} from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDate, formatDateRange } from "@/lib/i18n/format";
import type { ISODate, ISOWeekday } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrushSwatch } from "./brush-toolbar";
import { useMediaQuery } from "./hooks";
import { expandPattern, parseRangeText } from "./patterns";
import {
  type AppliedPattern,
  BRUSHES,
  type Brush,
  type Holiday,
  type Pattern,
  type PatternKind,
} from "./types";

const KINDS: PatternKind[] = ["range", "weekly", "biweekly", "holidays", "weekends"];

/** Locale-aware weekday and month names (Intl, not messages: they're data, not copy). */
export function useCalendarNames(locale: string, weekStart: ISOWeekday) {
  return React.useMemo(() => {
    const wd = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
    const plural = (w: ISOWeekday) => wd.format(new Date(Date.UTC(2024, 0, w)));
    const weekdays = Array.from({ length: 7 }, (_, i) => {
      const w = (((weekStart - 1 + i) % 7) + 1) as ISOWeekday;
      return { value: w, label: plural(w) };
    });
    const mf = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
    const months = Array.from({ length: 12 }, (_, i) => ({
      value: i + 1,
      label: mf.format(new Date(Date.UTC(2024, i, 1))),
    }));
    return { weekdays, months, weekdayName: plural };
  }, [locale, weekStart]);
}

/** Chip text for an applied pattern, e.g. "Vacation, Jul 14 – Aug 2". */
export function usePatternLabel(country: string, locale: string) {
  const t = useTranslations("painter.patterns.chip");
  const names = useCalendarNames(locale, 1);
  return React.useCallback(
    (p: Pattern): string => {
      switch (p.kind) {
        case "weekly":
          return t("weekly", {
            weekday: names.weekdayName(p.weekday),
            range: formatDateRange(p.from, p.to, country),
          });
        case "biweekly":
          return t("biweekly", {
            weekday: names.weekdayName(p.weekday),
            date: formatDate(p.start, "short", country),
          });
        case "range": {
          const range =
            p.from === p.to
              ? formatDate(p.from, "short", country)
              : formatDateRange(p.from, p.to, country);
          return p.label ? t("rangeLabelled", { label: p.label, range }) : t("range", { range });
        }
        case "holidays":
          return t("holidays");
        case "weekends":
          return t("weekends", { month: names.months[p.month - 1]!.label });
      }
    },
    [t, names, country],
  );
}

export function PatternChips({
  patterns,
  label,
  onRemove,
  readOnly,
}: {
  patterns: readonly AppliedPattern[];
  label: (p: Pattern) => string;
  onRemove: (id: string) => void;
  readOnly: boolean;
}) {
  const t = useTranslations("painter");
  if (!patterns.length) return null;
  return (
    <ul aria-label={t("patterns.chipsLabel")} className="flex flex-wrap gap-2">
      {patterns.map((p) => {
        const text = label(p.pattern);
        return (
          <li
            key={p.id}
            className="inline-flex h-8 animate-in items-center gap-2 rounded-full border bg-card pr-1 pl-2 text-[13px] font-medium shadow-xs duration-150 fade-in-0 zoom-in-95"
          >
            <BrushSwatch brush={p.brush} label={t(`brushes.${p.brush}`)} size="sm" />
            <span className="max-w-[16rem] truncate">{text}</span>
            {readOnly ? (
              <span className="w-1" />
            ) : (
              <button
                type="button"
                onClick={() => onRemove(p.id)}
                aria-label={t("patterns.remove", { label: text })}
                className="inline-flex size-6 press items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/* Form                                                                       */
/* -------------------------------------------------------------------------- */

const fieldClass =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-xs outline-none transition-colors placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring/40";

function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-medium">
        {label}
      </label>
      {children}
      {hint}
    </div>
  );
}

function Select({
  id,
  value,
  onChange,
  options,
}: {
  id: string;
  value: number;
  onChange: (v: number) => void;
  options: Array<{ value: number; label: string }>;
}) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn(fieldClass, "appearance-none pr-9")}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}

export interface PatternsFormProps {
  year: number;
  country: string;
  locale: string;
  weekStart: ISOWeekday;
  holidays: readonly Holiday[];
  defaultBrush: Brush;
  defaultDate: ISODate;
  dayFirst: boolean;
  onApply: (pattern: Pattern, brush: Brush) => void;
}

export function PatternsForm(props: PatternsFormProps) {
  const { year, holidays, locale, weekStart, defaultDate, dayFirst } = props;
  const t = useTranslations("painter");
  const names = useCalendarNames(locale, weekStart);
  const id = React.useId();
  const [kind, setKind] = React.useState<PatternKind>("range");
  const [brush, setBrush] = React.useState<Brush>(props.defaultBrush);
  const [weekday, setWeekday] = React.useState<ISOWeekday>(5);
  const [from, setFrom] = React.useState<ISODate>(`${year}-01-01`);
  const [to, setTo] = React.useState<ISODate>(`${year}-12-31`);
  const [start, setStart] = React.useState<ISODate>(defaultDate);
  const [month, setMonth] = React.useState(Number(defaultDate.slice(5, 7)));
  const [text, setText] = React.useState("");
  const [rangeFrom, setRangeFrom] = React.useState<ISODate>(defaultDate);
  const [rangeTo, setRangeTo] = React.useState<ISODate>(defaultDate);
  const [label, setLabel] = React.useState("");

  const parsed = React.useMemo(
    () => (text.trim() ? parseRangeText(text, year, { dayFirst }) : null),
    [text, year, dayFirst],
  );
  const textInvalid = text.trim().length > 2 && !parsed;

  const onText = (value: string) => {
    setText(value);
    const p = value.trim() ? parseRangeText(value, year, { dayFirst }) : null;
    if (p) {
      setRangeFrom(p.from);
      setRangeTo(p.to);
      if (p.label && !label) setLabel(p.label);
    }
  };

  const pattern: Pattern | null = (() => {
    switch (kind) {
      case "weekly":
        return { kind, weekday, from, to };
      case "biweekly":
        return { kind, weekday, start };
      case "range": {
        if (textInvalid) return null;
        const name = label.trim() || parsed?.label;
        return { kind, from: rangeFrom, to: rangeTo, ...(name ? { label: name } : {}) };
      }
      case "holidays":
        return { kind };
      case "weekends":
        return { kind, month };
    }
  })();
  const count = pattern ? expandPattern(pattern, { year, holidays }).length : 0;

  const min = `${year}-01-01`;
  const max = `${year}-12-31`;

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (pattern && count) props.onApply(pattern, brush);
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t("patterns.title")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {KINDS.map((k) => (
            <label
              key={k}
              className={cn(
                "relative inline-flex h-9 press cursor-pointer items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                kind === k
                  ? "border-primary/30 bg-primary-soft text-primary-soft-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <input
                type="radio"
                name={`${id}-kind`}
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
                className="sr-only"
              />
              {t(`patterns.kinds.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex min-h-[8.5rem] flex-col gap-4">
        {kind === "range" ? (
          <>
            <Field
              htmlFor={`${id}-text`}
              label={t("patterns.dates")}
              hint={
                <p
                  className={cn(
                    "text-xs",
                    textInvalid ? "text-destructive" : "text-muted-foreground",
                  )}
                  aria-live="polite"
                >
                  {textInvalid ? t("patterns.datesInvalid") : t("patterns.datesHint")}
                </p>
              }
            >
              <input
                id={`${id}-text`}
                className={fieldClass}
                value={text}
                autoComplete="off"
                placeholder={t("patterns.datesPlaceholder")}
                aria-invalid={textInvalid || undefined}
                onChange={(e) => onText(e.target.value)}
              />
            </Field>
            <div className="flex gap-3">
              <Field htmlFor={`${id}-rf`} label={t("patterns.from")}>
                <input
                  id={`${id}-rf`}
                  type="date"
                  className={fieldClass}
                  min={min}
                  max={max}
                  value={rangeFrom}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setRangeFrom(e.target.value);
                    if (e.target.value > rangeTo) setRangeTo(e.target.value);
                    setText("");
                  }}
                />
              </Field>
              <Field htmlFor={`${id}-rt`} label={t("patterns.to")}>
                <input
                  id={`${id}-rt`}
                  type="date"
                  className={fieldClass}
                  min={rangeFrom}
                  max={max}
                  value={rangeTo}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setRangeTo(e.target.value);
                    setText("");
                  }}
                />
              </Field>
            </div>
            <Field
              htmlFor={`${id}-label`}
              label={
                <>
                  {t("patterns.label")}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({t("patterns.labelOptional")})
                  </span>
                </>
              }
            >
              <input
                id={`${id}-label`}
                className={fieldClass}
                value={label}
                maxLength={40}
                placeholder={t("patterns.labelPlaceholder")}
                onChange={(e) => setLabel(e.target.value)}
              />
            </Field>
          </>
        ) : null}

        {kind === "weekly" || kind === "biweekly" ? (
          <Field htmlFor={`${id}-wd`} label={t("patterns.every")}>
            <Select
              id={`${id}-wd`}
              value={weekday}
              onChange={(v) => setWeekday(v as ISOWeekday)}
              options={names.weekdays}
            />
          </Field>
        ) : null}

        {kind === "weekly" ? (
          <div className="flex gap-3">
            <Field htmlFor={`${id}-from`} label={t("patterns.from")}>
              <input
                id={`${id}-from`}
                type="date"
                className={fieldClass}
                min={min}
                max={max}
                value={from}
                onChange={(e) => e.target.value && setFrom(e.target.value)}
              />
            </Field>
            <Field htmlFor={`${id}-to`} label={t("patterns.to")}>
              <input
                id={`${id}-to`}
                type="date"
                className={fieldClass}
                min={min}
                max={max}
                value={to}
                onChange={(e) => e.target.value && setTo(e.target.value)}
              />
            </Field>
          </div>
        ) : null}

        {kind === "biweekly" ? (
          <Field htmlFor={`${id}-start`} label={t("patterns.starting")}>
            <input
              id={`${id}-start`}
              type="date"
              className={fieldClass}
              min={min}
              max={max}
              value={start}
              onChange={(e) => e.target.value && setStart(e.target.value)}
            />
          </Field>
        ) : null}

        {kind === "holidays" ? (
          <div className="rounded-xl border bg-planner p-4">
            <p className="text-sm font-medium">
              {t("patterns.holidaysCount", { count: holidays.length, year })}
            </p>
            {holidays.length ? (
              <ul className="mt-2 flex max-h-40 flex-col gap-1 overflow-y-auto text-[13px] text-muted-foreground">
                {holidays.map((h) => (
                  <li key={h.date} className="flex gap-3">
                    <span className="tabular w-14 shrink-0">
                      {formatDate(h.date, "short", props.country)}
                    </span>
                    <span className="truncate">{h.name}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {kind === "weekends" ? (
          <Field htmlFor={`${id}-month`} label={t("patterns.month")}>
            <Select id={`${id}-month`} value={month} onChange={setMonth} options={names.months} />
          </Field>
        ) : null}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[13px] font-medium">{t("patterns.brush")}</legend>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {BRUSHES.map((b) => (
            <label
              key={b}
              className={cn(
                "relative flex h-10 press cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-[13px] font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                brush === b
                  ? "border-primary/40 bg-primary-soft text-primary-soft-foreground"
                  : "bg-card",
              )}
            >
              <input
                type="radio"
                name={`${id}-brush`}
                value={b}
                checked={brush === b}
                onChange={() => setBrush(b)}
                className="sr-only"
              />
              <BrushSwatch brush={b} label="" size="sm" />
              <span className="truncate">{t(`brushes.${b}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <Button type="submit" size="lg" disabled={!pattern || count === 0}>
        {t("patterns.apply", { count })}
      </Button>
    </form>
  );
}

export const PatternsPanel = React.memo(function PatternsPanel({
  open,
  onOpenChange,
  ...form
}: PatternsFormProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const desktop = useMediaQuery("(min-width: 768px)");
  const body = (
    <PatternsForm
      {...form}
      onApply={(p, b) => {
        form.onApply(p, b);
        onOpenChange(false);
      }}
    />
  );
  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg" closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("painter.patterns.title")}</DialogTitle>
            <DialogDescription>{t("painter.patterns.subtitle")}</DialogDescription>
          </DialogHeader>
          {open ? body : null}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent>
        <BottomSheetTitle>{t("painter.patterns.title")}</BottomSheetTitle>
        <BottomSheetDescription className="mb-4">
          {t("painter.patterns.subtitle")}
        </BottomSheetDescription>
        {open ? body : null}
      </BottomSheetContent>
    </BottomSheet>
  );
});
