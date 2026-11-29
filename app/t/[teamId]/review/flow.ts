/**
 * The review flow, free of Next.js: server actions are thin wrappers that pass `schedule`
 * (Next's `after`) and revalidate. Tests drive this with the in-memory store.
 */
import { sendApproved, sendChangesRequested, sendReviewNudge } from "@/lib/data/mail";
import { NUDGE_COOLDOWN_MS, nudgeAvailableAt } from "@/lib/data/progress";
import { DbError, toErrorCode, type ErrorCode } from "@/lib/data/result";
import { parseReviewInput, tallyReviews, type ReviewInputError } from "@/lib/data/review";
import type { Store } from "@/lib/data/store";
import type { ScheduleStatus } from "@/lib/types";

export type ReviewErrorCode = ErrorCode | ReviewInputError;

export type ReviewResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: ReviewErrorCode; detail?: string };

/** Runs after the response is sent (emails). In tests: collect and await. */
export type Schedule = (job: () => Promise<unknown>) => void;

export interface Mailer {
  changesRequested: typeof sendChangesRequested;
  approved: typeof sendApproved;
  reviewNudge: typeof sendReviewNudge;
}

export const realMailer: Mailer = {
  changesRequested: sendChangesRequested,
  approved: sendApproved,
  reviewNudge: sendReviewNudge,
};

function failure(err: unknown): { ok: false; error: ErrorCode } {
  const code = toErrorCode(err);
  if (code === "unknown") console.error("[review] unexpected error", err);
  return { ok: false, error: code };
}

export interface ReviewDone {
  decision: "approve" | "changes";
  scheduleStatus: ScheduleStatus;
}

/**
 * Record the signed-in person's decision on the latest draft.
 * - changes: the schedule is rejected, the team goes back to collecting, everyone is emailed
 *   the comment verbatim.
 * - the last approval: the schedule and team are approved (the database does that), and
 *   everyone is emailed the approved note.
 */
export async function applyReview(
  store: Store,
  teamId: string,
  raw: unknown,
  deps: { schedule: Schedule; mail?: Mailer },
): Promise<ReviewResult<ReviewDone>> {
  const mail = deps.mail ?? realMailer;
  try {
    const parsed = parseReviewInput(raw);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const me = await store.currentMember(teamId);
    if (!me) throw new DbError("not_a_member");

    const [team, members, schedule] = await Promise.all([
      store.getTeam(teamId),
      store.listMembers(teamId),
      store.latestSchedule(teamId, { reviewableOnly: true }),
    ]);
    if (!team || !schedule) return { ok: false, error: "invalid_input" };
    if (schedule.status !== "draft") return { ok: false, error: "schedule_closed" };

    const input = parsed.value;
    const outcome = await store.submitReview(schedule.id, input);
    const info = { teamId, teamName: team.name, year: team.year, version: schedule.version };
    const everyone = members.map((m) => m.email);

    if (input.decision === "changes") {
      // The database rejected the schedule. Reopen the team so the painter and rules unlock.
      await store.updateTeam(teamId, { status: "collecting" });
      deps.schedule(() =>
        mail.changesRequested({
          ...info,
          to: everyone,
          scheduleId: schedule.id,
          byName: me.name,
          reason: input.reason,
          comment: input.comment,
        }),
      );
    } else if (outcome.scheduleStatus === "approved") {
      deps.schedule(() => mail.approved({ ...info, to: everyone, scheduleId: schedule.id }));
    }
    return { ok: true, data: { decision: input.decision, scheduleStatus: outcome.scheduleStatus } };
  } catch (err) {
    return failure(err);
  }
}

/** Nudge someone who hasn't reviewed yet. Same 24 h cooldown as the homework nudge. */
export async function nudgeReviewer(
  store: Store,
  teamId: string,
  memberId: string,
  deps: { now?: number; mail?: Mailer },
): Promise<ReviewResult<{ nextAt: number }>> {
  const mail = deps.mail ?? realMailer;
  const now = deps.now ?? Date.now();
  try {
    const me = await store.currentMember(teamId);
    if (!me) throw new DbError("not_a_member");
    const [team, members, schedule, activity] = await Promise.all([
      store.getTeam(teamId),
      store.listMembers(teamId),
      store.latestSchedule(teamId, { reviewableOnly: true }),
      store.listActivity(teamId, 300),
    ]);
    const target = members.find((m) => m.id === memberId);
    if (!team || !schedule || !target || target.id === me.id || schedule.status !== "draft") {
      return { ok: false, error: "invalid_input" };
    }
    const reviews = (await store.listReviews(teamId)).filter((r) => r.schedule_id === schedule.id);
    if (!tallyReviews(members, reviews).pending.includes(target.id)) {
      return { ok: false, error: "invalid_input" };
    }
    const last = activity.find(
      (a) => a.action === "review.nudged" && a.details.member_id === target.id,
    );
    const wait = nudgeAvailableAt(last?.created_at, now);
    if (wait) return { ok: false, error: "too_soon", detail: String(wait) };

    const sent = await mail.reviewNudge({
      to: target.email,
      name: target.name,
      fromName: me.name,
      teamId,
      teamName: team.name,
      year: team.year,
      version: schedule.version,
    });
    if (!sent) return { ok: false, error: "unknown" };
    await store.logActivity(teamId, "review.nudged", {
      member_id: target.id,
      name: target.name,
      schedule_id: schedule.id,
    });
    return { ok: true, data: { nextAt: now + NUDGE_COOLDOWN_MS } };
  } catch (err) {
    return failure(err);
  }
}
