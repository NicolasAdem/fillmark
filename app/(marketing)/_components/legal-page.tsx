import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "./brand-logo";
import { SiteFooter } from "./site-footer";

const UPDATED = "2026-11-30";
const SECTIONS = {
  privacy: ["collect", "never", "where", "who", "analytics", "delete", "keep", "contact"],
  terms: ["using", "data", "yours", "schedules", "limits", "free", "changes", "ending", "contact"],
} as const;

/** The processors actually in use (env at build time; Hostinger builds after env changes). */
function processors() {
  const list: Array<"supabase" | "resend" | "hostinger" | "sentry" | "plausible" | "umami"> = [
    "supabase",
    "resend",
    "hostinger",
  ];
  if (process.env.SENTRY_DSN) list.push("sentry");
  if (process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN) list.push("plausible");
  else if (process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID) list.push("umami");
  return list;
}

/** Shared layout for the plain-language legal stubs. */
export async function LegalPage({ doc }: { doc: "privacy" | "terms" }) {
  const t = await getTranslations("marketing.legal");
  const d = (key: string) => t(`${doc}.${key}` as never);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" aria-label={t("backAria")} className="rounded-lg">
          <BrandLogo label="Fillmark" />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {t("back")}
        </Link>
      </header>
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-20 sm:px-6">
        <p
          role="note"
          className="mb-8 rounded-xl border border-state-pn/50 bg-state-pn-soft px-4 py-3 text-sm text-state-pn-ink"
        >
          {t("draft")}
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">{d("title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("updated", { date: UPDATED })}</p>
        <p className="mt-6 text-lg text-pretty text-muted-foreground">{d("intro")}</p>
        <div className="mt-10 flex flex-col gap-8">
          {SECTIONS[doc].map((k) => (
            <section key={k}>
              <h2 className="text-xl font-semibold tracking-tight">{d(`sections.${k}.title`)}</h2>
              <p className="mt-2 text-pretty text-muted-foreground">{d(`sections.${k}.body`)}</p>
              {doc === "privacy" && k === "where" ? (
                <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-muted-foreground">
                  {processors().map((p) => (
                    <li key={p}>{t(`privacy.processors.${p}`)}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
