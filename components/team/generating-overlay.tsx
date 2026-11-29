"use client";

import { Check, LoaderCircle } from "lucide-react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const STAGES = ["placing", "balancing", "honoring", "checking"] as const;

/** A year of faint month blocks: the calendar the schedule is about to land in. */
function CalendarSkeleton() {
  return (
    <div
      aria-hidden
      className="mx-auto grid w-full max-w-6xl grid-cols-2 gap-4 px-4 opacity-60 sm:grid-cols-3 lg:grid-cols-4"
    >
      {Array.from({ length: 12 }, (_, m) => (
        <div key={m} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
          <Skeleton className="h-3 w-16" />
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 35 }, (_, d) => (
              <Skeleton key={d} className="aspect-square rounded-[5px]" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Staged "the solver is thinking" screen over a calendar skeleton. `stage` is 0-3; the
 * last stage stays lit until the caller unmounts the overlay.
 */
export function GeneratingOverlay({ stage }: { stage: number }) {
  const t = useTranslations("team.generate");
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={t("loadingLabel")}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-background/95 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <div className="absolute inset-0 flex items-start overflow-hidden pt-16">
        <CalendarSkeleton />
      </div>
      <div className="relative mx-4 flex w-full max-w-sm flex-col gap-5 rounded-2xl border bg-popover p-6 shadow-lg">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">{t("loadingTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("loadingBody")}</p>
        </div>
        <ol role="status" aria-live="polite" className="flex flex-col gap-3">
          {STAGES.map((id, i) => {
            const state = i < stage ? "done" : i === stage ? "active" : "todo";
            return (
              <li
                key={id}
                data-state={state}
                className={cn(
                  "flex items-center gap-3 text-sm transition-colors",
                  state === "todo" ? "text-subtle-foreground" : "text-foreground",
                )}
              >
                <span className="flex size-5 items-center justify-center">
                  {state === "done" ? (
                    <Check className="size-4 text-success" strokeWidth={3} aria-hidden />
                  ) : state === "active" ? (
                    <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden />
                  ) : (
                    <span className="size-1.5 rounded-full bg-border" aria-hidden />
                  )}
                </span>
                <span className={state === "active" ? "font-medium" : undefined}>
                  {t(`stages.${id}`)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </motion.div>
  );
}
