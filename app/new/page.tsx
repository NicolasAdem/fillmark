import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { NewTeamWizard } from "@/components/team/new-team-wizard";
import { Logo } from "@/components/ui/logo";
import { defaultYear } from "@/lib/data/locale";
import { getStore } from "@/lib/data/store";
import { listCountries } from "@/lib/holidays";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("newTeam");
  return { title: t("title") };
}

export default async function NewTeamPage() {
  const t = await getTranslations("newTeam");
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
