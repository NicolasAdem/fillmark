"use client";

import { GitCompareArrows } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Chip } from "@/components/ui/chip";
import { Toggle } from "@/components/ui/toggle";
import { formatDate } from "@/lib/i18n/format";
import type { Assignments, ISODate } from "@/lib/types";
import { cn } from "@/lib/utils";
import { diffVersions, signed } from "./derive";
import type { ViewPerson } from "./types";

export interface WhatChangedProps {
  /** The signed-in person: the diff is about their days. Null: only the team total shows. */
  me: ViewPerson | null;
  version: number;
  previousVersion: number;
  assignments: Assignments;
  previousAssignments: Assignments;
  holidays: Record<ISODate, string>;
  country: string;
  /** Controlled "highlight changed days" switch; omit to hide it. */
  highlight?: boolean;
  onHighlightChange?: (on: boolean) => void;
  className?: string;
}

/**
 * The diff against the previous version, for the signed-in person: chips like "+2 shifts"
 * and "-1 weekend day", the days that moved, and a switch that outlines them in the views.
 */
export function WhatChanged({
  me,
  version,
  previousVersion,
  assignments,
  previousAssignments,
  holidays,
  country,
  highlight,
  onHighlightChange,
  className,
}: WhatChangedProps) {
  const t = useTranslations("schedule.changed");
  const diff = React.useMemo(
    () => diffVersions(previousAssignments, assignments, holidays, me?.id ?? null),
    [previousAssignments, assignments, holidays, me?.id],
  );
  const { delta } = diff;
  const chips: Array<{ key: string; n: number; text: string }> = [
    {
      key: "shifts",
      n: delta.shifts,
      text: t("chips.shifts", { count: Math.abs(delta.shifts), signed: signed(delta.shifts) }),
    },
    {
      key: "weekends",
      n: delta.weekendDays,
      text: t("chips.weekends", {
        count: Math.abs(delta.weekendDays),
        signed: signed(delta.weekendDays),
      }),
    },
    {
      key: "holidays",
      n: delta.holidays,
      text: t("chips.holidays", {
        count: Math.abs(delta.holidays),
        signed: signed(delta.holidays),
      }),
    },
  ];
  const shown = chips.filter((c) => c.n !== 0);
  const date = (d: ISODate) => formatDate(d, "shortWeekday", country);

  return (
    <section
      aria-labelledby="changed-title"
      data-testid="what-changed"
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs sm:p-5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <GitCompareArrows className="size-5 text-primary" aria-hidden />
        <h2 id="changed-title" className="text-base font-semibold tracking-tight">
          {t("title", { previous: previousVersion, version })}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5" data-testid="change-chips">
          {me && shown.length === 0 ? (
            <Chip variant="neutral">{t("nothingForYou")}</Chip>
          ) : (
            shown.map((c) => (
              <Chip key={c.key} variant={c.n > 0 ? "primary" : "outline"} data-change={c.key}>
                {c.text}
              </Chip>
            ))
          )}
        </div>
        {onHighlightChange ? (
          <Toggle
            className="ml-auto items-center"
            label={<span className="text-[13px]">{t("highlight")}</span>}
            checked={!!highlight}
            onCheckedChange={onHighlightChange}
          />
        ) : null}
      </div>

      {me && (diff.added.length > 0 || diff.removed.length > 0) ? (
        <dl className="flex flex-col gap-2 text-sm">
          {diff.added.length > 0 ? (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <dt className="font-medium">{t("gained")}</dt>
              <dd className="flex flex-wrap gap-1.5">
                {diff.added.map((d) => (
                  <Chip key={d} variant="primary" size="sm">
                    {date(d)}
                  </Chip>
                ))}
              </dd>
            </div>
          ) : null}
          {diff.removed.length > 0 ? (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <dt className="font-medium">{t("lost")}</dt>
              <dd className="flex flex-wrap gap-1.5">
                {diff.removed.map((d) => (
                  <Chip key={d} variant="outline" size="sm" className="line-through">
                    {date(d)}
                  </Chip>
                ))}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      <p className="text-xs text-muted-foreground">
        {t("teamDays", { count: diff.changedDays.length })}
      </p>
    </section>
  );
}
