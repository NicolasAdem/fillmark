"use client";

import { MessageSquareWarning } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { submitReviewAction } from "@/app/t/[teamId]/review/actions";
import type { ReviewErrorCode } from "@/app/t/[teamId]/review/flow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import {
  MAX_COMMENT_LENGTH,
  MIN_COMMENT_LENGTH,
  REVIEW_REASONS,
  type ReviewReason,
} from "@/lib/data/review";
import { cn } from "@/lib/utils";

type Mine = "pending" | "approve" | "changes";

const ERROR_KEY: Partial<Record<ReviewErrorCode, string>> = {
  comment_too_short: "tooShort",
  comment_too_long: "tooLong",
  reason_missing: "reasonMissing",
  schedule_closed: "closed",
  not_a_member: "notAMember",
  not_signed_in: "notAMember",
  demo_read_only: "demo",
};

/** A check that draws itself. Under reduced motion it just appears. */
function DrawnCheck() {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <motion.path
        d="M5 12.5l4.5 4.5L19 7.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
      />
    </motion.svg>
  );
}

/** The same two actions for everyone: approve in one tap, or request changes with a reason. */
export function DecisionPanel({
  teamId,
  teamName,
  mine: initial,
}: {
  teamId: string;
  teamName: string;
  mine: Mine;
}) {
  const t = useTranslations("review");
  const router = useRouter();
  const [mine, setMine] = React.useState<Mine>(initial);
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState<ReviewReason | null>(null);
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const trimmed = comment.trim();
  const valid = reason !== null && trimmed.length >= MIN_COMMENT_LENGTH;

  function describe(code: ReviewErrorCode): string {
    const key = ERROR_KEY[code] ?? "generic";
    return t(`errors.${key}` as "errors.generic", {
      min: MIN_COMMENT_LENGTH,
      max: MAX_COMMENT_LENGTH,
    });
  }

  async function approve() {
    if (busy || mine === "approve") return;
    setBusy(true);
    setError(null);
    const res = await submitReviewAction({ teamId, decision: "approve" });
    setBusy(false);
    if (!res.ok) {
      toast.error(describe(res.error));
      router.refresh();
      return;
    }
    setMine("approve");
    toast.success(t("toast.approved"));
    router.refresh();
  }

  async function requestChanges() {
    if (!valid || busy || !reason) return;
    setBusy(true);
    setError(null);
    const res = await submitReviewAction({ teamId, decision: "changes", reason, comment: trimmed });
    setBusy(false);
    if (!res.ok) {
      setError(describe(res.error));
      return;
    }
    setOpen(false);
    setMine("changes");
    toast.success(t("toast.changesSent", { team: teamName }));
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-4 p-5" data-testid="decision-panel" data-mine={mine}>
      <p className="text-sm text-pretty text-muted-foreground">{t(`yourDecision.${mine}`)}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          variant={mine === "approve" ? "soft" : "primary"}
          onClick={approve}
          loading={busy && !open}
          aria-pressed={mine === "approve"}
          className="min-w-40"
        >
          {mine === "approve" ? (
            <>
              <DrawnCheck />
              {t("approved")}
            </>
          ) : (
            t("approve")
          )}
        </Button>
        <Button size="lg" variant="outline" onClick={() => setOpen(true)}>
          <MessageSquareWarning aria-hidden />
          {t("requestChanges")}
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t("dialog.cancel")}>
          <DialogHeader>
            <DialogTitle>{t("dialog.title")}</DialogTitle>
            <DialogDescription>{t("dialog.description", { team: teamName })}</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void requestChanges();
            }}
          >
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{t("dialog.reasonLabel")}</legend>
              <div className="grid grid-cols-2 gap-2" role="radiogroup">
                {REVIEW_REASONS.map((r) => (
                  <label
                    key={r}
                    className={cn(
                      "relative flex min-h-10 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm font-medium transition-colors",
                      "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                      reason === r
                        ? "border-primary bg-primary-soft text-primary-soft-foreground"
                        : "bg-card hover:bg-accent",
                    )}
                  >
                    <input
                      type="radio"
                      name="reason"
                      value={r}
                      checked={reason === r}
                      onChange={() => setReason(r)}
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                    {t(`reasons.${r}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-1.5">
              <label htmlFor="review-comment" className="text-sm font-medium">
                {t("dialog.commentLabel")}
              </label>
              <textarea
                id="review-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={MAX_COMMENT_LENGTH}
                rows={4}
                placeholder={t("dialog.commentPlaceholder")}
                aria-describedby="review-comment-hint"
                className="w-full resize-y rounded-lg border bg-background px-3 py-2 text-base shadow-xs placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring"
              />
              <p
                id="review-comment-hint"
                className="flex justify-between gap-2 text-xs text-muted-foreground"
              >
                <span>{t("dialog.commentHint", { min: MIN_COMMENT_LENGTH })}</span>
                <span className="tabular">
                  {t("dialog.count", { count: trimmed.length, max: MAX_COMMENT_LENGTH })}
                </span>
              </p>
            </div>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                {t("dialog.cancel")}
              </Button>
              <Button type="submit" disabled={!valid} loading={busy}>
                {t("dialog.submit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
