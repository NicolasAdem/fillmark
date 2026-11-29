import { Paintbrush } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Painter } from "@/components/painter/painter";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { loadPainterData } from "./data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("availability");
  return { title: t("title") };
}

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AvailabilityPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ teamId }, query] = await Promise.all([params, searchParams]);
  const data = await loadPainterData(teamId, {
    as: first(query.as),
    blank: first(query.blank) === "1",
    locked: first(query.locked) === "1",
  });
  if (!data) notFound();

  if (!data.me) {
    const t = await getTranslations();
    return (
      <>
        <PageHeader title={t("availability.title")} subtitle={t("availability.subtitle")} />
        <EmptyState
          icon={<Paintbrush />}
          title={t("painter.signedOut.title")}
          description={t("painter.signedOut.body")}
        />
      </>
    );
  }

  const today = first(query.today);
  return (
    <Painter
      // A different person (demo ?as=) is a different canvas.
      key={data.me.id}
      teamId={data.team.id}
      year={data.team.year}
      country={data.team.country}
      weekStart={data.team.week_start}
      holidays={data.holidays}
      preferNotCap={data.preferNotCap}
      me={{ id: data.me.id, name: data.me.name, submittedAt: data.me.submitted_at }}
      others={data.others}
      initialMarks={data.marks}
      locked={data.locked}
      demo={data.demo}
      todayOverride={data.demo && today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : undefined}
    />
  );
}
