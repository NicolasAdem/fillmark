"use client";

import { TriangleAlert, Wand2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { parseISODate } from "@/lib/dates";
import { canApply } from "@/lib/data/patch";
import type { ConflictCard, ConflictCardFix } from "@/lib/data/fixes";
import { formatValues, renderFix, type SolverT } from "@/lib/solver/issues";

/** Words for a conflict card: precheck cards carry a message key + values, solver ones text. */
export function useConflictMessage(country?: string | null) {
  const t = useTranslations("team.generate");
  const ts = useTranslations("solver");
  const format = useFormatter();
  return (card: ConflictCard): string => {
    if (card.text) return card.text;
    const values = { ...(card.values ?? {}) } as Record<string, string | number>;
    if (card.group) {
      return t("groups.notEnoughPeople", {
        count: card.group.count,
        available: Number(values.available ?? 0),
        required: Number(values.required ?? 0),
        date:
          typeof values.date === "string"
            ? format.dateTime(parseISODate(values.date), "short")
            : "",
      });
    }
    if (!card.code) return "";
    const st = ts as unknown as SolverT;
    return st(`conflicts.${card.code}`, formatValues(values, st, country));
  };
}

/** Label for one fix button. */
export function useFixLabel(country?: string | null) {
  const t = useTranslations("team.generate");
  const ts = useTranslations("solver");
  const format = useFormatter();
  return (fix: ConflictCardFix): string => {
    if (fix.label) return fix.label;
    if (fix.issueFix) return renderFix(fix.issueFix, ts as unknown as SolverT, country).label;
    return t("fixes.lowerCoverage", {
      required: Number(fix.values?.required ?? 0),
      kinds: format.list(
        String(fix.values?.categories ?? "weekday")
          .split(",")
          .map((c) => t(`categories.${c as "weekday" | "weekend" | "holiday"}`)),
      ),
    });
  };
}

/** Conflict explanations with one-click fixes. Used by the generate flow. */
export function ConflictCards({
  cards,
  meId,
  applying,
  onApply,
  country,
}: {
  cards: ConflictCard[];
  country?: string | null;
  meId: string | null;
  /** `${cardId}:${fixIndex}` currently being applied. */
  applying: string | null;
  onApply: (card: ConflictCard, fixIndex: number) => void;
}) {
  const t = useTranslations("team.generate");
  const message = useConflictMessage(country);
  const fixLabel = useFixLabel(country);

  return (
    <ul className="flex flex-col gap-3" data-testid="conflict-cards">
      {cards.map((card) => (
        <li key={card.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs">
          <p className="flex items-start gap-2.5 text-sm text-pretty">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            {message(card)}
          </p>
          {card.fixes.length ? (
            <div className="flex flex-wrap gap-2">
              {card.fixes.map((fix, i) => {
                const key = `${card.id}:${i}`;
                const allowed = canApply(fix.patch, meId);
                const label = fixLabel(fix);
                return (
                  <Button
                    key={key}
                    size="sm"
                    variant="soft"
                    disabled={!allowed || (applying !== null && applying !== key)}
                    loading={applying === key}
                    title={allowed ? undefined : t("fixes.onlyThemselves")}
                    onClick={() => onApply(card, i)}
                  >
                    <Wand2 aria-hidden /> {label}
                  </Button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{t("noFix")}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
