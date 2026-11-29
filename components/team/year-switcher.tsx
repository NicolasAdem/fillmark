import Link from "next/link";
import { useTranslations } from "next-intl";
import type { TeamYear } from "@/lib/data/types";
import { cn } from "@/lib/utils";

/** "2027 · 2028": every year of this team you're on. Shown once there is more than one. */
export function YearSwitcher({ years, current }: { years: TeamYear[]; current: string }) {
  const t = useTranslations("team.lifecycle");
  if (years.length < 2) return null;
  return (
    <nav
      aria-label={t("yearsAria")}
      className="flex items-center gap-1"
      data-testid="year-switcher"
    >
      <span className="mr-1 text-xs text-muted-foreground">{t("years")}</span>
      {years.map((y) => (
        <Link
          key={y.teamId}
          href={`/t/${y.teamId}`}
          aria-current={y.teamId === current ? "page" : undefined}
          className={cn(
            "tabular inline-flex h-8 press items-center rounded-lg px-2.5 text-sm font-medium",
            y.teamId === current
              ? "bg-primary-soft text-primary-soft-foreground"
              : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {y.year}
        </Link>
      ))}
    </nav>
  );
}
