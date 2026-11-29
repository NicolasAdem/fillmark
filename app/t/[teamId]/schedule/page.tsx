import { CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ConflictPanel } from "@/components/schedule/conflict-panel";
import { ExportSlot } from "@/components/schedule/export-slot";
import { FairnessReceipt } from "@/components/schedule/fairness-receipt";
import { ScheduleViews, type ScheduleViewName } from "@/components/schedule/schedule-views";
import { StatusBanner } from "@/components/schedule/status-banner";
import type { ReviewStatusEntry } from "@/components/schedule/types";
import { VersionSwitcher } from "@/components/schedule/version-switcher";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getTeamShell } from "@/lib/data/team";
import { loadSchedule } from "./data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("schedule");
  return { title: t("title") };
}

export const dynamic = "force-dynamic";

export default async function SchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ v?: string | string[]; view?: string | string[] }>;
}) {
  const { teamId } = await params;
  const query = await searchParams;
  const t = await getTranslations("schedule");

  const bundle = await loadSchedule(teamId, query.v);
  if (!bundle) {
    const shell = await getTeamShell(teamId);
    if (!shell) notFound();
    return (
      <>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<CalendarDays />}
          title={t("emptyTitle")}
          description={t("emptyBody")}
          action={
            <Button asChild variant="outline">
              <Link href={`/t/${teamId}`}>{t("emptyCta")}</Link>
            </Button>
          }
        />
      </>
    );
  }

  const { model, schedule, previous, previousModel, versions, isLatest, members } = bundle;
  const info = versions.find((v) => v.version === schedule.version)!;
  const snapshot = schedule.rules_snapshot;
  const view: ScheduleViewName = query.view === "list" ? "list" : "ribbon";
  // Review decisions arrive with the review agent's data layer; until then everyone is "not yet".
  const reviews: ReviewStatusEntry[] = [];

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitleTeam", { team: bundle.team.name, year: bundle.team.year })}
      />
      <div className="flex flex-col gap-5">
        {versions.length > 1 ? (
          <VersionSwitcher
            teamId={teamId}
            versions={versions}
            current={schedule.version}
            country={bundle.team.country}
          />
        ) : null}
        <StatusBanner
          teamId={teamId}
          version={info}
          isOlder={!isLatest}
          people={model.people}
          reviews={reviews}
          exportSlot={<ExportSlot />}
        />
        {!info.reviewable ? (
          <ConflictPanel
            teamId={teamId}
            country={bundle.team.country}
            meId={bundle.me?.id ?? null}
            members={members}
            conflicts={schedule.conflicts}
            brokenRules={snapshot.brokenRules ?? []}
          />
        ) : null}
        <FairnessReceipt
          fairness={schedule.fairness}
          people={model.people}
          assignments={model.assignments}
          prefs={model.prefs}
          version={schedule.version}
          teamName={bundle.team.name}
          year={bundle.team.year}
        />
        <ScheduleViews
          model={model}
          version={schedule.version}
          previous={
            previous && previousModel
              ? { version: previous.version, assignments: previousModel.assignments }
              : null
          }
          initialView={view}
        />
      </div>
    </>
  );
}
