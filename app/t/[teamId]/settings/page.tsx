import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DangerZone } from "@/components/team/danger-zone";
import { SettingsPanel } from "@/components/team/settings-panel";
import { PageHeader } from "@/components/ui/page-header";
import { addDays, todayISO } from "@/lib/dates";
import { getTeamShell } from "@/lib/data/team";
import { formatDate } from "@/lib/i18n/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("team.settings");
  return { title: t("title") };
}

export const dynamic = "force-dynamic";

export default async function SettingsPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const t = await getTranslations("team.settings");
  const shell = await getTeamShell(teamId);
  if (!shell) notFound();
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="flex max-w-2xl flex-col gap-6">
        <SettingsPanel
          teamId={teamId}
          teamName={shell.team.name}
          members={shell.members}
          meId={shell.me?.id ?? null}
        />
        {shell.me && !shell.demo ? (
          <DangerZone
            teamId={teamId}
            teamName={shell.team.name}
            undoUntil={formatDate(addDays(todayISO(), 7), "full", shell.team.country)}
          />
        ) : null}
      </div>
    </>
  );
}
