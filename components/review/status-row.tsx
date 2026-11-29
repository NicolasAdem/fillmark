"use client";

import { BellRing, Check, Clock, MessageSquareWarning } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { nudgeReviewerAction } from "@/app/t/[teamId]/review/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { NUDGE_COOLDOWN_MS, waitParts } from "@/lib/data/progress";
import { joinNames, type ReviewState } from "@/lib/data/review";
import type { PersonColor } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface StatusPerson {
  id: string;
  name: string;
  initials: string;
  color: PersonColor;
  state: ReviewState;
  /** When this person can be nudged again (epoch ms), if they were nudged within 24 h. */
  nudgeNextAt: number | null;
}

const STATE_ICON = { approved: Check, changes: MessageSquareWarning, pending: Clock } as const;
const STATE_BADGE = {
  approved: "bg-success text-white",
  changes: "bg-warning text-foreground",
  pending: "bg-muted text-muted-foreground",
} as const;

/** Everyone's avatar with their state, one line of summary, and a nudge for the pending. */
export function StatusRow({
  teamId,
  meId,
  people,
  serverNow,
  canNudge,
}: {
  teamId: string;
  meId: string | null;
  people: StatusPerson[];
  /** Server clock at render time: keeps the first paint identical on server and client. */
  serverNow: number;
  canNudge: boolean;
}) {
  const t = useTranslations("review.status");
  const tn = useTranslations("review.nudge");
  const router = useRouter();
  // "Now" only moves when the server tells us (page render, or a nudge we just sent), so the
  // first paint matches on server and client and render stays pure.
  const [localNow, setLocalNow] = React.useState(0);
  const now = Math.max(serverNow, localNow);
  const [nextAt, setNextAt] = React.useState<Record<string, number>>({});
  const [busy, setBusy] = React.useState<string | null>(null);

  const approved = people.filter((p) => p.state === "approved").length;
  const pending = people.filter((p) => p.state === "pending");
  const asked = people.filter((p) => p.state === "changes");
  const parts = [t("progress", { approved, total: people.length })];
  if (asked.length) {
    parts.push(t("changesNames", { names: joinNames(asked.map((p) => p.name)) }));
  } else if (pending.length) {
    parts.push(
      t("pendingNames", { names: joinNames(pending.map((p) => p.name)), count: pending.length }),
    );
  } else if (people.length) {
    parts.push(t("everyone"));
  }

  async function nudge(p: StatusPerson) {
    setBusy(p.id);
    const res = await nudgeReviewerAction({ teamId, memberId: p.id });
    setBusy(null);
    if (res.ok) {
      setNextAt((s) => ({ ...s, [p.id]: res.data.nextAt }));
      setLocalNow(res.data.nextAt - NUDGE_COOLDOWN_MS);
      toast.success(tn("sent", { name: p.name }));
      router.refresh();
    } else if (res.error === "too_soon" && res.detail) {
      setNextAt((s) => ({ ...s, [p.id]: Number(res.detail) }));
      router.refresh();
    } else {
      toast.error(tn("failed"));
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5" data-testid="review-status">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-lg font-semibold tracking-tight">{t("title")}</h2>
        <p className="text-sm text-muted-foreground" data-testid="review-status-line">
          {parts.join(" · ")}
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {people.map((p) => {
          const Icon = STATE_ICON[p.state];
          const until = nextAt[p.id] ?? p.nudgeNextAt;
          const waiting = until !== undefined && until !== null && until > now;
          const wait = waiting ? waitParts(until - now) : null;
          const showNudge = canNudge && p.state === "pending" && p.id !== meId;
          return (
            <li
              key={p.id}
              data-testid={`review-person-${p.name}`}
              data-state={p.state}
              className="flex items-center gap-3 rounded-lg border bg-card p-3"
            >
              <span className="relative inline-flex">
                <Avatar person={{ name: p.name, color: p.color, initials: p.initials }} />
                <span
                  aria-hidden
                  className={cn(
                    "absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full ring-2 ring-card",
                    STATE_BADGE[p.state],
                  )}
                >
                  <Icon className="size-2.5" strokeWidth={3} />
                </span>
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">
                  {p.id === meId ? t("you", { name: p.name }) : p.name}
                </span>
                <span className="text-xs text-muted-foreground">{t(p.state)}</span>
              </div>
              {showNudge ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={waiting}
                  loading={busy === p.id}
                  aria-label={tn("label", { name: p.name })}
                  onClick={() => nudge(p)}
                >
                  <BellRing aria-hidden />
                  {wait
                    ? wait.hours > 0
                      ? tn("wait", wait)
                      : tn("waitShort", { minutes: wait.minutes })
                    : tn("button")}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
