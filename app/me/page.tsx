import { ChevronRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccountPanel, UndoDeleteButton } from "@/components/team/account-panel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { addDays } from "@/lib/dates";
import { getStore } from "@/lib/data/store";
import { formatDate } from "@/lib/i18n/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account");
  return { title: t("title"), robots: { index: false } };
}

export const dynamic = "force-dynamic";

/** "Your teams": every team you're on, plus your account (data download, delete, sign out). */
export default async function AccountPage() {
  const t = await getTranslations("account");
  const store = getStore();
  const user = await store.getUser();
  if (!user) redirect("/auth/login?next=/me");
  await store.claimInvites().catch(() => 0); // invited since you last signed in
  const teams = (await store.listMyTeams()).sort(
    (a, b) => b.team.year - a.team.year || a.team.name.localeCompare(b.team.name),
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-8 px-4 py-8 sm:px-6">
      <header className="flex items-center justify-between">
        <Link href="/" aria-label={t("home")}>
          <Logo />
        </Link>
        <ThemeToggle />
      </header>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>

      <Card>
        {teams.length ? (
          <ul className="divide-y divide-hairline" data-testid="my-teams">
            {teams.map(({ team }) => {
              const until = team.deleted_at
                ? formatDate(addDays(team.deleted_at.slice(0, 10), 7), "full", team.country)
                : null;
              return (
                <li key={team.id} className="flex items-center gap-3 px-5 py-3.5">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 items-baseline gap-1.5 text-[15px] font-medium">
                      <span className="truncate">{team.name}</span>
                      <span className="tabular shrink-0 text-muted-foreground">{team.year}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {until ? t("status.deleted", { date: until }) : t(`status.${team.status}`)}
                    </span>
                  </div>
                  {until ? (
                    <UndoDeleteButton teamId={team.id} teamName={team.name} />
                  ) : (
                    <Button asChild size="sm" variant="ghost">
                      <Link href={`/t/${team.id}`}>
                        {t("open")} <ChevronRight aria-hidden />
                      </Link>
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        )}
        <div className="border-t border-hairline p-4">
          <Button asChild variant="soft">
            <Link href="/new">
              <Plus aria-hidden /> {t("newTeam")}
            </Link>
          </Button>
        </div>
      </Card>

      <AccountPanel email={user.email} />
    </div>
  );
}
