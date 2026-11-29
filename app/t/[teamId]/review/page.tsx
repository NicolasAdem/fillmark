import { CircleCheckBig } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Celebration, SummaryCard } from "@/components/review/celebration";
import { DecisionPanel } from "@/components/review/decision-panel";
import { loadReviews, loadVersions } from "@/components/review/load";
import {
  ReviewExport,
  ReviewFairness,
  ReviewMyShifts,
  ReviewWhatChanged,
} from "@/components/review/slots";
import { StatusRow, type StatusPerson } from "@/components/review/status-row";
import { VersionTimeline } from "@/components/review/version-timeline";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { teamInitials } from "@/lib/brand";
import { isReviewable } from "@/lib/data/generate";
import {
  buildTimeline,
  celebrationSummary,
  reviewNudgeState,
  tallyReviews,
} from "@/lib/data/review";
import { getStore } from "@/lib/data/store";
import { getTeamShell } from "@/lib/data/team";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("review");
  return { title: t("title") };
}

export const dynamic = "force-dynamic";

export default async function ReviewPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const t = await getTranslations("review");
  const shell = await getTeamShell(teamId);
  if (!shell) notFound();
  const { team, members, me } = shell;
  const store = getStore(teamId);

  const [versions, reviews, schedule, availability] = await Promise.all([
    loadVersions(teamId),
    loadReviews(teamId),
    store.latestSchedule(teamId),
    store.listAvailability(teamId),
  ]);

  // Nothing generated yet, or the newest attempt couldn't be solved: nothing to sign off.
  if (!schedule || !isReviewable(schedule.rules_snapshot.solveStatus)) {
    return (
      <>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<CircleCheckBig />}
          title={t("emptyTitle")}
          description={t("emptyBody")}
          action={
            <Button asChild variant="outline">
              <Link href={`/t/${teamId}`}>{t("emptyCta")}</Link>
            </Button>
          }
        />
      </>
    );
  }

  const timeline = buildTimeline(versions, reviews, members);
  // Versions are newest first: the one before this, for "what changed".
  const previous = versions.find((v) => v.version < schedule.version) ?? null;
  const slotProps = { team, members, me, schedule, previous, availability };
  const mine = reviews.find((r) => r.schedule_id === schedule.id && r.member_id === me?.id);

  /* ------------------------------ approved ------------------------------ */
  if (schedule.status === "approved") {
    const people = members.map((m) => ({ id: m.id, name: m.name, color: m.color }));
    const summary = celebrationSummary(people, schedule.stats);
    return (
      <>
        <PageHeader
          title={t("approvedPage.title")}
          subtitle={t("approvedPage.body", { version: schedule.version })}
          actions={
            <Celebration
              scheduleId={schedule.id}
              meId={me?.id ?? null}
              year={team.year}
              version={schedule.version}
              colors={members.map((m) => m.color)}
              summary={summary}
              replayLabel
            >
              <ReviewExport {...slotProps} />
            </Celebration>
          }
        />
        <div className="grid gap-6">
          <SummaryCard summary={summary} />
          <ReviewExport {...slotProps} />
          <VersionTimeline items={timeline} />
        </div>
      </>
    );
  }

  /* ------------------------------ rejected ------------------------------ */
  if (schedule.status === "rejected") {
    const next = schedule.version + 1;
    return (
      <>
        <PageHeader
          title={t("rejected.title")}
          subtitle={t("rejected.body", { version: schedule.version, next })}
        />
        <div className="grid gap-6">
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/t/${teamId}/rules`}>{t("rejected.rules")}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/t/${teamId}/availability`}>{t("rejected.availability")}</Link>
            </Button>
            <Button asChild>
              <Link href={`/t/${teamId}`}>{t("rejected.generate", { next })}</Link>
            </Button>
          </div>
          <VersionTimeline items={timeline} />
        </div>
      </>
    );
  }

  /* ------------------------------- draft -------------------------------- */
  const tally = tallyReviews(
    members,
    reviews.filter((r) => r.schedule_id === schedule.id),
  );
  const activity = await store.listActivity(teamId, 300);
  const { now, nextAt } = reviewNudgeState(activity);
  const initials = teamInitials(members.map((m) => m.name));
  const people: StatusPerson[] = members.map((m, i) => ({
    id: m.id,
    name: m.name,
    initials: initials[i] ?? "",
    color: m.color,
    state: tally.states[m.id] ?? "pending",
    nudgeNextAt: nextAt[m.id] ?? null,
  }));

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitleVersion", { version: schedule.version })}
      />
      <div className="grid gap-6">
        {/* Phones: receipt, what changed, decide, then your shifts. Desktop: the decision
            sits in a sticky side column next to all three. */}
        <div className="grid items-start gap-4 lg:grid-cols-[1fr_20rem] lg:gap-6">
          <div className="grid min-w-0 gap-4 lg:col-start-1">
            <ReviewFairness {...slotProps} />
            <ReviewWhatChanged {...slotProps} />
          </div>
          <div className="lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            {me ? (
              <DecisionPanel
                teamId={teamId}
                teamName={team.name}
                mine={mine ? (mine.decision === "approve" ? "approve" : "changes") : "pending"}
              />
            ) : (
              <Card className="p-5 text-sm text-muted-foreground">{t("errors.notAMember")}</Card>
            )}
          </div>
          <div className="min-w-0 lg:col-start-1">
            <ReviewMyShifts {...slotProps} />
          </div>
        </div>
        <StatusRow
          teamId={teamId}
          meId={me?.id ?? null}
          people={people}
          serverNow={now}
          canNudge={!!me}
        />
        <VersionTimeline items={timeline} />
      </div>
    </>
  );
}
