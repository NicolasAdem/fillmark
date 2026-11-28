"use client";

import { Switch } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

export interface ToggleProps extends React.ComponentProps<typeof Switch.Root> {
  label?: React.ReactNode;
  description?: React.ReactNode;
}

/** On/off switch, optionally with a label and helper text (rule cards, settings). */
export function Toggle({ label, description, className, id, ...props }: ToggleProps) {
  const autoId = React.useId();
  const switchId = id ?? autoId;
  const control = (
    <Switch.Root
      id={switchId}
      className={cn(
        "peer inline-flex h-6 w-10 shrink-0 press cursor-pointer items-center rounded-full border border-transparent bg-input transition-colors disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary",
        !label && className,
      )}
      {...props}
    >
      <Switch.Thumb className="pointer-events-none block size-5 translate-x-0.5 rounded-full bg-card shadow-sm transition-transform duration-150 ease-out data-[state=checked]:translate-x-[18px]" />
    </Switch.Root>
  );
  if (!label) return control;
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <label htmlFor={switchId} className="flex min-w-0 cursor-pointer flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description ? <span className="text-sm text-muted-foreground">{description}</span> : null}
      </label>
      {control}
    </div>
  );
}
