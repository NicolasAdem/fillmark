import { Trash2 } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChangesBanner } from "@/components/review/changes-banner";
import { AppShell } from "@/components/team/app-shell";
import { RestoreTeamButton } from "@/components/team/deleted-team";
import { Maintenance } from "@/components/team/maintenance";
import { AppMessages } from "@/components/ui/app-messages";
import { AppProviders } from "@/components/ui/app-providers";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { addDays } from "@/lib/dates";
import { getStore } from "@/lib/data/store";
import { getTeamShell } from "@/lib/data/team";
import { backendMode } from "@/lib/env";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import { formatDate } from "@/lib/i18n/format";

export default async function TeamLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = await params;
  // Real teams never run in memory in production: maintenance page instead (v1.3).
  if (teamId !== DEMO_TEAM_ID && backendMode() === "maintenance") return <Maintenance />;

  const shell = await getTeamShell(teamId);
  if (!shell) {
    // Teams you can't see look like teams that don't exist, unless you simply aren't signed in.
    if (!/^[0-9a-f-]{36}$/i.test(teamId)) notFound();
    const store = getStore(teamId);
    const user = await store.getUser();
    if (!user) redirect(`/auth/login?next=${encodeURIComponent(`/t/${teamId}`)}`);
    // Invited by email but never opened the invite: signing in proves the address, so join.
    if ((await store.claimInvites().catch(() => 0)) > 0) redirect(`/t/${teamId}`);
    notFound();
  }

  if (shell.team.deleted_at) {
    const t = await getTranslations("team.lifecycle");
    const until = formatDate(
      addDays(shell.team.deleted_at.slice(0, 10), 7),
      "full",
      shell.team.country,
    );
    return (
      <AppMessages>
        <AppProviders>
          <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-planner px-4">
            <Logo />
            <Card className="w-full max-w-md" data-testid="team-deleted">
              <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                  <Trash2 className="size-6" aria-hidden />
                </span>
                <h1 className="text-xl font-semibold tracking-tight text-balance">
                  {t("deletedTitle", { team: shell.team.name })}
                </h1>
                <p className="text-sm text-pretty text-muted-foreground">
                  {shell.team.deleted_by
                    ? t("deletedBody", { name: shell.team.deleted_by, date: until })
                    : t("deletedBodyAnon", { date: until })}
                </p>
                <RestoreTeamButton teamId={teamId} teamName={shell.team.name} />
              </CardContent>
            </Card>
          </div>
        </AppProviders>
      </AppMessages>
    );
  }

  return (
    <AppMessages>
      <AppProviders>
        <AppShell team={shell.team} members={shell.members} demo={shell.demo} local={shell.local}>
          <ChangesBanner teamId={teamId} members={shell.members} />
          {children}
        </AppShell>
      </AppProviders>
    </AppMessages>
  );
}
