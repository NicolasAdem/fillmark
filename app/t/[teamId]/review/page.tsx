import { CircleCheckBig } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

// STUB. Owner: review agent (see docs/SPEC.md, "Folder ownership").

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("review");
  return { title: t("title") };
}

export default async function ReviewPage() {
  const t = await getTranslations("review");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <EmptyState icon={<CircleCheckBig />} title={t("emptyTitle")} description={t("emptyBody")} />
    </>
  );
}
