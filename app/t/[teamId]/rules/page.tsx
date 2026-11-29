import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { HistoryNote } from "@/components/team/history-note";
import type { HolidayItem } from "@/components/team/rules/holidays-panel";
import { RulesEditor } from "@/components/team/rules/rules-editor";
import { PageHeader } from "@/components/ui/page-header";
import { getStore } from "@/lib/data/store";
import { getTeamShell } from "@/lib/data/team";
import { getPublicHolidays } from "@/lib/holidays";
import { defaultParams, RULE_TEMPLATES } from "@/lib/rules/registry";
import { RULE_TEMPLATE_IDS } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("rules");
  return { title: t("title") };
}

export const dynamic = "force-dynamic";

export default async function RulesPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const t = await getTranslations("rules");
  const shell = await getTeamShell(teamId);
  if (!shell) notFound();
  const { team, members } = shell;
  const store = getStore(teamId);

  let rules = await store.listRules(teamId);
  const missing = RULE_TEMPLATE_IDS.filter((id) => !rules.some((r) => r.template_id === id));
  if (missing.length) {
    // A team made before a template existed: give it the template's defaults.
    await store.insertRules(
      teamId,
      missing.map((id) => ({
        template_id: id,
        params:
          id === "C1"
            ? {
                weekday: team.coverage_weekday,
                weekend: team.coverage_weekend,
                holiday: team.coverage_holiday,
              }
            : defaultParams(id),
        enabled: RULE_TEMPLATES[id].defaultEnabled,
        hard: RULE_TEMPLATES[id].defaultHard,
      })),
    );
    rules = await store.listRules(teamId);
  }

  const [holidays, availability, coverageOverrides, activity] = await Promise.all([
    store.listHolidays(teamId),
    store.listAvailability(teamId),
    store.listCoverageOverrides(teamId),
    store.listActivity(teamId, 80),
  ]);

  // Holidays that aren't in the public calendar are the team's own: those can be removed.
  let publicDates = new Set<string>();
  try {
    publicDates = new Set(
      getPublicHolidays(team.year, team.country, team.region).map((h) => h.date),
    );
  } catch {
    publicDates = new Set(holidays.map((h) => h.date));
  }
  const items: HolidayItem[] = holidays.map((h) => ({
    date: h.date,
    name: h.name,
    enabled: h.enabled,
    custom: !publicDates.has(h.date),
  }));

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <HistoryNote team={team} />
      <RulesEditor
        team={team}
        members={members}
        rules={rules}
        holidays={items}
        coverageOverrides={coverageOverrides}
        availability={availability}
        activity={activity}
      />
    </>
  );
}
