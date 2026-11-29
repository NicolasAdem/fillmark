/**
 * Peer review rules, pure and i18n-free (so the local store, the server actions, the UI and
 * the tests share one definition). Mirrors the `reviews_guard` / `reviews_apply` triggers in
 * the init migration: only drafts can be reviewed, any "changes" rejects the schedule, and
 * the schedule is approved when every member has approved.
 */
import { nudgeAvailableAt } from "./progress";
import type {
  ISODate,
  MemberStats,
  PersonColor,
  ReasonCategory,
  ReviewRow,
  ScheduleStatus,
} from "@/lib/types";

export const MIN_COMMENT_LENGTH = 10;
export const MAX_COMMENT_LENGTH = 2000;

/** The four reasons offered in the UI. The enum keeps two more for older rows. */
export const REVIEW_REASONS = ["availability", "fairness", "preferences", "other"] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];

export type ReviewInput =
  { decision: "approve" } | { decision: "changes"; reason: ReasonCategory; comment: string };

export type ReviewInputError = "comment_too_short" | "comment_too_long" | "reason_missing";

export function parseReviewInput(
  raw: unknown,
): { ok: true; value: ReviewInput } | { ok: false; error: ReviewInputError | "invalid_input" } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "invalid_input" };
  const r = raw as Record<string, unknown>;
  if (r.decision === "approve") return { ok: true, value: { decision: "approve" } };
  if (r.decision !== "changes") return { ok: false, error: "invalid_input" };
  if (typeof r.reason !== "string" || !REVIEW_REASONS.includes(r.reason as ReviewReason)) {
    return { ok: false, error: "reason_missing" };
  }
  const comment = typeof r.comment === "string" ? r.comment.trim() : "";
  if (comment.length < MIN_COMMENT_LENGTH) return { ok: false, error: "comment_too_short" };
  if (comment.length > MAX_COMMENT_LENGTH) return { ok: false, error: "comment_too_long" };
  return { ok: true, value: { decision: "changes", reason: r.reason as ReasonCategory, comment } };
}

export type ReviewState = "pending" | "approved" | "changes";

export interface ReviewTally {
  states: Record<string, ReviewState>;
  approved: number;
  total: number;
  /** Member ids who haven't reviewed yet, in team order. */
  pending: string[];
  /** Change requests, oldest first. */
  changes: ReviewRow[];
  unanimous: boolean;
}

