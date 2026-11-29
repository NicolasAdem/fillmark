"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/** Circular "2 of 3" progress. The number is text, so it reads without the colour. */
export function ProgressRing({
  done,
  total,
  label,
  size = 112,
  className,
}: {
  done: number;
  total: number;
  /** Accessible summary, e.g. "2 of 3 done". */
  label: string;
  size?: number;
  className?: string;
}) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = total > 0 ? done / total : 0;
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-muted"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          className={share >= 1 ? "stroke-success" : "stroke-primary"}
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - share) }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-2xl leading-none font-semibold">
          {done}
          <span className="text-muted-foreground">/{total}</span>
        </span>
      </div>
    </div>
  );
}
