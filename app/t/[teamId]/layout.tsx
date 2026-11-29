import { notFound, redirect } from "next/navigation";
import { ChangesBanner } from "@/components/review/changes-banner";
import { AppShell } from "@/components/team/app-shell";
import { AppMessages } from "@/components/ui/app-messages";
import { AppProviders } from "@/components/ui/app-providers";
import { getStore } from "@/lib/data/store";
import { getTeamShell } from "@/lib/data/team";

export default async function TeamLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = await params;
  const shell = await getTeamShell(teamId);
  if (!shell) {
    // Teams you can't see look like teams that don't exist, unless you simply aren't signed in.
    if (!/^[0-9a-f-]{36}$/i.test(teamId)) notFound();
    const user = await getStore(teamId).getUser();
    if (!user) redirect(`/auth/login?next=${encodeURIComponent(`/t/${teamId}`)}`);
    notFound();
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
