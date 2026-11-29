"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Chip } from "@/components/ui/chip";
import { RuleIcon } from "@/components/ui/rule-icon";
import { Toggle } from "@/components/ui/toggle";
import { canChooseHardness, type Hardness, type RuleTemplate } from "@/lib/rules/registry";
import { cn } from "@/lib/utils";

/** Strict / Ideally. Rules with a choice ("band+soft", "either") flip; the others show their fixed side. */
export function HardnessSwitch({
  hard,
  hardness,
  onChange,
  disabled,
}: {
  hard: boolean;
  hardness: Hardness;
  onChange: (hard: boolean) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("rules.hardness");
  const options = [
    { value: true, label: t("hard"), hint: t("hardHint") },
    { value: false, label: t("soft"), hint: t("softHint") },
  ] as const;
  const effective = hardness === "hard" ? true : hardness === "soft" ? false : hard;
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="radiogroup"
        aria-label={t("label")}
        className="inline-flex w-fit rounded-lg bg-muted p-0.5"
      >
        {options.map((o) => {
          const selected = effective === o.value;
          const locked = !canChooseHardness({ hardness });
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled || (locked && !selected)}
              onClick={() => !selected && onChange(o.value)}
              className={cn(
                "h-8 rounded-md px-3 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                selected
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{effective ? t("hardHint") : t("softHint")}</p>
    </div>
  );
}

export function RuleCard({
  template,
  enabled,
  hard,
  onEnabled,
  onHard,
  children,
  issues,
  showHardness = true,
  title,
}: {
  template: Pick<RuleTemplate, "id" | "icon" | "alwaysOn" | "hardness">;
  enabled: boolean;
  hard: boolean;
  onEnabled: (enabled: boolean) => void;
  onHard: (hard: boolean) => void;
  children: React.ReactNode;
  issues?: string[];
  showHardness?: boolean;
  title: string;
}) {
  const t = useTranslations("rules");
  return (
    <section
      aria-label={title}
      data-testid={`rule-${template.id}`}
      className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs"
    >
      <div className="flex items-start gap-4">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-lg",
            enabled
              ? "bg-primary-soft text-primary-soft-foreground"
              : "bg-muted text-muted-foreground",
          )}
        >
          <RuleIcon name={template.icon} className="size-5" />
        </span>
        <div className={cn("flex min-w-0 flex-1 flex-col gap-3", !enabled && "opacity-60")}>
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {title}
          </h3>
          {children}
        </div>
        <div className="shrink-0 pt-0.5">
          {template.alwaysOn ? (
            <Chip variant="neutral">{t("alwaysOn")}</Chip>
          ) : (
            <Toggle
              checked={enabled}
              onCheckedChange={onEnabled}
              aria-label={t("toggleLabel", { rule: title })}
            />
          )}
        </div>
      </div>
      {showHardness && enabled ? (
        <div className="pl-14">
          <HardnessSwitch hard={hard} hardness={template.hardness} onChange={onHard} />
        </div>
      ) : null}
      {issues?.length ? (
        <ul className="flex flex-col gap-1.5 pl-14" aria-label={t("issuesLabel")}>
          {issues.map((text, i) => (
            <li
              key={i}
              role="status"
              className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm text-pretty"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              {text}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