/** Where everyone stands on one schedule. Reviews from people who left the team don't count. */
export function tallyReviews(
  members: ReadonlyArray<{ id: string }>,
  reviews: readonly ReviewRow[],
): ReviewTally {
  const byMember = new Map(reviews.map((r) => [r.member_id, r]));
  const states: Record<string, ReviewState> = {};
  const pending: string[] = [];
  let approved = 0;
  for (const m of members) {
    const r = byMember.get(m.id);
    const state: ReviewState = !r ? "pending" : r.decision === "approve" ? "approved" : "changes";
    states[m.id] = state;
    if (state === "pending") pending.push(m.id);
    if (state === "approved") approved += 1;
  }
  const ids = new Set(members.map((m) => m.id));
  const changes = reviews
    .filter((r) => r.decision === "changes" && r.member_id !== null && ids.has(r.member_id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  return {
    states,
    approved,
    total: members.length,
    pending,
    changes,
    unanimous: members.length > 0 && approved === members.length,
  };
}

/** What a schedule's status becomes after this review lands (the trigger's job in Postgres). */
export function statusAfterReview(
  current: ScheduleStatus,
  members: ReadonlyArray<{ id: string }>,
  reviews: readonly ReviewRow[],
): ScheduleStatus {
  if (current !== "draft") return current;
  const tally = tallyReviews(members, reviews);
  if (tally.changes.length) return "rejected";
  return tally.unanimous ? "approved" : "draft";
}

/** Joins names the way people say them: "Ben", "Ben and Chloe", "Ben, Chloe and Dana". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/* ------------------------------ celebration ------------------------------ */

export interface CelebrationPerson {
  id: string;
  name: string;
  color: PersonColor;
}

export interface CelebrationSummary {
  people: Array<{ id: string; name: string; total: number }>;
  /** Set when everybody got the same number of public holidays. */
  equalHolidays: number | null;
  /** Per-person holiday counts, for when they aren't all equal. */
  holidays: Array<{ name: string; count: number }>;
}

/** "Anna: 122 shifts · Ben: 121 · Chloe: 122 · everyone got 4 holidays". */
export function celebrationSummary(
  people: readonly CelebrationPerson[],
  stats: Record<string, MemberStats>,
): CelebrationSummary {
  const rows = people.map((p) => ({ id: p.id, name: p.name, total: stats[p.id]?.total ?? 0 }));
  const holidays = people.map((p) => stats[p.id]?.holidays ?? 0);
  const first = holidays[0];
  const equalHolidays = first !== undefined && holidays.every((h) => h === first) ? first : null;
  return {
    people: rows,
    equalHolidays,
    holidays: people.map((p, i) => ({ name: p.name, count: holidays[i] ?? 0 })),
  };
}

/** `YYYY-MM-DD` of a timestamp, UTC. */
export function utcDay(ts: string): ISODate {
  return ts.slice(0, 10);
}

/* -------------------------------- timeline -------------------------------- */

export interface TimelineItem {
  scheduleId: string;
  version: number;
  status: ScheduleStatus;
  createdAt: string;
  /** For rejected versions: who asked, and why. */
  rejection: {
    /** Null when the person has left the team since (their review stays, anonymised). */
    memberId: string | null;
    /** Empty when they've left. */
    name: string;
    reason: ReasonCategory | null;
    comment: string;
  } | null;
  /** For drafts: people who haven't reviewed yet. */
  waitingOn: string[];
}

/** Newest version first: "v1 rejected by Ben (reason), v2 draft waiting on Chloe". */
export function buildTimeline(
  schedules: ReadonlyArray<{
    id: string;
    version: number;
    status: ScheduleStatus;
    created_at: string;
  }>,
  reviews: readonly ReviewRow[],
  members: ReadonlyArray<{ id: string; name: string }>,
): TimelineItem[] {
  const names = new Map(members.map((m) => [m.id, m.name]));
  return [...schedules]
    .sort((a, b) => b.version - a.version)
    .map((s) => {
      const mine = reviews.filter((r) => r.schedule_id === s.id);
      const ask = mine
        .filter((r) => r.decision === "changes")
        .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
      const waitingOn =
        s.status === "draft"
          ? tallyReviews(members, mine).pending.map((id) => names.get(id) ?? "")
          : [];
      return {
        scheduleId: s.id,
        version: s.version,
        status: s.status,
        createdAt: s.created_at,
        rejection:
          s.status === "rejected" && ask
            ? {
                memberId: ask.member_id,
                // Empty when they've left the team since (the UI says "someone who left").
                name: ask.member_id ? (names.get(ask.member_id) ?? "") : "",
                reason: ask.reason_category,
                comment: ask.comment ?? "",
              }
            : null,
        waitingOn,
      };
    });
}

/**
 * When each person can be nudged about the draft again (epoch ms; absent = now), from
 * activity rows (newest first). Same 24 h cooldown as the homework nudge.
 */
export function reviewNudgeState(
  rows: ReadonlyArray<{ action: string; created_at: string; details: Record<string, unknown> }>,
  now: number = Date.now(),
): { now: number; nextAt: Record<string, number> } {
  const nextAt: Record<string, number> = {};
  const seen = new Set<string>();
  for (const row of rows) {
    const target = row.details.member_id;
    if (row.action !== "review.nudged" || typeof target !== "string" || seen.has(target)) continue;
    seen.add(target);
    const wait = nudgeAvailableAt(row.created_at, now);
    if (wait) nextAt[target] = wait;
  }
  return { now, nextAt };
}
