/**
 * Hooks for the views and exports agents. The review page renders their components through
 * these slots. Until their files exist (components/schedule/my-shifts.tsx -> MyShifts,
 * fairness-receipt.tsx -> FairnessReceipt, what-changed.tsx -> WhatChanged,
 * components/export/export-menu.tsx -> ExportMenu) each slot shows a small placeholder with
 * real numbers. To wire one, replace its body with the import, e.g.
 *
 *   import { FairnessReceipt } from "@/components/schedule/fairness-receipt";
 *   export function ReviewFairness(props: ReviewSlotProps) { return <FairnessReceipt {...props} />; }
 *
 * The props are everything the review page has; nothing else needs to change.
 */
import { CalendarCheck, Download, GitCompareArrows, Scale } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import type { MemberSummary } from "@/lib/data/types";
import type { ScheduleRow, TeamRow } from "@/lib/types";

export interface ReviewSlotProps {
  team: TeamRow;
  members: MemberSummary[];
  /** The signed-in person (null when signed out in demo mode). */
  me: MemberSummary | null;
  schedule: ScheduleRow;
}

function SlotCard({
  icon,
  title,
  children,
  id,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <Card id={id} className="flex items-start gap-3 p-5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground [&_svg]:size-4.5">
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
        <p className="text-sm text-pretty text-muted-foreground">{children}</p>
      </div>
    </Card>
  );
}

/** HOOK: components/schedule/my-shifts.tsx -> MyShifts */
export function ReviewMyShifts({ me, schedule }: ReviewSlotProps) {
  const t = useTranslations("review.slots");
  const count = me ? (schedule.stats[me.id]?.total ?? 0) : 0;
  return (
    <SlotCard icon={<CalendarCheck aria-hidden />} title={t("myShiftsTitle")}>
      {t("myShifts", { count, version: schedule.version })}
    </SlotCard>
  );
}

/** HOOK: components/schedule/fairness-receipt.tsx -> FairnessReceipt */
export function ReviewFairness({ schedule }: ReviewSlotProps) {
  const t = useTranslations("review.slots");
  const ok = schedule.fairness.filter((f) => f.ok).length;
  return (
    <SlotCard icon={<Scale aria-hidden />} title={t("fairnessTitle")}>
      {t("fairness", { count: schedule.fairness.length, ok })}
    </SlotCard>
  );
}

/** HOOK: components/schedule/what-changed.tsx -> WhatChanged */
export function ReviewWhatChanged({ schedule }: ReviewSlotProps) {
  const t = useTranslations("review.slots");
  return (
    <SlotCard icon={<GitCompareArrows aria-hidden />} title={t("changedTitle")}>
      {schedule.version > 1 ? t("changed", { previous: schedule.version - 1 }) : t("changedFirst")}
    </SlotCard>
  );
}

/** HOOK: components/export/export-menu.tsx -> ExportMenu. Anchor target of the email link. */
export function ReviewExport(_props: ReviewSlotProps) {
  const t = useTranslations("review.slots");
  return (
    <SlotCard id="calendar" icon={<Download aria-hidden />} title={t("exportTitle")}>
      {t("exportBody")}
    </SlotCard>
  );
}
