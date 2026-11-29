import { CalendarHeart, PartyPopper } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { formatDate } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import type { NextShift } from "./derive";
import type { ViewPerson } from "./types";

/** "today", "tomorrow", "in 9 days". */
export function useWhen() {
  const t = useTranslations("schedule.mine");
  return (inDays: number) =>
    inDays === 0 ? t("when.today") : inDays === 1 ? t("when.tomorrow") : t("when.days", { inDays });
}

function useKind() {
  const t = useTranslations("schedule.mine.kind");
  return (s: Pick<NextShift, "holidayName" | "weekend">) =>
    s.holidayName ? t("holiday") : s.weekend ? t("weekend") : t("weekday");
}

/**
 * Hero card: "Next up: Sat 14 Mar · Public holiday · in 9 days", the shift after it
 * underneath, and who else is on.
 */
export function NextUp({
  shifts,
  people,
  country,
  year,
  className,
}: {
  /** The next shifts, earliest first (at least the first two are used). */
  shifts: NextShift[];
  people: ViewPerson[];
  country: string;
  year: number;
  className?: string;
}) {
  const t = useTranslations("schedule.mine");
  const format = useFormatter();
  const when = useWhen();
  const kind = useKind();
  const byId = new Map(people.map((p) => [p.id, p]));
  const [next, following] = shifts;

  if (!next) {
    return (
      <Card className={cn("flex items-center gap-4 p-6", className)} data-testid="next-up">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
          <PartyPopper className="size-6" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{t("noneLeft", { year })}</h2>
          <p className="text-sm text-muted-foreground">{t("noneLeftBody")}</p>
        </div>
      </Card>
    );
  }

  const others = next.withIds.map((id) => byId.get(id)).filter((p): p is ViewPerson => !!p);
  return (
    <Card
      className={cn("flex flex-col gap-4 bg-primary-soft/60 p-5 sm:p-6", className)}
      data-testid="next-up"
    >
      <div className="flex items-start gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <CalendarHeart className="size-6" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-primary-soft-foreground uppercase">
            {t("nextUp")}
          </p>
          <h2 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">
            {t("nextLine", {
              date: formatDate(next.date, "shortWeekday", country),
              kind: kind(next),
              when: when(next.inDays),
            })}
          </h2>
          {next.holidayName ? (
            <p className="text-sm text-muted-foreground">{next.holidayName}</p>
          ) : null}
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {others.length ? (
              <>
                <span>{t("with", { names: format.list(others.map((p) => p.name)) })}</span>
                {others.map((p) => (
                  <Avatar key={p.id} person={p} size="xs" />
                ))}
              </>
            ) : (
              <span>{t("solo")}</span>
            )}
          </p>
        </div>
      </div>
      {following ? (
        <p className="flex flex-wrap items-center gap-2 border-t border-primary/10 pt-3 text-sm">
          <span className="text-muted-foreground">{t("then")}</span>
          <span className="font-medium">{formatDate(following.date, "shortWeekday", country)}</span>
          <Chip variant={following.holidayName ? "warning" : "outline"} size="sm">
            {kind(following)}
          </Chip>
          <span className="text-muted-foreground">{when(following.inDays)}</span>
        </p>
      ) : null}
    </Card>
  );
}
