import { cn } from "@/lib/utils";

/**
 * The refined Fillmark mark: a calendar cell being filled in (the founder's half-filled cell,
 * with a firmer outline so it still reads at 16 px). Inline so it follows the theme; the
 * static files live in public/brand (mark.svg, favicon.svg, ...).
 */
export function BrandMark({ className }: { className?: string }) {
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

export function BrandLogo({ className, label }: { className?: string; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 text-xl font-semibold tracking-tight",
        className,
      )}
    >
      <BrandMark />
      <span>{label}</span>
    </span>
  );
}
