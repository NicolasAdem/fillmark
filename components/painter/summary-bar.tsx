"use client";

import { Check, CloudOff, Info, LoaderCircle, RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { StateSwatch } from "@/components/ui/availability-state";
import { cn } from "@/lib/utils";
import type { Summary } from "./state";
import type { SaveStatus } from "./types";

export function SaveIndicator({
  status,
  retryInMs,
  demo,
}: {
  status: SaveStatus;
  retryInMs?: number;
  demo: boolean;
}) {
  const t = useTranslations("painter.save");
  const content = (() => {
    switch (status) {
      case "saving":
        return { icon: <LoaderCircle className="animate-spin" />, text: t("saving") };
      case "offline":
        return { icon: <CloudOff />, text: t("offline"), tone: "warn" as const };
      case "error":
        return {
          icon: <RotateCw />,
          text: t("error", { seconds: Math.ceil((retryInMs ?? 1000) / 1000) }),
          tone: "warn" as const,
        };
      case "saved":
      case "idle":
        return { icon: <Check />, text: demo ? t("savedDemo") : t("saved") };
    }
  })();
  return (
    <p
      role="status"
      data-testid="save-status"
      data-status={status}
      title={demo ? t("savedDemoHint") : undefined}
      className={cn(
        "flex items-center gap-1.5 text-xs text-muted-foreground transition-opacity [&_svg]:size-3.5",
        content.tone === "warn" && "text-state-pn-ink",
        status === "idle" && "opacity-0",
      )}
    >
      {content.icon}
      <span>{content.text}</span>
    </p>
  );
}

export function SummaryBar({
  summary,
  children,
}: {
  summary: Summary;
  /** Right-hand side: the save indicator. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("painter");
  const items = [
    { state: "U" as const, text: t("summary.unavailable", { count: summary.U }) },
    { state: "PW" as const, text: t("summary.prefer", { count: summary.PW }) },
    { state: "PN" as const, text: t("summary.preferNot", { count: summary.PN }) },
  ];
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p
        className="tabular flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
        aria-label={t("summary.label")}
        data-testid="painter-summary"
      >
        {items.map((it, i) => (
          <React.Fragment key={it.state}>
            {i > 0 ? (
              <span aria-hidden className="text-subtle-foreground">
                ·
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <StateSwatch
                state={it.state}
                label=""
                size="sm"
                role="presentation"
                aria-hidden
                title={undefined}
              />
              <span className={cn(it.state === "U" ? "font-medium" : "text-muted-foreground")}>
                {it.text}
              </span>
            </span>
          </React.Fragment>
        ))}
      </p>
      {children}
    </div>
  );
}

/** Neutral, never blocking. */
export function InlineNote({
  tone = "neutral",
  title,
  children,
  className,
}: {
  tone?: "neutral" | "warn";
  title?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex animate-in items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm duration-150 fade-in-0 slide-in-from-top-1",
        tone === "warn"
          ? "border-state-pn/50 bg-state-pn-soft text-state-pn-ink"
          : "bg-card text-foreground",
        className,
      )}
    >
      <Info className="mt-0.5 size-4 shrink-0 opacity-80" aria-hidden />
      <div className="flex flex-col gap-0.5">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={cn(title && "text-muted-foreground")}>{children}</div> : null}
      </div>
    </div>
  );
}
