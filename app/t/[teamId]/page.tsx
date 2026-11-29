import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MyShifts } from "@/components/schedule/my-shifts";
import { GenerateFlow } from "@/components/team/generate-flow";
import { HomeworkTracker } from "@/components/team/homework-tracker";
import { PageHeader } from "@/components/ui/page-header";
import { ensureDemoSchedules } from "@/lib/data/demo";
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
  await ensureDemoSchedules(teamId); // the demo team's v1 and v2 (no-op for real teams)
  const t = await getTranslations("home");
  const shell = await getTeamShell(teamId);
  if (!shell) notFound();
  const store = getStore(teamId);

  const [latest, reviewable, activity] = await Promise.all([
    store.latestSchedule(teamId),
    store.latestSchedule(teamId, { reviewableOnly: true }),
    store.listActivity(teamId, 300),
  ]);

  const nextVersion = (latest?.version ?? 0) + 1;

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
              nextVersion={nextVersion}
            />
          }
        />
        <MyShifts team={shell.team} members={shell.members} me={shell.me} schedule={reviewable} />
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
        nextVersion={nextVersion}
      />
    </>
  );
}
