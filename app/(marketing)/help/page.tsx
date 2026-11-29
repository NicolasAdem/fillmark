import { ArrowLeft, ChevronDown, Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BrandLogo } from "../_components/brand-logo";
import { SiteFooter } from "../_components/site-footer";

const ITEMS = [
  "code",
  "invite",
  "reminders",
  "equal",
  "changes",
  "remove",
  "nextYear",
  "delete",
  "account",
  "calendar",
] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.help");
  return { title: t("title"), description: t("meta"), alternates: { canonical: "/help" } };
}

/** Help: a short FAQ and a person to write to. Static, no client JS (native <details>). */
export default async function HelpPage() {
  const t = await getTranslations("marketing.help");
  const tl = await getTranslations("marketing.legal");
  const mailto = `mailto:hello@fillmark.ai?subject=${encodeURIComponent(t("mailSubject"))}`;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" aria-label={tl("backAria")} className="rounded-lg">
          <BrandLogo label="Fillmark" />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {tl("back")}
        </Link>
      </header>
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-20 sm:px-6">
        <h1 className="text-4xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="mt-4 text-lg text-pretty text-muted-foreground">{t("intro")}</p>
        <a href={mailto} className={cn(buttonVariants({ variant: "outline" }), "mt-5")}>
          <Mail aria-hidden /> {t("mail")}
        </a>
        <div className="mt-10 flex flex-col divide-y divide-hairline rounded-2xl border bg-card">
          {ITEMS.map((k) => (
            <details key={k} id={k} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
                {t(`items.${k}.q`)}
                <ChevronDown
                  className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="mt-3 text-pretty text-muted-foreground">{t(`items.${k}.a`)}</p>
            </details>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
