"use client";

import { Check } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const RAYS = 10;

/** A small radial check-burst. Confetti is saved for "everyone approved". */
function CheckBurst({ play }: { play: number }) {
  const reduced = useReducedMotion();
  if (reduced || !play) return null;
  return (
    <span key={play} aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: RAYS }, (_, i) => {
        const angle = (i / RAYS) * Math.PI * 2;
        const dist = 34 + (i % 2) * 10;
        return (
          <motion.span
            key={i}
            className={cn(
              "absolute top-1/2 left-1/2 size-1.5 rounded-full",
              i % 3 === 0 ? "bg-state-pw" : i % 3 === 1 ? "bg-primary" : "bg-state-pn",
            )}
            initial={{ x: "-50%", y: "-50%", scale: 0.4, opacity: 1 }}
            animate={{
              x: `calc(-50% + ${Math.cos(angle) * dist}px)`,
              y: `calc(-50% + ${Math.sin(angle) * dist}px)`,
              scale: [0.4, 1.2, 0.6],
              opacity: [1, 1, 0],
            }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
        );
      })}
    </span>
  );
}

export function HomeworkButton({
  submitted,
  busy,
  disabled,
  onSubmit,
  burst,
}: {
  submitted: boolean;
  busy: boolean;
  disabled: boolean;
  onSubmit: () => void;
  /** Increment to play the burst. */
  burst: number;
}) {
  const t = useTranslations("painter.homework");
  return (
    <span className="relative inline-flex">
      <CheckBurst play={burst} />
      <Button
        size="lg"
        variant={submitted ? "soft" : "primary"}
        loading={busy}
        disabled={disabled}
        onClick={onSubmit}
        data-testid="homework-done"
        aria-pressed={submitted}
        className="relative"
      >
        <AnimatePresence initial={false} mode="popLayout">
          {submitted ? (
            <motion.span
              key="check"
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 520, damping: 22 }}
              className="inline-flex"
            >
              <Check className="size-4" strokeWidth={3} aria-hidden />
            </motion.span>
          ) : null}
        </AnimatePresence>
        {submitted ? t("done") : t("submit")}
      </Button>
    </span>
  );
}
