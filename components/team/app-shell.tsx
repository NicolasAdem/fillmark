import { LayoutGrid, Settings } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AvatarStack } from "@/components/ui/avatar";
import { LogoMark } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import type { MemberSummary } from "@/lib/data/team";
import { teamInitials } from "@/lib/brand";
import type { TeamRow } from "@/lib/types";
import { TeamBottomBar, TeamTabs } from "./team-nav";

export interface AppShellProps {
  team: Pick<TeamRow, "id" | "name" | "year">;
  members: MemberSummary[];
  demo?: boolean;
  /** Running without Supabase: data lives in memory and sign-in is simulated. */
  local?: boolean;
  children: React.ReactNode;
}

/**
 * Team app shell: team name top-left, everyone's avatars (a tick = homework done), tabs.
 * People appear by name. Nobody is labelled "admin", ever.
 */
export function AppShell({ team, members, demo, local, children }: AppShellProps) {
  const t = useTranslations();
  const initials = teamInitials(members.map((m) => m.name));
  const people = members.map((m, i) => ({
    id: m.id,
    name: m.name,
    color: m.color,
    initials: initials[i],
    done: !!m.submitted_at,
  }));

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t("common.skipToContent")}
      </a>
      {demo ? (
        <div className="bg-primary-soft px-4 py-2 text-center text-xs text-primary-soft-foreground">
          {t("shell.demoBanner")}
        </div>
      ) : local ? (
        <div className="bg-warning/15 px-4 py-2 text-center text-xs">{t("shell.localBanner")}</div>
      ) : null}
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" aria-label={t("shell.backToHome")} className="shrink-0 press rounded-lg">
            <LogoMark className="size-7" />
          </Link>
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-[15px] font-semibold tracking-tight">{team.name}</span>
            <span className="tabular text-sm text-muted-foreground">{team.year}</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <AvatarStack
              people={people}
              max={6}
              aria-label={t("shell.members", { count: members.length })}
            />
            {!demo ? (
              <Link
                href="/me"
                aria-label={t("shell.myTeams")}
                title={t("shell.myTeams")}
                className="inline-flex size-9 press items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <LayoutGrid className="size-[18px]" aria-hidden />
              </Link>
            ) : null}
            <Link
              href={`/t/${team.id}/settings`}
              aria-label={t("shell.settings")}
              className="inline-flex size-9 press items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Settings className="size-[18px]" aria-hidden />
            </Link>
            <ThemeToggle />
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-2 sm:px-4">
          <TeamTabs teamId={team.id} />
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-28 sm:px-6 md:pb-16">
        {children}
      </main>
      <TeamBottomBar teamId={team.id} />
    </div>
  );
}
