"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { safeStorage } from "./hooks";

export const COACH_KEY = "fillmark.painter.coach.v1";

type Step = { target: "brushes" | "canvas" | "patterns"; title: string; body: string };

/** The visible element for a coach target (desktop and phone toolbars share names). */
function findTarget(name: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-coach="${name}"]`);
  for (const el of all) if (el.getClientRects().length) return el;
  return null;
}

const CARD_W = 300;

/**
 * Three-step tour on the first visit. Non-modal (the canvas stays usable), dismissable with
 * Skip, the close button or Escape, and remembered in localStorage.
 */
export const CoachMarks = React.memo(function CoachMarks({
  enabled,
  touch,
}: {
  enabled: boolean;
  touch: boolean;
}) {
  const t = useTranslations("painter.coach");
  const [step, setStep] = React.useState<number | null>(null);
  const [rect, setRect] = React.useState<DOMRect | null>(null);

  React.useEffect(() => {
    if (!enabled || safeStorage.get(COACH_KEY)) return;
    const id = window.setTimeout(() => setStep(0), 450);
    return () => window.clearTimeout(id);
  }, [enabled]);

  const steps: Step[] = [
    { target: "brushes", title: t("brushTitle"), body: t("brushBody") },
    {
      target: "canvas",
      title: t("paintTitle"),
      body: touch ? t("paintBodyTouch") : t("paintBody"),
    },
    { target: "patterns", title: t("patternsTitle"), body: t("patternsBody") },
  ];
  const current = step === null ? null : steps[step];
  const target = current?.target ?? null;

  const close = React.useCallback(() => {
    setStep(null);
    safeStorage.set(COACH_KEY, "done");
  }, []);

  React.useLayoutEffect(() => {
    if (!target) return;
    const measure = () => {
      const next = findTarget(target)?.getBoundingClientRect() ?? null;
      setRect((prev) =>
        prev &&
        next &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height
          ? prev
          : next,
      );
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [target]);

  React.useEffect(() => {
    if (step === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, close]);

  if (!current || step === null || !rect) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_W, vw - 24);
  const left = Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), vw - width - 12);
  // Big targets (the canvas): sit inside its top edge. Small ones: above, or below if no room.
  const big = rect.height > vh * 0.5;
  const above = !big && rect.top > 200;
  const top = big ? Math.max(rect.top + 16, 72) : above ? undefined : rect.bottom + 12;
  const bottom = above ? vh - rect.top + 12 : undefined;
  const last = step === steps.length - 1;

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed z-40 rounded-2xl ring-2 ring-primary/70 ring-offset-2 ring-offset-background transition-all duration-200"
        style={{
          left: rect.left - 4,
          top: rect.top - 4,
          width: rect.width + 8,
          height: rect.height + 8,
        }}
      />
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby="painter-coach-title"
        data-testid="coach-mark"
        className="fixed z-50 animate-in rounded-2xl border bg-popover p-4 text-popover-foreground shadow-lg duration-200 fade-in-0 zoom-in-95"
        style={{ left, top, bottom, width }}
      >
        <div className="mb-1 flex items-start justify-between gap-3">
          <p className="tabular text-xs font-medium text-primary">
            {t("step", { n: step + 1, total: steps.length })}
          </p>
          <button
            type="button"
            onClick={close}
            aria-label={t("skip")}
            className="-mt-1 -mr-1 press rounded-md p-1 text-muted-foreground hover:bg-accent"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <h2 id="painter-coach-title" className="text-[15px] font-semibold tracking-tight">
          {current.title}
        </h2>
        <p className="mt-1 text-sm text-pretty text-muted-foreground">{current.body}</p>
        <div className="mt-3 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={close}>
            {t("skip")}
          </Button>
          <Button size="sm" onClick={() => (last ? close() : setStep(step + 1))}>
            {last ? t("done") : t("next")}
          </Button>
        </div>
      </div>
    </>
  );
});
