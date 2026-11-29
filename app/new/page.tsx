import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { NewTeamWizard } from "@/components/team/new-team-wizard";
import { Logo } from "@/components/ui/logo";
import { defaultYear } from "@/lib/data/locale";
import { PauseCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getStore } from "@/lib/data/store";
import { signupsPaused } from "@/lib/env";
import { listCountries } from "@/lib/holidays";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("newTeam");
  return { title: t("title") };
}

export const dynamic = "force-dynamic";

export default async function NewTeamPage() {
  const t = await getTranslations("newTeam");
  if (signupsPaused()) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-planner px-4">
        <Link href="/" aria-label={t("home")}>
          <Logo />
        </Link>
        <Card className="w-full max-w-md">
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
              <PauseCircle className="size-6" aria-hidden />
            </span>
            <h1 className="text-xl font-semibold tracking-tight">{t("paused.title")}</h1>
            <p className="text-sm text-pretty text-muted-foreground">{t("paused.body")}</p>
            <Button asChild variant="outline">
              <Link href="/auth/login?next=/me">{t("paused.signIn")}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }
  const user = await getStore().getUser();
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-8 px-4 py-8 sm:px-6">
      <Link href="/" className="self-start" aria-label={t("home")}>
        <Logo />
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-[28px]">
          {t("title")}
        </h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      <NewTeamWizard
        countries={listCountries()}
        sessionEmail={user?.email ?? null}
        defaultYear={defaultYear()}
      />
    </div>
  );
}
