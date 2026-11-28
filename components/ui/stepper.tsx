"use client";

import { Check } from "lucide-react";
import { motion } from "motion/react";
import * as React from "react";
import { cn } from "@/lib/utils";

export interface StepperProps extends Omit<React.ComponentProps<"ol">, "onChange"> {
  steps: Array<{ id: string; label: string }>;
  /** Index of the current step. */
  current: number;
  /** Allow jumping back to completed steps. */
  onStepClick?: (index: number) => void;
}

/** Horizontal progress for multi-step flows (create-team wizard). */
export function Stepper({ steps, current, onStepClick, className, ...props }: StepperProps) {
  return (
    <ol className={cn("flex w-full items-center gap-2", className)} {...props}>
      {steps.map((step, i) => {
        const done = i < current;
        const active = i === current;
        const clickable = done && !!onStepClick;
        return (
          <li key={step.id} className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="relative h-1 overflow-hidden rounded-full bg-muted">
              {done || active ? (
                <motion.div
                  className="absolute inset-y-0 left-0 rounded-full bg-primary"
                  initial={false}
                  animate={{ width: done ? "100%" : "35%" }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                />
              ) : null}
            </div>
            <button
              type="button"
              disabled={!clickable}
              onClick={clickable ? () => onStepClick(i) : undefined}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex min-w-0 items-center gap-1.5 text-left text-xs font-medium transition-colors",
                active
                  ? "text-foreground"
                  : done
                    ? "text-muted-foreground"
                    : "text-subtle-foreground",
                clickable && "hover:text-foreground",
              )}
            >
              {done ? <Check className="size-3.5 shrink-0 text-primary" strokeWidth={3} /> : null}
              <span className="truncate">{step.label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
