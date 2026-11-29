import { LogoMark } from "@/components/ui/logo";
import { cn } from "@/lib/utils";

/** The marketing header/footer lockup: the shared mark (components/ui/logo) a size up. */
export function BrandLogo({ className, label }: { className?: string; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 text-xl font-semibold tracking-tight",
        className,
      )}
    >
      <LogoMark />
      <span>{label}</span>
    </span>
  );
}
