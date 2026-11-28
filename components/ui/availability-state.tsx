import { Check, X } from "lucide-react";
import * as React from "react";
import type { PaintState } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Visual language of the four availability states. Each has a colour AND a non-colour cue:
 *   A  Available     blank (hairline border)
 *   PW Prefer        green + check
 *   PN Prefer not    amber + hatching
 *   U  Unavailable   muted red solid + x
 * Use these everywhere a state is shown (painter cells, legends, chips, exports preview).
 */
export const STATE_CLASSES: Record<PaintState, string> = {
  A: "bg-card border border-border text-muted-foreground",
  PW: "bg-state-pw-soft text-state-pw-ink ring-1 ring-inset ring-state-pw/50",
  PN: "bg-hatch text-state-pn-ink ring-1 ring-inset ring-state-pn/60",
  U: "bg-state-u text-state-u-ink",
};

export function StateIcon({ state, className }: { state: PaintState; className?: string }) {
  if (state === "PW")
    return <Check aria-hidden className={cn("size-3", className)} strokeWidth={3} />;
  if (state === "U") return <X aria-hidden className={cn("size-3", className)} strokeWidth={3} />;
  return null;
}

export interface StateSwatchProps extends React.ComponentProps<"span"> {
  state: PaintState;
  /** Accessible label, e.g. t("states.PW.label"). */
  label: string;
  size?: "sm" | "md" | "lg";
}

/** A single day-cell-shaped swatch for legends and pickers. */
export function StateSwatch({ state, label, size = "md", className, ...props }: StateSwatchProps) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-[5px]",
        size === "sm" && "size-4",
        size === "md" && "size-6",
        size === "lg" && "size-9 rounded-md",
        STATE_CLASSES[state],
        className,
      )}
      {...props}
    >
      <StateIcon state={state} className={size === "lg" ? "size-4" : undefined} />
    </span>
  );
}
