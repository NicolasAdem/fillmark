import { ChartColumn } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StatsView } from "@/components/schedule/stats-view";
import { VersionSwitcher } from "@/components/schedule/version-switcher";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getTeamShell } from "@/lib/data/team";
import { loadSchedule } from "../schedule/data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("stats");
  return { title: t("title") };
}

export const dynamic = "force-dynamic";

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ v?: string | string[] }>;
}) {
  const { teamId } = await params;
  const { v } = await searchParams;
  const t = await getTranslations("stats");

  const bundle = await loadSchedule(teamId, v);
  if (!bundle) {
    const shell = await getTeamShell(teamId);
    if (!shell) notFound();
    return (
      <>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<ChartColumn />}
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

  const { team, schedule, model, versions } = bundle;
  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("header", { team: team.name, year: team.year, version: schedule.version })}
      />
      <div className="flex flex-col gap-5">
        {versions.length > 1 ? (
          <VersionSwitcher
            teamId={teamId}
            path="stats"
            versions={versions}
            current={schedule.version}
            country={team.country}
          />
        ) : null}
        <StatsView people={model.people} stats={schedule.stats} />
      </div>
    </>
  );
}
