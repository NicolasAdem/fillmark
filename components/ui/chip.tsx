import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

export const chipVariants = cva(
  "inline-flex items-center gap-1 rounded-full font-medium whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "bg-muted text-muted-foreground",
        outline: "border bg-card text-foreground",
        primary: "bg-primary-soft text-primary-soft-foreground",
        success: "bg-state-pw-soft text-state-pw-ink",
        warning: "bg-state-pn-soft text-state-pn-ink",
        danger: "bg-state-u-soft text-destructive",
      },
      size: {
        sm: "h-5 px-2 text-[11px]",
        md: "h-6 px-2.5 text-xs",
        lg: "h-8 px-3 text-sm",
      },
    },
    defaultVariants: { variant: "neutral", size: "md" },
  },
);

export interface ChipProps extends React.ComponentProps<"span">, VariantProps<typeof chipVariants> {
  icon?: React.ReactNode;
}

export function Chip({ className, variant, size, icon, children, ...props }: ChipProps) {
  return (
    <span data-slot="chip" className={cn(chipVariants({ variant, size }), className)} {...props}>
      {icon}
      {children}
    </span>
  );
}
