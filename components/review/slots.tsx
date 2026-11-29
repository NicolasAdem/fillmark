/**
 * The review page's building blocks from the other areas: MyShifts, FairnessReceipt and
 * WhatChanged (components/schedule) and ExportMenu (components/export), fed from what the
 * review page already loaded.
 */
import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { ExportMenu } from "@/components/export/export-menu";
import { FairnessReceipt } from "@/components/schedule/fairness-receipt";
import { buildModel } from "@/components/schedule/model";
import { MyShifts } from "@/components/schedule/my-shifts";
import { WhatChanged } from "@/components/schedule/what-changed";
import { Card } from "@/components/ui/card";
import { todayISO } from "@/lib/dates";
import type { MemberSummary } from "@/lib/data/types";
import type { AvailabilityRow, ScheduleRow, TeamRow } from "@/lib/types";

export interface ReviewSlotProps {
  team: TeamRow;
  members: MemberSummary[];
  /** The signed-in person (null when signed out in demo mode). */
  me: MemberSummary | null;
  schedule: ScheduleRow;
  /** The version before this one, for "what changed". */
  previous?: ScheduleRow | null;
  /** Painted marks (for the receipt's preferences line). */
  availability?: AvailabilityRow[];
}

function model(props: ReviewSlotProps, schedule: ScheduleRow) {
  return buildModel({
    team: props.team,
    members: props.members,
    meId: props.me?.id ?? null,
    schedule,
    availability: props.availability ?? [],
    today: todayISO(),
  });
}

export function ReviewMyShifts({ team, members, me, schedule }: ReviewSlotProps) {
  return <MyShifts team={team} members={members} me={me} schedule={schedule} />;
}

export function ReviewFairness(props: ReviewSlotProps) {
  const m = model(props, props.schedule);
  return (
    <FairnessReceipt
      fairness={props.schedule.fairness}
      people={m.people}
      assignments={m.assignments}
      prefs={m.prefs}
      version={props.schedule.version}
      teamName={props.team.name}
      year={props.team.year}
    />
  );
}

/** Nothing on version 1: there is nothing to compare with. */
export function ReviewWhatChanged(props: ReviewSlotProps) {
  const { previous, schedule, team } = props;
  if (!previous) return null;
  const m = model(props, schedule);
  return (
    <WhatChanged
      me={m.people.find((p) => p.id === props.me?.id) ?? null}
      version={schedule.version}
      previousVersion={previous.version}
      assignments={schedule.assignments}
      previousAssignments={previous.assignments}
      holidays={m.holidays}
      country={team.country}
    />
  );
}

/** Anchor target of the approved email's "add to your calendar" link (#calendar). */
export function ReviewExport({ team, schedule }: ReviewSlotProps) {
  const t = useTranslations("review.slots");
  const approved = schedule.status === "approved";
  return (
    <Card id="calendar" className="flex flex-wrap items-center gap-3 p-5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground [&_svg]:size-4.5">
        <Download aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="text-sm font-semibold tracking-tight">{t("exportTitle")}</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          {approved ? t("exportReady") : t("exportBody")}
        </p>
      </div>
      <ExportMenu teamId={team.id} approved={approved} />
    </Card>
  );
}
