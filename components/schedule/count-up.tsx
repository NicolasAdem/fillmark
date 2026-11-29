"use client";

import { animate, useReducedMotion } from "motion/react";
import * as React from "react";

/**
 * A number that counts up from 0 the first time `active` turns true (e.g. it scrolled into
 * view). Reduced-motion users get the final value straight away.
 */
export function CountUp({
  value,
  active,
  format = (n) => String(Math.round(n)),
  duration = 0.8,
  className,
}: {
  value: number;
  active: boolean;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const [progress, setProgress] = React.useState(0);

  React.useEffect(() => {
    if (!active || reduce) return;
    const controls = animate(0, 1, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: setProgress,
    });
    return () => controls.stop();
  }, [active, reduce, duration]);

  return (
    <span className={className} data-value={value}>
      {format(reduce ? value : value * progress)}
    </span>
  );
}
