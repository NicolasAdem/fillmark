/** Homework progress: who is done, the witty line, and when a nudge is available again. */
import type { MemberSummary } from "./types";

export type MemberStatus = "done" | "painting" | "invited";

export const NUDGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function memberStatus(m: Pick<MemberSummary, "submitted_at" | "joined_at">): MemberStatus {
  if (m.submitted_at) return "done";
  return m.joined_at ? "painting" : "invited";
}

export type ProgressStage = "none" | "started" | "halfway" | "almost" | "all";

export function progressStage(done: number, total: number): ProgressStage {
  if (total <= 0 || done <= 0) return "none";
  if (done >= total) return "all";
  const share = done / total;
  if (share >= 0.66) return "almost";
  if (share >= 0.5) return "halfway";
  return "started";
}

/** When can this person be nudged again? Null = right now. */
export function nudgeAvailableAt(lastNudgeAt: string | undefined, now: number): number | null {
  if (!lastNudgeAt) return null;
  const next = Date.parse(lastNudgeAt) + NUDGE_COOLDOWN_MS;
  return Number.isFinite(next) && next > now ? next : null;
}

/** "23h" / "45m" style for the nudge button, from a millisecond wait. */
export function waitParts(ms: number): { hours: number; minutes: number } {
  const total = Math.max(1, Math.ceil(ms / 60_000));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

export function unfinished<T extends Pick<MemberSummary, "submitted_at">>(members: T[]): T[] {
  return members.filter((m) => !m.submitted_at);
}

/**
 * Newest activity per person ("last active") and nudges sent within the cooldown, from
 * activity rows (newest first).
 */
export function summarizeActivity(
  rows: Array<{
    member_id: string | null;
    action: string;
    created_at: string;
    details: Record<string, unknown>;
  }>,
  now: number = Date.now(),
): { lastActive: Record<string, string>; nudgedAt: Record<string, string> } {
  const lastActive: Record<string, string> = {};
  const nudgedAt: Record<string, string> = {};
  for (const row of rows) {
    if (row.member_id && !lastActive[row.member_id]) lastActive[row.member_id] = row.created_at;
    const target = row.details.member_id;
    if (
      row.action === "member.nudged" &&
      typeof target === "string" &&
      !nudgedAt[target] &&
      Date.parse(row.created_at) > now - NUDGE_COOLDOWN_MS
    ) {
      nudgedAt[target] = row.created_at;
    }
  }
  return { lastActive, nudgedAt };
}
