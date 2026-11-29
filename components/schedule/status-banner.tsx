import { CircleCheckBig, Hourglass, MessageSquareWarning, OctagonAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReviewStatusEntry, VersionInfo, ViewPerson } from "./types";

export interface StatusBannerProps {
  teamId: string;
  version: VersionInfo;
  /** The version on screen is not the newest. */
  isOlder?: boolean;
  people: ViewPerson[];
  /** Everyone's answer on this version. Missing people count as "not yet". */
  reviews: ReviewStatusEntry[];
  /** Where the export menu goes once the schedule is approved. */
  exportSlot?: React.ReactNode;
  className?: string;
}

/**
 * Sits above every schedule page: is this draft waiting on people (with who has approved),
 * approved (with the export menu), sent back for changes, or impossible to approve?
 */
export function StatusBanner({
  teamId,
  version,
  isOlder,
  people,
  reviews,
  exportSlot,
  className,
}: StatusBannerProps) {
  const t = useTranslations("schedule.banner");
  const decisions = new Map(reviews.map((r) => [r.memberId, r.decision]));
  const approvedCount = people.filter((p) => decisions.get(p.id) === "approve").length;
  const askedChanges = people.filter((p) => decisions.get(p.id) === "changes");

  let tone: "primary" | "success" | "warning" | "danger" = "primary";
  let Icon = Hourglass;
  let title: string = t("draftTitle", { version: version.version });
  let body: string = t("draftBody", { done: approvedCount, total: people.length });
  let kind: "draft" | "approved" | "rejected" | "unreviewable" = "draft";

  if (!version.reviewable) {
    tone = "danger";
    Icon = OctagonAlert;
    kind = "unreviewable";
    title = t("unreviewableTitle", { version: version.version });
    body = t("unreviewableBody");
  } else if (version.status === "approved") {
    tone = "success";
    Icon = CircleCheckBig;
    kind = "approved";
    title = t("approvedTitle", { version: version.version });
    body = t("approvedBody");
  } else if (version.status === "rejected") {
    tone = "warning";
    Icon = MessageSquareWarning;
    kind = "rejected";
    title = t("rejectedTitle", { version: version.version });
    body = t("rejectedBody");
  }

  return (
    <section
      role="status"
      data-testid="status-banner"
      data-kind={kind}
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5",
        tone === "primary" && "border-primary/20 bg-primary-soft/60",
        tone === "success" && "border-success/30 bg-state-pw-soft",
        tone === "warning" && "border-warning/40 bg-state-pn-soft",
        tone === "danger" && "border-destructive/30 bg-state-u-soft",
        className,
      )}
    >
      <Icon
        className={cn(
          "size-6 shrink-0",
          tone === "primary" && "text-primary",
          tone === "success" && "text-success",
          tone === "warning" && "text-state-pn-ink",
          tone === "danger" && "text-destructive",
        )}
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="text-base font-semibold tracking-tight text-balance">{title}</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          {body}
          {kind === "rejected" && askedChanges.length > 0
            ? ` ${t("askedBy", { names: askedChanges.map((p) => p.name).join(", ") })}`
            : null}
          {isOlder ? ` ${t("older")}` : null}
        </p>
      </div>

      {kind === "draft" || kind === "rejected" ? (
        <ul className="flex flex-wrap items-center gap-1.5" aria-label={t("who")}>
          {people.map((p) => {
            const decision = decisions.get(p.id) ?? null;
            return (
              <li key={p.id} className="relative" data-decision={decision ?? "pending"}>
                <Avatar
                  person={p}
                  size="sm"
                  done={decision === "approve"}
                  className={cn(decision === null && "opacity-55")}
                />
                {decision === "changes" ? (
                  <span
                    aria-hidden
                    className="absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full bg-warning text-[9px] font-bold text-foreground ring-2 ring-background"
                  >
                    !
                  </span>
                ) : null}
                <span className="sr-only">
                  {t(`person.${decision ?? "pending"}`, { name: p.name })}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex shrink-0 items-center gap-2">
        {kind === "approved" ? exportSlot : null}
        {kind === "draft" ? (
          <Button asChild size="sm" variant="primary">
            <Link href={`/t/${teamId}/review`}>{t("review")}</Link>
          </Button>
        ) : null}
        {isOlder ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`/t/${teamId}/schedule`}>{t("latest")}</Link>
          </Button>
        ) : null}
      </div>
    </section>
  );
}
