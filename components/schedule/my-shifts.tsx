import { useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { MemberSummary } from "@/lib/data/types";
import { todayISO } from "@/lib/dates";
import type { ScheduleRow, TeamRow } from "@/lib/types";
import { CountsStrip } from "./counts-strip";
import { nextShifts, personCounts, teamAverages } from "./derive";
import { buildModel } from "./model";
import { MonthGrid } from "./month-grid";
import { NextUp } from "./next-up";
import { YearHeatmap } from "./year-heatmap";

export interface MyShiftsProps {
  team: TeamRow;
  members: MemberSummary[];
  /** The signed-in person (null when signed out). */
  me: MemberSummary | null;
  /** The version to show (the team home passes the latest reviewable one). */
  schedule: ScheduleRow;
}

/**
 * "When do I work?" on one screen: the next shift, how my year adds up against the team,
 * a year heatmap and a month grid. Server component; the two calendars are client islands.
 */
export function MyShifts({ team, members, me, schedule }: MyShiftsProps) {
  const t = useTranslations("schedule.mine");
  const model = buildModel({
    team,
    members,
    meId: me?.id ?? null,
    schedule,
    availability: [],
    today: todayISO(),
  });

  if (!me) {
    return (
      <EmptyState
        title={t("noMeTitle")}
        description={t("noMeBody")}
        action={
          <Button asChild variant="outline">
            <Link href={`/t/${team.id}/schedule`}>{t("seeSchedule")}</Link>
          </Button>
        }
      />
    );
  }

  const { assignments, holidays } = model;
  const ids = model.people.map((p) => p.id);
  const mine = personCounts(assignments, holidays, me.id);
  const average = teamAverages(assignments, holidays, ids);
  const upcoming = nextShifts(assignments, holidays, me.id, model.today, 2);

  return (
    <div className="flex flex-col gap-5" data-testid="my-shifts">
      {mine.total === 0 ? (
        <EmptyState title={t("noShiftsTitle")} description={t("noShiftsBody")} />
      ) : (
        <NextUp shifts={upcoming} people={model.people} country={team.country} year={team.year} />
      )}
      <CountsStrip mine={mine} average={average} />
      <YearHeatmap model={model} />
      <MonthGrid model={model} />
      <div>
        <Button asChild variant="soft">
          <Link href={`/t/${team.id}/schedule`}>
            {t("seeSchedule")} <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
    </div>
  );
}
