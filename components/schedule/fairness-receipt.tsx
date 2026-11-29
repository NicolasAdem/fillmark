import { CircleCheck, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import type { Assignments, FairnessResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { percent, preferenceRates, type PrefRates } from "./derive";
import { InitialsTag } from "./person";
import type { PrefMark, ViewPerson } from "./types";

/** Preferences read as "good" at this share honoured or better. */
export const PREFS_GOOD_PERCENT = 80;

export interface FairnessReceiptProps {
  fairness: FairnessResult[];
  people: ViewPerson[];
  assignments: Assignments;
  /** Painted Prefer / Prefer-not marks, per person (see `ScheduleModel.prefs`). */
  prefs: Record<string, Record<string, PrefMark>>;
  /** Shown in the receipt's header line. */
  version?: number;
  teamName?: string;
  year?: number;
  className?: string;
}

/**
 * The first thing anyone sees on a draft: every fairness rule, counted person by person,
 * then how many preferences were honoured. Server-renderable (no client state).
 */
export function FairnessReceipt({
  fairness,
  people,
  assignments,
  prefs,
  version,
  teamName,
  year,
  className,
}: FairnessReceiptProps) {
  const t = useTranslations("schedule.receipt");
  const format = useFormatter();
  const num = (n: number) => format.number(n, "oneDecimal");

  const team = preferenceRates(assignments, prefs);
  const teamPrefer = percent(team.prefer);
  const teamPreferNot = percent(team.preferNot);
  const prefsGood =
    (teamPrefer === null || teamPrefer >= PREFS_GOOD_PERCENT) &&
    (teamPreferNot === null || teamPreferNot >= PREFS_GOOD_PERCENT);

  return (
    <Card
      className={cn("overflow-hidden", className)}
      data-testid="fairness-receipt"
      aria-labelledby="receipt-title"
      role="region"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-dashed px-5 pt-5 pb-4">
        <h2 id="receipt-title" className="text-lg font-semibold tracking-tight">
          {t("title")}
        </h2>
        <p className="font-mono text-xs text-muted-foreground">
          {[teamName, year, version ? t("version", { version }) : null].filter(Boolean).join(" · ")}
        </p>
      </div>

      <ul className="flex flex-col divide-y divide-dashed divide-border">
        {fairness.length === 0 ? (
          <li className="px-5 py-4 text-sm text-muted-foreground">{t("noRules")}</li>
        ) : null}
        {fairness.map((row) => (
          <li
            key={row.ruleId}
            className="flex flex-col gap-2 px-5 py-3.5"
            data-testid="receipt-row"
            data-ok={row.ok}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <StatusIcon ok={row.ok} />
              <p className="min-w-0 text-sm font-medium">
                {row.label}
                <span className="text-muted-foreground">
                  {" · "}
                  {t("target", { target: num(row.target) })}
                </span>
              </p>
              <ul className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {people.map((p) => (
                  <li key={p.id} className="flex items-center gap-1.5 text-sm">
                    <InitialsTag person={p} />
                    <span className="text-muted-foreground">{p.name}</span>
                    <span className="tabular font-mono font-medium">{row.actual[p.id] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>
            {!row.ok && row.note ? (
              <p className="pl-8 text-sm text-pretty text-muted-foreground">{row.note}</p>
            ) : null}
          </li>
        ))}

        <li className="flex flex-col gap-2.5 px-5 py-3.5" data-testid="receipt-preferences">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <StatusIcon ok={prefsGood} />
            <p className="min-w-0 text-sm font-medium text-pretty">
              {preferencesSentence(t, teamPrefer, teamPreferNot)}
            </p>
          </div>
          {team.prefer.total + team.preferNot.total > 0 ? (
            <ul className="flex flex-wrap gap-x-5 gap-y-1.5 pl-8">
              {people.map((p) => {
                const r: PrefRates = preferenceRates(assignments, prefs, p.id);
                return (
                  <li key={p.id} className="flex items-center gap-1.5 text-sm">
                    <InitialsTag person={p} />
                    <span className="text-muted-foreground">{p.name}</span>
                    <span className="tabular font-mono text-xs">
                      {t("personPrefs", {
                        prefer: pctText(percent(r.prefer)),
                        preferNot: pctText(percent(r.preferNot)),
                      })}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </li>
      </ul>

      <p className="border-t border-dashed bg-muted/50 px-5 py-3 font-mono text-xs text-muted-foreground">
        {t("footer")}
      </p>
    </Card>
  );
}

const pctText = (p: number | null) => (p === null ? "–" : `${p}%`);

function preferencesSentence(
  t: ReturnType<typeof useTranslations<"schedule.receipt">>,
  prefer: number | null,
  preferNot: number | null,
): string {
  if (prefer !== null && preferNot !== null) return t("prefsBoth", { prefer, preferNot });
  if (prefer !== null) return t("prefsPrefer", { percent: prefer });
  if (preferNot !== null) return t("prefsPreferNot", { percent: preferNot });
  return t("prefsNone");
}

function StatusIcon({ ok }: { ok: boolean }) {
  const t = useTranslations("schedule.receipt");
  return ok ? (
    <span role="img" aria-label={t("fair")} className="flex size-5 shrink-0 text-success">
      <CircleCheck className="size-5" aria-hidden />
    </span>
  ) : (
    <span role="img" aria-label={t("uneven")} className="flex size-5 shrink-0 text-warning">
      <TriangleAlert className="size-5" aria-hidden />
    </span>
  );
}
