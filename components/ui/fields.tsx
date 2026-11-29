"use client";

import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Form primitives: a labelled Field (render prop wires id / aria), TextInput, SelectInput,
 * InlineSelect, NumberStepper (big +/- buttons) and InlineNumber (a number inside a
 * sentence). Promoted from components/team in contract v1.1.
 */

const control =
  "h-12 w-full rounded-lg border bg-background px-4 text-base font-medium text-foreground shadow-xs transition-colors placeholder:font-normal placeholder:text-subtle-foreground hover:border-input focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => React.ReactNode;
  className?: string;
}) {
  const id = React.useId();
  const describedBy = error || hint ? `${id}-note` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": describedBy,
        ...(error ? { "aria-invalid": true } : {}),
      })}
      {error || hint ? (
        <p
          id={`${id}-note`}
          className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}
        >
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(control, className)} {...props} />;
}

export function SelectInput({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <select className={cn(control, "appearance-none bg-no-repeat pr-10", className)} {...props}>
      {children}
    </select>
  );
}

/** Compact select for inline use (person pickers on rule cards). */
export function InlineSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-9 max-w-full rounded-lg border bg-background px-2.5 text-sm font-medium shadow-xs hover:border-input focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
      {...props}
    />
  );
}

/** − 1 + stepper for the wizard (people needed). */
export function NumberStepper({
  value,
  onChange,
  min = 0,
  max = 15,
  label,
  unit,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
  unit: string;
}) {
  const t = useTranslations("common");
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={t("decrease", { label })}
        className="inline-flex size-10 press items-center justify-center rounded-lg border bg-card shadow-xs hover:bg-accent disabled:opacity-40"
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <div className="min-w-14 text-center">
        <div className="tabular text-xl leading-none font-semibold" aria-live="polite">
          {value}
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">{unit}</div>
      </div>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={t("increase", { label })}
        className="inline-flex size-10 press items-center justify-center rounded-lg border bg-card shadow-xs hover:bg-accent disabled:opacity-40"
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/**
 * A number that lives inside a sentence: "Nobody works more than [1] days in a row".
 * Commits as soon as the typed value is valid; clamps on blur.
 */
export function InlineNumber({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
  disabled?: boolean;
}) {
  // While typing we show the raw text; otherwise the committed value.
  const [typed, setTyped] = React.useState<string | null>(null);
  const text = typed ?? String(value);

  const commit = (raw: string) => {
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(n)) return;
    const clamped = Math.min(max, Math.max(min, step < 1 ? n : Math.round(n)));
    if (clamped !== value) onChange(clamped);
  };

  return (
    <input
      type="number"
      inputMode={step < 1 ? "decimal" : "numeric"}
      aria-label={label}
      value={text}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onChange={(e) => {
        setTyped(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && n >= min && n <= max) commit(e.target.value);
      }}
      onBlur={() => {
        commit(text);
        setTyped(null);
      }}
      className="tabular mx-0.5 inline-block h-8 w-14 [appearance:textfield] rounded-md border border-transparent bg-primary-soft px-1 text-center align-baseline font-semibold text-primary-soft-foreground transition-colors hover:border-primary/30 focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}
