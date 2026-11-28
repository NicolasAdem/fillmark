import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { Stepper } from "@/components/ui/stepper";

// STUB. Owner: team agent (app/new, app/join, shell, rules, components/team).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("newTeam");
  return { title: t("title") };
}

const STEP_IDS = ["team", "people", "coverage", "rules", "invite"] as const;

export default async function NewTeamPage() {
  const t = await getTranslations("newTeam");
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-8 px-4 py-8 sm:px-6">
      <Link href="/" className="self-start">
        <Logo />
      </Link>
      <Stepper steps={STEP_IDS.map((id) => ({ id, label: t(`steps.${id}`) }))} current={0} />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <input
            aria-label={t("steps.team")}
            placeholder={t("namePlaceholder")}
            className="h-12 rounded-lg border bg-background px-4 text-lg font-medium placeholder:text-subtle-foreground"
          />
          <p className="text-sm text-muted-foreground">{t("placeholder")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
