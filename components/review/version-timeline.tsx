import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import { useTranslations } from "next-intl";
import { Chip } from "@/components/ui/chip";
import { joinNames, type TimelineItem } from "@/lib/data/review";
import { cn } from "@/lib/utils";

const ICONS = { draft: CircleDashed, rejected: CircleX, approved: CircleCheck } as const;
const TONES = {
  draft: "text-muted-foreground",
  rejected: "text-destructive",
  approved: "text-success",
} as const;
const VARIANTS = { draft: "neutral", rejected: "danger", approved: "success" } as const;

/** v1 rejected by Ben (reason, comment), v2 draft waiting on Chloe, … newest first. */
export function VersionTimeline({ items }: { items: TimelineItem[] }) {
  const t = useTranslations("review.timeline");
  const tr = useTranslations("review");
  if (!items.length) return null;
  return (
    <section aria-labelledby="timeline-title" className="flex flex-col gap-3">
      <h2 id="timeline-title" className="text-lg font-semibold tracking-tight">
        {t("title")}
      </h2>
      <ol className="flex flex-col" data-testid="version-timeline">
        {items.map((item, i) => {
          const Icon = ICONS[item.status];
          return (
            <li key={item.scheduleId} className="relative flex gap-3 pb-5 last:pb-0">
              {i < items.length - 1 ? (
                <span aria-hidden className="absolute top-6 bottom-0 left-[11px] w-px bg-border" />
              ) : null}
              <Icon
                className={cn(
                  "relative z-10 mt-0.5 size-6 shrink-0 bg-background",
                  TONES[item.status],
                )}
                aria-hidden
              />
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">
                    {t("version", { version: item.version })}
                  </span>
                  <Chip variant={VARIANTS[item.status]}>{t(item.status)}</Chip>
                </div>
                {item.status === "rejected" && item.rejection ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {t("rejectedBy", {
                        name: item.rejection.name || tr("formerMember"),
                        reason: item.rejection.reason
                          ? tr(`reasons.${item.rejection.reason}`)
                          : tr("reasons.other"),
                      })}
                    </p>
                    <blockquote className="border-l-2 pl-3 text-sm text-pretty whitespace-pre-wrap">
                      {t("rejectedComment", { comment: item.rejection.comment })}
                    </blockquote>
                  </>
                ) : null}
                {item.status === "draft" ? (
                  <p className="text-sm text-muted-foreground">
                    {item.waitingOn.length
                      ? t("draftWaiting", { names: joinNames(item.waitingOn) })
                      : t("draftAllIn")}
                  </p>
                ) : null}
                {item.status === "approved" ? (
                  <p className="text-sm text-muted-foreground">{t("approvedBy")}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
