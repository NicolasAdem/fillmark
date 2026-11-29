import {
  ArrowRight,
  Building2,
  CalendarCheck,
  Check,
  HeartHandshake,
  Laptop,
  PawPrint,
  ShieldCheck,
  Stethoscope,
  Trash2,
  X,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { FairnessReceipt } from "./_components/fairness-receipt";
import { HeroDemo } from "./_components/hero-demo";
import { JsonLd } from "./_components/json-ld";
import { Reveal } from "./_components/reveal";
import { SiteFooter } from "./_components/site-footer";
import { SiteHeader } from "./_components/site-header";
import {
  ApproveIllustration,
  PaintIllustration,
  RulesIllustration,
} from "./_components/step-illustrations";
import { TrackedLink } from "./_components/tracked-link";
import { WaitlistForm } from "./_components/waitlist-form";

const FAQ_KEYS = ["fair", "impossible", "privacy", "accounts", "languages", "ai"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.meta");
  const title = t("title");
  const description = t("description");
  return {
    title: { absolute: title },
    description,
    keywords: t("keywords").split(", "),
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: "Fillmark",
      url: "/",
      title,
      description,
      images: [{ url: "/brand/og.png", width: 1200, height: 630, alt: t("ogAlt") }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: "/brand/og.png", alt: t("ogAlt") }],
    },
  };
}

const section = "mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24";
const eyebrow = "text-sm font-medium text-primary";
const h2 = "text-3xl font-semibold tracking-tight text-balance sm:text-4xl";

