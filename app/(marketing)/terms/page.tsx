import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalPage } from "../_components/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("marketing.legal.terms");
  return {
    title: t("title"),
    description: t("meta"),
    alternates: { canonical: "/terms" },
    robots: { index: true, follow: true },
  };
}

export default function TermsPage() {
  return <LegalPage doc="terms" />;
}
