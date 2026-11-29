import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SettingsPanel } from "@/components/team/settings-panel";
import { PageHeader } from "@/components/ui/page-header";
import { getTeamShell } from "@/lib/data/team";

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
      <SettingsPanel
        teamId={teamId}
        teamName={shell.team.name}
        members={shell.members}
        meId={shell.me?.id ?? null}
      />
    </>
  );
}
