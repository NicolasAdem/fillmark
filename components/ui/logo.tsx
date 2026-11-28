import { cn } from "@/lib/utils";

/**
 * The Fillmark mark: a calendar cell, half filled. Inline SVG so it inherits theme colours.
 * Landing/brand assets live in public/brand (owned by the landing agent).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path
        d="M8.5 8.5h15v15h-15z"
        fill="none"
        className="stroke-primary-foreground"
        strokeOpacity=".35"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M8.5 23.5 23.5 8.5v15z" className="fill-primary-foreground" />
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
