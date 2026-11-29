"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { applyPatchAction } from "@/app/t/[teamId]/actions";
import { cardFromConflict, type ConflictCard } from "@/lib/data/fixes";
import type { MemberSummary } from "@/lib/data/types";
import type { BrokenRule, Conflict } from "@/lib/types";
import { ConflictCards } from "@/components/team/conflict-cards";
import { GenerateFlow } from "@/components/team/generate-flow";
import { toast } from "@/components/ui/toast";

export interface ConflictPanelProps {
  teamId: string;
  country: string;
  meId: string | null;
  members: MemberSummary[];
  conflicts: Conflict[];
  brokenRules: BrokenRule[];
  /** The version a regenerate creates. */
  nextVersion?: number;
  className?: string;
}

/**
 * Why a version couldn't be approved: the solver's conflict cards with one-click fixes
 * (the same cards the generate flow shows), then a button to generate again once a fix is in.
 * Rules the solver had to bend are listed underneath, so the red days in the ribbon are explained.
 */
export function ConflictPanel({
  teamId,
  country,
  meId,
  members,
  conflicts,
  brokenRules,
  nextVersion,
  className,
}: ConflictPanelProps) {
  const t = useTranslations("schedule.conflicts");
  const te = useTranslations("team");
  const router = useRouter();
  const [applying, setApplying] = React.useState<string | null>(null);
  const [applied, setApplied] = React.useState<ReadonlySet<string>>(new Set());

  const cards = React.useMemo<ConflictCard[]>(
    () => conflicts.map(cardFromConflict).filter((c) => !applied.has(c.id)),
    [conflicts, applied],
  );
  const bent = React.useMemo<ConflictCard[]>(
    () =>
      brokenRules.map((b, i) => ({
        id: `broken-${b.ruleId}-${i}`,
        text: b.message,
        dates: b.dates,
        fixes: [],
      })),
    [brokenRules],
  );

  const apply = async (card: ConflictCard, fixIndex: number) => {
    const fix = card.fixes[fixIndex];
    if (!fix) return;
    setApplying(`${card.id}:${fixIndex}`);
    const res = await applyPatchAction({ teamId, patch: fix.patch });
    setApplying(null);
    if (!res.ok) {
      toast.error(te(`errors.${res.error}`));
      return;
    }
    toast(t("fixApplied"));
    setApplied((cur) => new Set(cur).add(card.id));
    router.refresh();
  };

  if (cards.length === 0 && bent.length === 0 && applied.size === 0) return null;

  return (
    <section aria-labelledby="conflicts-title" data-testid="conflict-panel" className={className}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="conflicts-title" className="text-lg font-semibold tracking-tight">
            {t("title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
        </div>

        {cards.length > 0 ? (
          <ConflictCards
            cards={cards}
            country={country}
            meId={meId}
            applying={applying}
            onApply={(card, i) => void apply(card, i)}
          />
        ) : null}

        {bent.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t("bentTitle")}</h3>
            <ConflictCards
              cards={bent}
              country={country}
              meId={meId}
              applying={null}
              onApply={() => undefined}
            />
          </div>
        ) : null}

        {applied.size > 0 ? (
          <div
            className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/20 bg-primary-soft/60 p-4"
            data-testid="regenerate-offer"
          >
            <p className="min-w-0 flex-1 text-sm">
              {t("readyToRegenerate", { count: applied.size })}
            </p>
            <GenerateFlow
              teamId={teamId}
              members={members}
              allDone={members.every((m) => m.submitted_at)}
              nextVersion={nextVersion}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
