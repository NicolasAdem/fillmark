import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "./brand-logo";

export async function SiteFooter() {
  const t = await getTranslations("marketing.footer");
  return (
    <footer className="border-t bg-card/50">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:justify-between">
        <div className="flex max-w-xs flex-col gap-3">
          <BrandLogo label="Fillmark" className="text-lg" />
          <p className="text-sm text-pretty text-muted-foreground">{t("tagline")}</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link href="/help" className="text-muted-foreground hover:text-foreground">
            {t("help")}
          </Link>
          <Link href="/privacy" className="text-muted-foreground hover:text-foreground">
            {t("privacy")}
          </Link>
          <Link href="/terms" className="text-muted-foreground hover:text-foreground">
            {t("terms")}
          </Link>
          <a
            href={`mailto:${t("contactEmail")}`}
            className="text-muted-foreground hover:text-foreground"
          >
            {t("contact")}
          </a>
        </nav>
      </div>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 pb-8 text-xs text-muted-foreground sm:px-6 md:flex-row md:justify-between">
        <p>
          {t.rich("holidays", {
            link: (chunks) => (
              <a
                href="https://github.com/commenthol/date-holidays"
                rel="noopener noreferrer"
                target="_blank"
                className="underline underline-offset-2 hover:text-foreground"
              >
                {chunks}
              </a>
            ),
          })}
        </p>
        <p>{t("rights", { year: new Date().getUTCFullYear() })}</p>
      </div>
    </footer>
  );
}
