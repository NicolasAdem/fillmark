"use client";

import { CalendarCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import {
  applyPatchAction,
  prepareGenerateAction,
  saveScheduleAction,
} from "@/app/t/[teamId]/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { todayISO } from "@/lib/dates";
import { cardFromConflict, cardsFromIssues, type ConflictCard } from "@/lib/data/fixes";
import { buildGenerateRequest, isReviewable, toScheduleRecord } from "@/lib/data/generate";
import { blocking, safePrecheck } from "@/lib/data/precheck";
import { unfinished } from "@/lib/data/progress";
import type { MemberSummary } from "@/lib/data/types";
import { requestSolve, SolveError } from "@/lib/solve-client";
import type { SolveRequest, SolveResponse } from "@/lib/types";
import { ConflictCards } from "./conflict-cards";
import { GeneratingOverlay, STAGES } from "./generating-overlay";

/** The loading screen stays up at least this long so the result feels considered. */
export const MIN_GENERATE_MS = 1600;

type Phase =
  | { name: "idle" }
  | { name: "confirm" }
  | { name: "checking" }
  | {
      name: "conflicts";
      cards: ConflictCard[];
      meId: string | null;
      country: string;
      unreviewable?: number;
    }
  | { name: "solving" };

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * One solve per team per few seconds (the route says how long with 429 rate_limited).
 * Applying a fix re-runs straight away, so wait out the window once instead of failing.
 */
async function solveWithRetry(req: SolveRequest, teamId: string): Promise<SolveResponse> {
  try {
    return await requestSolve(req, { teamId });
  } catch (err) {
    if (!(err instanceof SolveError) || err.body.error !== "rate_limited") throw err;
    await wait(Math.min(err.body.retryAfterMs ?? 5_000, 20_000) + 250);
    return requestSolve(req, { teamId });
  }
}

export function GenerateFlow({
  teamId,
  members,
  allDone,
  className,
  compact = false,
  nextVersion = 1,
}: {
  teamId: string;
  members: MemberSummary[];
  allDone: boolean;
  className?: string;
  /** A smaller button, for next to a schedule that already exists. */
  compact?: boolean;
  /** The version this press creates: "Generate v2" once a v1 exists. */
  nextVersion?: number;
}) {
  const t = useTranslations("team.generate");
  const te = useTranslations("team");
  const tc = useTranslations("common");
  const format = useFormatter();
  const router = useRouter();
  const [phase, setPhase] = React.useState<Phase>({ name: "idle" });
  const [stage, setStage] = React.useState(0);
  const [applying, setApplying] = React.useState<string | null>(null);
  const startedAt = React.useRef(0);

  const pendingNames = unfinished(members).map((m) => m.name);

  // Walk the four stages across the minimum duration; the last one waits for the solver.
  React.useEffect(() => {
    if (phase.name !== "solving") return;
    const id = window.setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      setStage(
        Math.min(STAGES.length - 1, Math.floor(elapsed / (MIN_GENERATE_MS / STAGES.length))),
      );
    }, 100);
    return () => window.clearInterval(id);
  }, [phase.name]);

  const run = React.useCallback(async () => {
    setPhase({ name: "checking" });
    const prep = await prepareGenerateAction(teamId);
    if (!prep.ok) {
      toast.error(te(`errors.${prep.error}`));
      setPhase({ name: "idle" });
      return;
    }
    const snapshot = prep.data;
    const req = buildGenerateRequest(snapshot, todayISO());

    // Instant feasibility check: explain the problem before spending a solve on it.
    const blockers = blocking(safePrecheck(req));
    if (blockers.length) {
      setPhase({
        name: "conflicts",
        cards: cardsFromIssues(blockers, req),
        meId: snapshot.meId,
        country: snapshot.team.country,
      });
      return;
    }

    startedAt.current = Date.now();
    setStage(0);
    setPhase({ name: "solving" });
    try {
      const [res] = await Promise.all([solveWithRetry(req, teamId), wait(MIN_GENERATE_MS)]);
      const saved = await saveScheduleAction({
        teamId,
        record: toScheduleRecord(req, res, snapshot),
      });
      if (!saved.ok) throw new Error(saved.error);
      if (isReviewable(res.status) && saved.data.reviewable) {
        toast.success(t("ready", { version: saved.data.version }));
        router.push(`/t/${teamId}/schedule`);
        router.refresh();
        return;
      }
      // Saved, but unreviewable: say why and offer the fixes.
      setPhase({
        name: "conflicts",
        cards: res.conflicts.length
          ? res.conflicts.map(cardFromConflict)
          : (res.brokenRules ?? []).map((b, i) => ({
              id: `${b.ruleId}-${i}`,
              text: b.message,
              dates: b.dates,
              fixes: [],
            })),
        meId: snapshot.meId,
        country: snapshot.team.country,
        unreviewable: saved.data.version,
      });
      router.refresh();
    } catch (err) {
      console.error("[generate]", err);
      toast.error(t("failed"));
      setPhase({ name: "idle" });
    }
  }, [teamId, router, t, te]);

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
    await run(); // re-check with the fix in place
  };

  const open = () => (allDone ? void run() : setPhase({ name: "confirm" }));

  return (
    <>
      <Button
        size={compact ? "md" : "lg"}
        variant={allDone && !compact ? "primary" : "outline"}
        className={className}
        loading={phase.name === "checking"}
        onClick={open}
      >
        <CalendarCheck aria-hidden />{" "}
        {nextVersion > 1 ? t("buttonNext", { version: nextVersion }) : t("button")}
      </Button>

      <Dialog
        open={phase.name === "confirm"}
        onOpenChange={(o) => !o && setPhase({ name: "idle" })}
      >
        <DialogContent closeLabel={tc("close")}>
          <DialogHeader>
            <DialogTitle>
              {t("confirmTitle", { count: pendingNames.length, names: format.list(pendingNames) })}
            </DialogTitle>
            <DialogDescription>{t("confirmBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPhase({ name: "idle" })}>
              {t("wait")}
            </Button>
            <Button onClick={() => void run()}>{t("anyway")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={phase.name === "conflicts"}
        onOpenChange={(o) => !o && !applying && setPhase({ name: "idle" })}
      >
        <DialogContent closeLabel={tc("close")} className="max-h-[85dvh] max-w-xl overflow-y-auto">
          {phase.name === "conflicts" ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {phase.unreviewable
                    ? t("unreviewableTitle", { version: phase.unreviewable })
                    : t("conflictsTitle")}
                </DialogTitle>
                <DialogDescription>
                  {phase.unreviewable ? t("unreviewableBody") : t("conflictsBody")}
                </DialogDescription>
              </DialogHeader>
              <ConflictCards
                cards={phase.cards}
                country={phase.country}
                meId={phase.meId}
                applying={applying}
                onApply={(card, i) => void apply(card, i)}
              />
              <DialogFooter>
                <Button variant="ghost" onClick={() => setPhase({ name: "idle" })}>
                  {tc("close")}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {phase.name === "solving" ? <GeneratingOverlay stage={stage} /> : null}
    </>
  );
}
