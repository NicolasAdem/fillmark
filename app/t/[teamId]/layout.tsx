import { notFound } from "next/navigation";
import { AppShell } from "@/components/team/app-shell";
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
  if (!shell) notFound();
  return (
    <AppShell team={shell.team} members={shell.members} demo={shell.demo}>
      {children}
    </AppShell>
  );
}
