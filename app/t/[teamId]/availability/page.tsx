import { Paintbrush } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StateSwatch } from "@/components/ui/availability-state";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { AVAILABILITY_STATES, type PaintState } from "@/lib/types";

// STUB. Owner: painter agent (see docs/SPEC.md, "Folder ownership").

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("availability");
  return { title: t("title") };
}

export default async function AvailabilityPage() {
  const t = await getTranslations();
  const states: PaintState[] = ["A", ...AVAILABILITY_STATES];
  return (
    <>
      <PageHeader title={t("availability.title")} subtitle={t("availability.subtitle")} />
      <ul className="mb-6 flex flex-wrap gap-x-6 gap-y-3" aria-label="Legend">
        {states.map((s) => (
          <li key={s} className="flex items-center gap-2 text-sm">
            <StateSwatch state={s} label={t(`states.${s}.label`)} />
            <span className="font-medium">{t(`states.${s}.label`)}</span>
            <span className="hidden text-muted-foreground sm:inline">
              {t(`states.${s}.description`)}
            </span>
          </li>
        ))}
      </ul>
      <EmptyState
        icon={<Paintbrush />}
        title={t("availability.emptyTitle")}
        description={t("availability.emptyBody")}
      />
    </>
  );
}
