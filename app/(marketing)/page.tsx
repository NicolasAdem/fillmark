import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

// STUB. Owner: landing agent (app/(marketing), public/brand).

export default async function LandingPage() {
  const t = await getTranslations();
  return (
    <div className="flex min-h-dvh flex-col bg-planner">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start justify-center gap-6 px-4 pb-24 sm:px-6">
        <p className="text-sm font-medium text-primary">{t("landing.eyebrow")}</p>
        <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">
          {t("landing.title")}
        </h1>
        <p className="max-w-xl text-lg text-pretty text-muted-foreground">{t("landing.body")}</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/new">
              {t("landing.cta")} <ArrowRight />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/t/demo">{t("landing.secondaryCta")}</Link>
          </Button>
        </div>
        <p className="text-sm text-subtle-foreground">{t("landing.placeholder")}</p>
      </main>
    </div>
  );
}
