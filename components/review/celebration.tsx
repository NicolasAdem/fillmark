"use client";

import { PartyPopper } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { PERSON_PALETTE } from "@/lib/brand";
import { joinNames, type CelebrationSummary } from "@/lib/data/review";
import type { PersonColor } from "@/lib/types";
import { hasCelebrated, markCelebrated, prefersReducedMotion, useCalmMode } from "./calm";

/** Full-screen confetti in the team's colours: two side cannons for about 1.6 s. */
async function fireConfetti(colors: string[]) {
  const { default: confetti } = await import("canvas-confetti");
  const end = Date.now() + 1600;
  const base = { colors, disableForReducedMotion: true, zIndex: 80, ticks: 220 };
  const frame = () => {
    confetti({ ...base, particleCount: 4, angle: 60, spread: 62, origin: { x: 0, y: 0.75 } });
    confetti({ ...base, particleCount: 4, angle: 120, spread: 62, origin: { x: 1, y: 0.75 } });
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  frame();
  confetti({
    ...base,
    particleCount: 90,
    spread: 100,
    startVelocity: 42,
    origin: { x: 0.5, y: 0.6 },
  });
}

/** "Anna: 122 shifts · Ben: 121 · Chloe: 122 · everyone got 4 holidays". */
export function SummaryCard({ summary }: { summary: CelebrationSummary }) {
  const t = useTranslations("review.celebration");
  return (
    <Card className="flex flex-col gap-3 p-5 text-left" data-testid="celebration-summary">
      <h3 className="text-sm font-semibold tracking-tight">{t("summaryTitle")}</h3>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {summary.people.map((p) => (
          <li key={p.id} className="tabular">
            <span className="font-medium">{p.name}</span>
            <span className="text-muted-foreground">: {t("shifts", { count: p.total })}</span>
          </li>
        ))}
      </ul>
      {summary.equalHolidays ? (
        <p className="text-sm text-muted-foreground">
          {t("holidaysEqual", { count: summary.equalHolidays })}
        </p>
      ) : summary.equalHolidays === null ? (
        <p className="text-sm text-muted-foreground">
          {t("holidaysSplit", {
            split: joinNames(summary.holidays.map((h) => `${h.name} ${h.count}`)),
          })}
        </p>
      ) : null}
    </Card>
  );
}

/**
 * "Your 2027 is set." Shows once per person (per browser) when the schedule is approved,
 * with confetti in everyone's colours. Calm mode and prefers-reduced-motion swap the
 * confetti for a gentle fade. Children (the ExportMenu) render inside the overlay.
 */
export function Celebration({
  scheduleId,
  meId,
  year,
  version,
  colors,
  summary,
  children,
  replayLabel,
}: {
  scheduleId: string;
  /** Who is watching; null (signed out in demo mode) never auto-opens. */
  meId: string | null;
  year: number;
  version: number;
  colors: PersonColor[];
  summary: CelebrationSummary;
  children?: React.ReactNode;
  replayLabel?: boolean;
}) {
  const t = useTranslations("review.celebration");
  const [calm, setCalm] = useCalmMode();
  const [open, setOpen] = React.useState(false);
  const fired = React.useRef(false);

  const show = React.useCallback(
    (remember: boolean) => {
      setOpen(true);
      if (remember && meId) markCelebrated(scheduleId, meId);
    },
    [meId, scheduleId],
  );

  // Once per person: first visit after approval opens it; later visits don't.
  React.useEffect(() => {
    if (!meId || hasCelebrated(scheduleId, meId)) return;
    const id = setTimeout(() => show(true), 0);
    return () => clearTimeout(id);
  }, [meId, scheduleId, show]);

  React.useEffect(() => {
    if (!open || calm || prefersReducedMotion()) {
      if (!open) fired.current = false;
      return;
    }
    if (fired.current) return;
    fired.current = true;
    void fireConfetti([...new Set(colors)].map((c) => PERSON_PALETTE[c].fill));
  }, [open, calm, colors]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {replayLabel ? (
        <Button variant="ghost" size="sm" onClick={() => show(false)}>
          <PartyPopper aria-hidden />
          {t("again")}
        </Button>
      ) : null}
      <AnimatePresence>
        {open ? (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="celebration-headline"
            data-testid="celebration"
            className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-background/95 px-4 py-10 backdrop-blur-sm sm:items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: calm ? 0.8 : 0.2 }}
          >
            <div className="flex w-full max-w-xl flex-col items-center gap-6 text-center">
              <div className="flex flex-col gap-2">
                <h2
                  id="celebration-headline"
                  className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
                >
                  {t("headline", { year })}
                </h2>
                <p className="text-pretty text-muted-foreground">{t("sub", { version })}</p>
              </div>
              <div className="w-full">
                <SummaryCard summary={summary} />
              </div>
              {children ? <div className="w-full text-left">{children}</div> : null}
              <div className="flex w-full flex-col items-center gap-4">
                <Button size="lg" onClick={() => setOpen(false)}>
                  {t("continue")}
                </Button>
                <Toggle
                  label={t("calm")}
                  description={t("calmHint")}
                  checked={calm}
                  onCheckedChange={setCalm}
                  className="w-full max-w-xs text-left"
                />
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
