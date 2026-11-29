"use client";

import { TriangleAlert, Wand2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { parseISODate } from "@/lib/dates";
import { canApply } from "@/lib/data/patch";
import type { ConflictCard } from "@/lib/data/fixes";

/** Words for a conflict card: precheck cards carry a message key + values, solver ones text. */
export function useConflictMessage() {
  const t = useTranslations("team.generate");
  const ts = useTranslations("solver.conflicts");
  const format = useFormatter();
  return (card: ConflictCard): string => {
    if (card.text) return card.text;
    const values = { ...(card.values ?? {}) } as Record<string, string | number>;
    if (typeof values.date === "string") {
      values.date = format.dateTime(parseISODate(values.date), "short");
    }
    if (card.code === "notEnoughPeople" && card.dates.length > 1) {
      return t("groups.notEnoughPeople", {
        count: card.dates.length,
        available: Number(values.available ?? 0),
        required: Number(values.required ?? 0),
        date: values.date ?? "",
      });
    }
    return card.code ? ts(card.code, values as never) : "";
  };
}

/** Conflict explanations with one-click fixes. Used by the generate flow. */
export function ConflictCards({
  cards,
  meId,
  applying,
  onApply,
}: {
  cards: ConflictCard[];
  meId: string | null;
  /** `${cardId}:${fixIndex}` currently being applied. */
  applying: string | null;
  onApply: (card: ConflictCard, fixIndex: number) => void;
}) {
  const t = useTranslations("team.generate");
  const format = useFormatter();
  const message = useConflictMessage();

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
                const label =
                  fix.label ??
                  (fix.kind === "dropHoliday"
                    ? t("fixes.dropHoliday", { name: String(fix.values?.name ?? "") })
                    : t("fixes.lowerCoverage", {
                        required: Number(fix.values?.required ?? 0),
                        kinds: format.list(
                          String(fix.values?.categories ?? "weekday")
                            .split(",")
                            .map((c) => t(`categories.${c as "weekday" | "weekend" | "holiday"}`)),
                        ),
                      }));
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
