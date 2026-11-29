import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { GenerateFlow } from "@/components/team/generate-flow";
import { HomeworkTracker } from "@/components/team/homework-tracker";
import { MyShiftsSlot } from "@/components/team/my-shifts-slot";
import { PageHeader } from "@/components/ui/page-header";
import { isReviewable } from "@/lib/data/generate";
import { summarizeActivity } from "@/lib/data/progress";
import { getStore } from "@/lib/data/store";
import { getTeamShell } from "@/lib/data/team";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("home");
  return { title: t("title") };
}

export const dynamic = "force-dynamic";

export default async function HomePage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const t = await getTranslations("home");
  const shell = await getTeamShell(teamId);
  if (!shell) notFound();
  const store = getStore(teamId);

  const [latest, reviewable, activity] = await Promise.all([
    store.latestSchedule(teamId),
    store.latestSchedule(teamId, { reviewableOnly: true }),
    store.listActivity(teamId, 300),
  ]);

  if (reviewable) {
    return (
      <>
        <PageHeader
          title={t("title")}
          subtitle={t("subtitleReady")}
          actions={
            <GenerateFlow
              teamId={teamId}
              members={shell.members}
              allDone={shell.members.every((m) => m.submitted_at)}
              compact
            />
          }
        />
        <MyShiftsSlot
          team={shell.team}
          members={shell.members}
          me={shell.me}
          schedule={reviewable}
        />
      </>
    );
  }

  const { lastActive, nudgedAt } = summarizeActivity(activity);

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <HomeworkTracker
        teamId={teamId}
        members={shell.members}
        meId={shell.me?.id ?? null}
        lastActive={lastActive}
        nudgedAt={nudgedAt}
        unreviewable={
          latest && !isReviewable(latest.rules_snapshot.solveStatus)
            ? { version: latest.version }
            : null
        }
      />
    </>
  );
}