export default async function LandingPage() {
  const t = await getTranslations("marketing");
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");

  const softwareApplication = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Fillmark",
    url: appUrl,
    description: t("meta.description"),
    image: `${appUrl}/brand/og.png`,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
  const faqPage = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ_KEYS.map((k) => ({
      "@type": "Question",
      name: t(`faq.items.${k}.q`),
      acceptedAnswer: { "@type": "Answer", text: t(`faq.items.${k}.a`) },
    })),
  };

  const steps = [
    { key: "rules", n: 1, art: <RulesIllustration /> },
    { key: "paint", n: 2, art: <PaintIllustration /> },
    { key: "approve", n: 3, art: <ApproveIllustration /> },
  ] as const;

  const who = [
    { key: "clinics", icon: <Stethoscope /> },
    { key: "hospital", icon: <Building2 /> },
    { key: "vets", icon: <PawPrint /> },
    { key: "it", icon: <Laptop /> },
    { key: "volunteers", icon: <HeartHandshake /> },
  ] as const;

  const trust = [
    { key: "calendar", icon: <CalendarCheck className="size-5" /> },
    { key: "patients", icon: <ShieldCheck className="size-5" /> },
    { key: "data", icon: <Trash2 className="size-5" /> },
  ] as const;

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-card px-3 py-2 text-sm shadow-md focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t("skip")}
      </a>
      <SiteHeader />

      <main id="main" className="flex-1">
        {/* Hero */}
        <section className="bg-planner">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 sm:pb-24 lg:grid-cols-[1.05fr_1fr] lg:gap-8">
            <div className="flex flex-col items-start gap-6">
              <h1 className="text-[2.6rem] leading-[1.04] font-semibold tracking-tight text-balance sm:text-6xl">
                {t("hero.title")}
              </h1>
              <p className="max-w-xl text-lg text-pretty text-muted-foreground sm:text-xl">
                {t("hero.subline")}
              </p>
              <div className="flex flex-wrap gap-3">
                <TrackedLink
                  className={buttonVariants({ size: "lg" })}
                  href="/new"
                  event="cta_click"
                  where="hero"
                >
                  {t("hero.cta")} <ArrowRight />
                </TrackedLink>
                <TrackedLink
                  className={buttonVariants({ size: "lg", variant: "outline" })}
                  href="#how"
                  event="secondary_cta_click"
                  where="hero"
                >
                  {t("hero.secondary")}
                </TrackedLink>
              </div>
              <p className="text-sm text-muted-foreground">{t("hero.note")}</p>
            </div>
            <div className="flex justify-center lg:justify-end">
              <HeroDemo />
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className={section}>
          <Reveal className="mb-10 max-w-2xl">
            <p className={eyebrow}>{t("steps.eyebrow")}</p>
            <h2 className={`${h2} mt-2`}>{t("steps.title")}</h2>
          </Reveal>
          <ol className="grid gap-6 md:grid-cols-3">
            {steps.map((s, i) => (
              <Reveal as="li" key={s.key} delay={i * 80} className="flex flex-col gap-4">
                {s.art}
                <div className="flex gap-3">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-foreground">
                    {s.n}
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold tracking-tight">
                      {t(`steps.items.${s.key}.title`)}
                    </h3>
                    <p className="mt-1 text-pretty text-muted-foreground">
                      {t(`steps.items.${s.key}.body`)}
                    </p>
                  </div>
                </div>
              </Reveal>
            ))}
          </ol>
          <p className="mt-8">
            <Link
              href="/t/demo"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {t("steps.sample")} <ArrowRight className="size-4" />
            </Link>
          </p>
        </section>

        {/* Fairness */}
        <section id="fairness" className="border-y bg-card/50">
          <div className={`${section} grid items-center gap-12 lg:grid-cols-2`}>
            <Reveal className="flex flex-col gap-5">
              <p className={eyebrow}>{t("fairness.eyebrow")}</p>
              <h2 className={h2}>{t("fairness.title")}</h2>
              <p className="max-w-xl text-lg text-pretty text-muted-foreground">
                {t("fairness.body")}
              </p>
              <p className="max-w-xl rounded-xl bg-primary-soft px-4 py-3 text-base font-medium text-pretty text-primary-soft-foreground">
                {t("fairness.solver")}
              </p>
              <ul className="flex max-w-xl flex-col gap-3">
                {(["one", "two", "three"] as const).map((k) => (
                  <li key={k} className="flex gap-3 text-pretty text-muted-foreground">
                    <Check className="mt-1 size-4 shrink-0 text-success" strokeWidth={3} />
                    {t(`fairness.points.${k}`)}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={80} className="flex justify-center lg:justify-end">
              <FairnessReceipt />
            </Reveal>
          </div>
        </section>

        {/* Pain */}
        <section className={section}>
          <Reveal className="mb-10 max-w-3xl">
            <p className={eyebrow}>{t("pain.eyebrow")}</p>
            <h2 className={`${h2} mt-2`}>{t("pain.title")}</h2>
            <p className="mt-4 text-lg text-pretty text-muted-foreground">{t("pain.body")}</p>
          </Reveal>
          <div className="grid gap-6 lg:grid-cols-[1fr_1fr_0.9fr]">
            <Reveal className="rounded-2xl border bg-card p-6">
              <h3 className="mb-4 text-base font-semibold">{t("pain.before.title")}</h3>
              <ul className="flex flex-col gap-3">
                {(["one", "two", "three", "four"] as const).map((k) => (
                  <li key={k} className="flex gap-3 text-pretty text-muted-foreground">
                    <X className="mt-1 size-4 shrink-0 text-destructive" strokeWidth={3} />
                    {t(`pain.before.items.${k}`)}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal
              delay={80}
              className="rounded-2xl border border-primary/30 bg-card p-6 shadow-md"
            >
              <h3 className="mb-4 text-base font-semibold text-primary">{t("pain.after.title")}</h3>
              <ul className="flex flex-col gap-3">
                {(["one", "two", "three", "four"] as const).map((k) => (
                  <li key={k} className="flex gap-3 text-pretty">
                    <Check className="mt-1 size-4 shrink-0 text-success" strokeWidth={3} />
                    {t(`pain.after.items.${k}`)}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={160} className="hidden flex-col justify-center gap-2 lg:flex">
              <div aria-hidden className="flex flex-col gap-2 text-sm">
                {(
                  [
                    ["ben", "one", false],
                    ["chloe", "two", true],
                    ["anna", "three", false],
                    ["ben", "four", true],
                  ] as const
                ).map(([who, k, right], i) => (
                  <div key={i} className={right ? "self-end text-right" : "self-start"}>
                    <p className="mb-0.5 px-1 text-[11px] text-muted-foreground">
                      {t(`pain.chat.names.${who}`)}
                    </p>
                    <p
                      className={
                        right
                          ? "rounded-2xl rounded-br-sm bg-secondary px-3 py-2"
                          : "rounded-2xl rounded-bl-sm bg-muted px-3 py-2"
                      }
                    >
                      {t(`pain.chat.${k}`)}
                    </p>
                  </div>
                ))}
              </div>
            </Reveal>
          </div>
        </section>

        {/* Trust */}
        <section className="border-y bg-card/50">
          <div className={section}>
            <Reveal className="mb-10 max-w-2xl">
              <p className={eyebrow}>{t("trust.eyebrow")}</p>
              <h2 className={`${h2} mt-2`}>{t("trust.title")}</h2>
            </Reveal>
            <ul className="grid gap-6 md:grid-cols-3">
              {trust.map((item, i) => (
                <Reveal as="li" key={item.key} delay={i * 80} className="flex flex-col gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary-soft-foreground">
                    {item.icon}
                  </span>
                  <h3 className="text-lg font-semibold tracking-tight">
                    {t(`trust.items.${item.key}.title`)}
                  </h3>
                  <p className="text-pretty text-muted-foreground">
                    {t(`trust.items.${item.key}.body`)}
                  </p>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        {/* Who it's for */}
        <section className={section}>
          <Reveal className="max-w-2xl">
            <p className={eyebrow}>{t("who.eyebrow")}</p>
            <h2 className={`${h2} mt-2`}>{t("who.title")}</h2>
            <p className="mt-4 text-lg text-pretty text-muted-foreground">{t("who.body")}</p>
          </Reveal>
          <Reveal delay={80} as="div" className="mt-8">
            <ul className="flex flex-wrap gap-3">
              {who.map((w) => (
                <li key={w.key}>
                  <Chip variant="outline" size="lg" icon={w.icon} className="h-10 px-4 text-base">
                    {t(`who.chips.${w.key}`)}
                  </Chip>
                </li>
              ))}
            </ul>
          </Reveal>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-t bg-card/50">
          <div className={`${section} grid items-start gap-10 lg:grid-cols-[1fr_1.1fr]`}>
            <Reveal className="flex flex-col gap-4">
              <p className={eyebrow}>{t("pricing.eyebrow")}</p>
              <h2 className={h2}>{t("pricing.title")}</h2>
              <p className="text-lg text-muted-foreground">{t("pricing.body")}</p>
            </Reveal>
            <Reveal delay={80} className="flex flex-col gap-4">
              <div className="rounded-2xl border bg-card p-6 shadow-md sm:p-8">
                <h3 className="text-lg font-semibold">{t("pricing.card.name")}</h3>
                <p className="mt-2 flex items-baseline gap-2">
                  <span className="text-5xl font-semibold tracking-tight">
                    {t("pricing.card.price")}
                  </span>
                  <span className="text-muted-foreground">{t("pricing.card.per")}</span>
                </p>
                <ul className="mt-6 flex flex-col gap-3">
                  {(["one", "two", "three", "four", "five"] as const).map((k) => (
                    <li key={k} className="flex gap-3 text-pretty">
                      <Check className="mt-1 size-4 shrink-0 text-success" strokeWidth={3} />
                      {t(`pricing.card.features.${k}`)}
                    </li>
                  ))}
                </ul>
                <TrackedLink
                  className={cn(buttonVariants({ size: "lg" }), "mt-8 w-full")}
                  href="/new"
                  event="cta_click"
                  where="pricing"
                >
                  {t("pricing.card.cta")} <ArrowRight />
                </TrackedLink>
              </div>
              <div className="rounded-2xl border border-dashed bg-card/60 p-6">
                <h3 className="font-semibold">{t("pricing.soon.title")}</h3>
                <p className="mt-1 mb-4 text-sm text-pretty text-muted-foreground">
                  {t("pricing.soon.body")}
                </p>
                <WaitlistForm />
              </div>
            </Reveal>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className={section}>
          <Reveal className="mb-8 max-w-2xl">
            <p className={eyebrow}>{t("faq.eyebrow")}</p>
            <h2 className={`${h2} mt-2`}>{t("faq.title")}</h2>
          </Reveal>
          <Reveal className="faq max-w-3xl divide-y rounded-2xl border bg-card">
            {FAQ_KEYS.map((k) => (
              <details key={k} className="group px-5">
                <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-4 text-base font-medium">
                  {t(`faq.items.${k}.q`)}
                  <svg
                    aria-hidden
                    viewBox="0 0 16 16"
                    className="faq-chevron size-4 shrink-0 text-muted-foreground"
                  >
                    <path
                      d="m3 6 5 5 5-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </summary>
                <p className="pb-5 text-pretty text-muted-foreground">{t(`faq.items.${k}.a`)}</p>
              </details>
            ))}
          </Reveal>
        </section>

        {/* Final CTA */}
        <section className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6 sm:pb-28">
          <Reveal className="flex flex-col items-center gap-5 rounded-3xl bg-primary px-6 py-14 text-center text-primary-foreground sm:py-16">
            <h2 className="max-w-xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              {t("final.title")}
            </h2>
            <p className="max-w-lg text-lg text-pretty opacity-90">{t("final.body")}</p>
            <TrackedLink
              href="/new"
              event="cta_click"
              where="final"
              className={cn(
                buttonVariants({ size: "lg" }),
                "bg-primary-foreground text-primary hover:bg-primary-foreground/90",
              )}
            >
              {t("final.cta")} <ArrowRight />
            </TrackedLink>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
      <JsonLd data={softwareApplication} />
      <JsonLd data={faqPage} />
    </div>
  );
}
