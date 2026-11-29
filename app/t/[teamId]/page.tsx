import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MyShifts } from "@/components/schedule/my-shifts";
import { GenerateFlow } from "@/components/team/generate-flow";
import { HomeworkTracker } from "@/components/team/homework-tracker";
import { PlanNextYear } from "@/components/team/plan-next-year";
import { YearSwitcher } from "@/components/team/year-switcher";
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

  const [latest, reviewable, activity, years] = await Promise.all([
    store.latestSchedule(teamId),
    store.latestSchedule(teamId, { reviewableOnly: true }),
    store.listActivity(teamId, 300),
    shell.demo ? Promise.resolve([]) : store.teamYears(teamId),
  ]);

  const nextVersion = (latest?.version ?? 0) + 1;
  // v1.3: "Plan {year+1}" once this year is approved and next year doesn't exist yet.
  const canPlanNext =
    !shell.demo &&
    !!shell.me &&
    shell.team.status === "approved" &&
    !years.some((y) => y.year === shell.team.year + 1);
  const yearBar =
    years.length > 1 || canPlanNext ? (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <YearSwitcher years={years} current={teamId} />
        {canPlanNext ? <PlanNextYear teamId={teamId} year={shell.team.year} /> : null}
      </div>
    ) : null;

  if (reviewable) {
    return (
      <>
        {yearBar}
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
      {yearBar}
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
