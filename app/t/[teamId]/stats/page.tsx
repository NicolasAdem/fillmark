import { ChartColumn } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

// STUB. Owner: views agent (see docs/SPEC.md, "Folder ownership").

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("stats");
  return { title: t("title") };
}

export default async function StatsPage() {
  const t = await getTranslations("stats");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <EmptyState icon={<ChartColumn />} title={t("emptyTitle")} description={t("emptyBody")} />
    </>
  );
}
