"use client";

import { BellRing, Check, Paintbrush } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useNow, useTranslations } from "next-intl";
import * as React from "react";
import { nudgeAction } from "@/app/t/[teamId]/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { teamInitials } from "@/lib/brand";
import { memberStatus, nudgeAvailableAt, progressStage, waitParts } from "@/lib/data/progress";
import type { MemberSummary } from "@/lib/data/types";
import { GenerateFlow } from "./generate-flow";
import { ProgressRing } from "./progress-ring";
import { RelativeTime } from "./relative-time";

const REFRESH_MS = 20_000;

export interface HomeworkTrackerProps {
  teamId: string;
  members: MemberSummary[];
  meId: string | null;
  /** member id -> ISO time of their last activity. */
  lastActive: Record<string, string>;
  /** member id -> ISO time they were last nudged (within the last day). */
  nudgedAt: Record<string, string>;
  /** A schedule exists but couldn't satisfy every rule. */
  unreviewable?: { version: number } | null;
  /** The version the generate button creates (latest version + 1). */
  nextVersion?: number;
}

export function HomeworkTracker({
  teamId,
  members,
  meId,
  lastActive,
  nudgedAt: serverNudges,
  unreviewable,
  nextVersion = 1,
}: HomeworkTrackerProps) {
  const t = useTranslations("home");
  const router = useRouter();
  const format = useFormatter();
  const [localNudges, setNudges] = React.useState<Record<string, string>>({});
  const nudges = { ...serverNudges, ...localNudges };
  const [pending, setPending] = React.useState<string | null>(null);
  const now = useNow({ updateInterval: 30_000 }).getTime();

  // Keep the page fresh without sockets: refresh when the tab is visible, and on focus.
  React.useEffect(() => {
    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    const onFocus = () => router.refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener("focus", onFocus);
    };
  }, [router]);

  const total = members.length;
  const done = members.filter((m) => m.submitted_at).length;
  const stage = progressStage(done, total);
  const initials = teamInitials(members.map((m) => m.name));

  const nudge = async (m: MemberSummary) => {
    setPending(m.id);
    const res = await nudgeAction({ teamId, memberId: m.id });
    setPending(null);
    if (res.ok) {
      setNudges((n) => ({ ...n, [m.id]: new Date().toISOString() }));
      toast.success(t("nudge.sent", { name: m.name }));
    } else if (res.error === "too_soon") {
      setNudges((n) => ({
        ...n,
        [m.id]: new Date(Number(res.detail) - 24 * 3600_000).toISOString(),
      }));
      toast(t("nudge.tooSoon", { name: m.name }));
    } else {
      toast.error(t("nudge.failed", { name: m.name }));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col items-center gap-6 p-6 sm:flex-row sm:p-8">
        <ProgressRing done={done} total={total} label={t("progress.label", { done, total })} />
        <div className="flex min-w-0 flex-1 flex-col gap-2 text-center sm:text-left">
          <p className="text-sm font-medium text-muted-foreground">
            {t("progress.count", { done, total })}
          </p>
          <h2 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">
            {t(`progress.lines.${stage}`)}
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">
            {t(`progress.hints.${stage}`)}
          </p>
        </div>
        <GenerateFlow
          teamId={teamId}
          members={members}
          allDone={total > 0 && done === total}
          className="w-full sm:w-auto"
          nextVersion={nextVersion}
        />
      </Card>

      {unreviewable ? (
        <p
          role="status"
          className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-pretty"
        >
          {t("unreviewable", { version: unreviewable.version })}
        </p>
      ) : null}

      <Card>
        <ul className="divide-y divide-hairline" aria-label={t("tracker.label")}>
          {members.map((m, i) => {
            const status = memberStatus(m);
            const isMe = m.id === meId;
            const last = lastActive[m.id] ?? m.submitted_at ?? m.joined_at;
            const availableAt = nudgeAvailableAt(nudges[m.id], now);
            const wait = availableAt ? waitParts(availableAt - now) : null;
            return (
              <li
                key={m.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5"
              >
                <Avatar
                  person={{ id: m.id, name: m.name, color: m.color, initials: initials[i] }}
                  done={status === "done"}
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-medium">
                    {m.name}
                    {isMe ? (
                      <span className="ml-1.5 text-muted-foreground">({t("tracker.you")})</span>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <span data-testid={`status-${m.name}`}>{t(`tracker.status.${status}`)}</span>
                    {last ? (
                      <>
                        <span aria-hidden>·</span>
                        <span className="text-xs">
                          {t("tracker.lastActive")}{" "}
                          <RelativeTime
                            at={last}
                            fallback={format.dateTime(new Date(last), "short")}
                          />
                        </span>
                      </>
                    ) : null}
                  </span>
                </div>
                {status === "done" ? (
                  <Check className="size-5 text-success" aria-hidden />
                ) : isMe ? (
                  <Button asChild size="sm" variant="soft">
                    <Link href={`/t/${teamId}/availability`}>
                      <Paintbrush aria-hidden /> {t("tracker.paintMine")}
                    </Link>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!wait}
                    loading={pending === m.id}
                    onClick={() => void nudge(m)}
                    aria-label={t("nudge.aria", { name: m.name })}
                  >
                    <BellRing aria-hidden />
                    {wait ? t("nudge.again", wait) : t("nudge.button")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
