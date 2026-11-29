import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";
import { BrandLogo } from "./brand-logo";
import { TrackedLink } from "./tracked-link";

export async function SiteHeader() {
  const t = await getTranslations("marketing.nav");
  const links = [
    ["#how", t("howItWorks")],
    ["#fairness", t("fairness")],
    ["#pricing", t("pricing")],
    ["#faq", t("faq")],
  ] as const;
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
      <Link href="/" aria-label="Fillmark" className="rounded-lg">
        <BrandLogo label="Fillmark" />
      </Link>
      <nav aria-label={t("label")} className="hidden items-center gap-1 md:flex">
        {links.map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            {label}
          </a>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <Link
          href="/auth/login?next=/me"
          className={cn(buttonVariants({ size: "sm", variant: "ghost" }), "h-9")}
        >
          {t("signIn")}
        </Link>
        <TrackedLink
          className={cn(buttonVariants({ size: "sm" }), "h-9")}
          href="/new"
          event="cta_click"
          where="header"
        >
          {t("cta")}
        </TrackedLink>
      </div>
    </header>
  );
}
