/**
 * Which automatic reminders are due right now. Pure (no I/O, no clock), so the daily cron's
 * rules are unit tested here and the route only loads rows and sends.
 *
 *   homework  3 and 7 days after someone was invited, while the team is collecting and they
 *             haven't pressed "Homework done". Max 2 per person per team.
 *   review    2 and 4 days after a reviewable draft, for everyone who hasn't approved or
 *             asked for changes. Max 2 per person per draft.
 *
 * At most one reminder per person per run, and the second waits at least a day after the
 * first, so a cron that missed a few days never sends two at once.
 */
export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOMEWORK_AFTER_DAYS = [3, 7] as const;
export const REVIEW_AFTER_DAYS = [2, 4] as const;

export interface DueTeam {
  id: string;
  name: string;
  year: number;
  status: "collecting" | "generating" | "review" | "approved";
  deleted_at: string | null;
}
export interface DueMember {
  id: string;
  team_id: string;
  name: string;
  email: string;
  user_id: string | null;
  submitted_at: string | null;
  invited_at: string;
}
export interface DueDraft {
  id: string;
  team_id: string;
  version: number;
  created_at: string;
  /** optimal / feasible: people can review it. */
  reviewable: boolean;
}
export interface SentReminder {
  member_id: string;
  kind: "homework" | "review";
  cycle: string;
  n: number;
  sent_at: string;
}
export interface DueReminder {
  kind: "homework" | "review";
  team: DueTeam;
  member: DueMember;
  /** Team id (homework) or draft id (review). */
  cycle: string;
  n: 1 | 2;
  /** Draft version, for review reminders. */
  version?: number;
}

function nextN(
  sent: SentReminder[],
  start: number,
  afterDays: readonly [number, number],
  now: number,
): 1 | 2 | null {
  const first = sent.find((s) => s.n === 1);
  const second = sent.find((s) => s.n === 2);
  if (second) return null;
  if (!first) return now >= start + afterDays[0] * DAY_MS ? 1 : null;
  const dueAt = Math.max(start + afterDays[1] * DAY_MS, Date.parse(first.sent_at) + DAY_MS);
  return now >= dueAt ? 2 : null;
}

export function dueReminders(input: {
  now: number;
  teams: DueTeam[];
  members: DueMember[];
  drafts: DueDraft[];
  /** Who has decided on which draft. */
  reviews: Array<{ schedule_id: string; member_id: string | null }>;
  sent: SentReminder[];
}): DueReminder[] {
  const { now } = input;
  const thisYear = new Date(now).getUTCFullYear();
  const sentBy = new Map<string, SentReminder[]>();
  for (const s of input.sent) {
    const key = `${s.member_id}|${s.kind}|${s.cycle}`;
    sentBy.set(key, [...(sentBy.get(key) ?? []), s]);
  }
  const membersByTeam = new Map<string, DueMember[]>();
  for (const m of input.members) {
    membersByTeam.set(m.team_id, [...(membersByTeam.get(m.team_id) ?? []), m]);
  }
  const latestDraft = new Map<string, DueDraft>();
  for (const d of input.drafts) {
    const cur = latestDraft.get(d.team_id);
    if (!cur || d.version > cur.version) latestDraft.set(d.team_id, d);
  }
  const decided = new Set(
    input.reviews.flatMap((r) => (r.member_id ? [`${r.schedule_id}|${r.member_id}`] : [])),
  );

  const out: DueReminder[] = [];
  for (const team of [...input.teams].sort((a, b) => a.id.localeCompare(b.id))) {
    // Deleted teams and past years don't get nagged.
    if (team.deleted_at || team.year < thisYear) continue;
    const members = [...(membersByTeam.get(team.id) ?? [])].sort((a, b) =>
      a.id.localeCompare(b.id),
    );

    if (team.status === "collecting") {
      for (const member of members) {
        if (member.submitted_at) continue;
        const sent = sentBy.get(`${member.id}|homework|${team.id}`) ?? [];
        const n = nextN(sent, Date.parse(member.invited_at), HOMEWORK_AFTER_DAYS, now);
        if (n) out.push({ kind: "homework", team, member, cycle: team.id, n });
      }
    }

    if (team.status === "review") {
      const draft = latestDraft.get(team.id);
      if (!draft?.reviewable) continue;
      for (const member of members) {
        if (decided.has(`${draft.id}|${member.id}`)) continue;
        const sent = sentBy.get(`${member.id}|review|${draft.id}`) ?? [];
        const n = nextN(sent, Date.parse(draft.created_at), REVIEW_AFTER_DAYS, now);
        if (n) {
          out.push({ kind: "review", team, member, cycle: draft.id, n, version: draft.version });
        }
      }
    }
  }
  return out;
}
