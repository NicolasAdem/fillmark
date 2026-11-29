import { MessageSquareWarning } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { buildTimeline } from "@/lib/data/review";
import type { MemberSummary } from "@/lib/data/types";
import { loadReviews, loadVersions } from "./load";

/**
 * On every team page while the newest version is rejected and v2 hasn't been generated:
 * "Ben asked for changes: '...'. Adjust the rules or availability, then generate v2."
 * Renders nothing the rest of the time (and costs one cheap query).
 */
export async function ChangesBanner({
  teamId,
  members,
}: {
  teamId: string;
  members: Pick<MemberSummary, "id" | "name">[];
}) {
  const versions = await loadVersions(teamId);
  const latest = versions[0];
  if (!latest || latest.status !== "rejected") return null;

  const reviews = await loadReviews(teamId);
  const item = buildTimeline(versions, reviews, members)[0];
  const rejection = item?.rejection;
  if (!rejection) return null;

  const t = await getTranslations("review");
  const next = latest.version + 1;
  return (
    <section
      role="status"
      data-testid="changes-banner"
      className="mb-6 flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 sm:flex-row sm:items-center"
    >
      <MessageSquareWarning className="size-5 shrink-0 text-state-pn-ink" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-medium text-pretty">
          {t("banner.text", {
            name: rejection.name || t("formerMember"),
            comment: rejection.comment,
            next,
          })}
        </p>
        {rejection.reason ? (
          <p className="text-xs text-muted-foreground">
            {t("banner.reason", { reason: t(`reasons.${rejection.reason}`) })}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <Link href={`/t/${teamId}/rules`}>{t("banner.rules")}</Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link href={`/t/${teamId}/availability`}>{t("banner.availability")}</Link>
        </Button>
        <Button asChild size="sm">
          <Link href={`/t/${teamId}`}>{t("banner.generate", { next })}</Link>
        </Button>
      </div>
    </section>
  );
}
