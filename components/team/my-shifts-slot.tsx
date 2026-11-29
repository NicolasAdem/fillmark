import { ArrowRight, CalendarCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { MemberSummary } from "@/lib/data/types";
import type { ScheduleRow, TeamRow } from "@/lib/types";

export interface MyShiftsSlotProps {
  team: TeamRow;
  members: MemberSummary[];
  /** The signed-in person (null when signed out in demo mode). */
  me: MemberSummary | null;
  /** The latest schedule that can be reviewed. */
  schedule: ScheduleRow;
}

/**
 * HOOK for the views agent (Agent 4). Once a schedule exists the team home hands over to
 * their `MyShifts` component. To wire it, replace the placeholder below with:
 *
 *   import { MyShifts } from "@/components/schedule/my-shifts";
 *   export function MyShiftsSlot(props: MyShiftsSlotProps) { return <MyShifts {...props} />; }
 *
 * The props are everything the home page already has; nothing else needs to change here.
 */
export function MyShiftsSlot({ team, schedule }: MyShiftsSlotProps) {
  const t = useTranslations("home.placeholder");
  return (
    <Card className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:p-8">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
        <CalendarCheck className="size-6" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("title", { version: schedule.version })}
        </h2>
        <p className="text-sm text-pretty text-muted-foreground">
          {t("body", { team: team.name, year: team.year })}
        </p>
      </div>
      <Button asChild>
        <Link href={`/t/${team.id}/schedule`}>
          {t("cta")} <ArrowRight aria-hidden />
        </Link>
      </Button>
    </Card>
  );
}
