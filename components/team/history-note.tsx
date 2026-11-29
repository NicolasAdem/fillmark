import { History } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { formatList } from "@/lib/i18n/format";
import type { TeamRow } from "@/lib/types";

/** "Last year, for fairness": public holidays each person worked the year before (v1.3). */
export function HistoryNote({ team }: { team: Pick<TeamRow, "history" | "country"> }) {
  const t = useTranslations("team.lifecycle");
  const prev = team.history?.previous;
  if (!prev) return null;
  const people = Object.values(prev.byEmail).sort((a, b) => a.name.localeCompare(b.name));
  if (!people.length) return null;
  const list = formatList(
    people.map((p) => t("historyItem", { name: p.name, count: p.holidays })),
    team.country,
  );
  return (
    <Card className="mb-6 flex gap-3 p-4" data-testid="history-note">
      <History className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-medium">{t("historyTitle")}</p>
        <p className="text-sm text-pretty text-muted-foreground">
          {t("historyBody", { year: prev.year, list })}
        </p>
      </div>
    </Card>
  );
}
