import { useFormatter, useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { PersonCounts } from "./derive";

type Metric = "total" | "weekendDays" | "holidays" | "longestStreak";
const METRICS: Metric[] = ["total", "weekendDays", "holidays", "longestStreak"];

/**
 * "31 shifts · 8 weekend days · 3 holidays · longest streak 2 days", each with a small
 * marker for the team average (a tick on a track that also shows your own amount).
 */
export function CountsStrip({
  mine,
  average,
  className,
}: {
  mine: PersonCounts;
  average: PersonCounts;
  className?: string;
}) {
  const t = useTranslations("schedule.counts");
  const format = useFormatter();
  return (
    <Card className={cn("p-1.5", className)} data-testid="counts-strip">
      <dl className="grid grid-cols-2 gap-1 sm:grid-cols-4">
        {METRICS.map((m) => {
          const value = mine[m];
          const avg = average[m];
          const scale = Math.max(value, avg, 1) * 1.15;
          return (
            <div key={m} className="flex flex-col gap-2 rounded-lg p-3" data-metric={m}>
              <dt className="text-xs text-muted-foreground">{t(`labels.${m}`)}</dt>
              <dd className="flex flex-col gap-2">
                <span className="flex items-baseline gap-1.5">
                  <span className="tabular text-2xl font-semibold tracking-tight">{value}</span>
                  <span className="text-sm text-muted-foreground">
                    {t(`units.${m}`, { count: value })}
                  </span>
                </span>
                <span
                  className="relative block h-1.5 rounded-full bg-muted"
                  role="img"
                  aria-label={t("average", { value: format.number(avg, "oneDecimal") })}
                  title={t("average", { value: format.number(avg, "oneDecimal") })}
                >
                  <span
                    className="absolute inset-y-0 left-0 rounded-full bg-primary"
                    style={{ width: `${(value / scale) * 100}%` }}
                  />
                  <span
                    aria-hidden
                    className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground"
                    style={{ left: `calc(${(avg / scale) * 100}% - 1px)` }}
                  />
                </span>
                <span className="tabular text-[11px] text-muted-foreground">
                  {t("averageShort", { value: format.number(avg, "oneDecimal") })}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </Card>
  );
}
