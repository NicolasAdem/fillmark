import { cn } from "@/lib/utils";

/**
 * The Fillmark mark: a calendar cell being filled in (half filled, with a firm rounded
 * outline so it still reads at 16 px). Inline SVG so it inherits theme colours. The static
 * files (favicons, logo.svg, mark.svg, og.png) live in public/brand.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <rect
        x="7.1"
        y="7.1"
        width="17.8"
        height="17.8"
        rx="3.6"
        fill="none"
        strokeOpacity=".62"
        strokeWidth="2.2"
        className="stroke-primary-foreground"
      />
      <path
        d="M7.1 24.9 24.9 7.1v14.2a3.6 3.6 0 0 1-3.6 3.6z"
        className="fill-primary-foreground"
      />
    </svg>
  );
}

export function Logo({ className, label = "Fillmark" }: { className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark />
      <span>{label}</span>
    </span>
  );
}
