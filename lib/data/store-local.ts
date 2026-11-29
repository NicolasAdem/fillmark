/**
 * In-memory store. Used for the demo team and when Supabase isn't configured, so the whole
 * journey (create, invite, join, rules, generate) runs with no database. State lives on
 * `globalThis` for the life of the Node process; sign-in is simulated with a cookie.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { DEMO_TEAM_ID, dreamTeamRows } from "@/lib/fixtures/dream-team";
import { getPublicHolidays } from "@/lib/holidays";
import { hashToken, newToken } from "@/lib/tokens";
import type {
  ActivityRow,
  AvailabilityRow,
  CoverageOverrideRow,
  HolidayRow,
  MemberRow,
  ReviewRow,
  RuleInstanceRow,
  ScheduleRow,
  TeamRow,
} from "@/lib/types";
import { diffRecords } from "./activity";
import { DbError } from "./result";
import { statusAfterReview } from "./review";
import type { Store } from "./store";
import type { MemberSummary } from "./types";

export const LOCAL_USER_COOKIE = "fm_local_user";

interface LocalDb {
  teams: Map<string, TeamRow>;
  members: Map<string, MemberRow>;
  availability: AvailabilityRow[];
  holidays: HolidayRow[];
  coverageOverrides: CoverageOverrideRow[];
  rules: RuleInstanceRow[];
  schedules: ScheduleRow[];
  reviews: ReviewRow[];
  feeds: Array<{
    member_id: string;
    token_hash: string;
    created_at: string;
    revoked_at: string | null;
  }>;
  activity: ActivityRow[];
  users: Map<string, string>;
  seq: number;
  /** The demo story (lib/data/demo.ts), built once per process (and again after a reset). */
  demoSeed?: Promise<void>;
}

const g = globalThis as unknown as { __fillmarkLocalDb?: LocalDb };

function db(): LocalDb {
  if (!g.__fillmarkLocalDb) {
    const d: LocalDb = {
      teams: new Map(),
      members: new Map(),
      availability: [],
      holidays: [],
      coverageOverrides: [],
      rules: [],
      schedules: [],
      reviews: [],
      feeds: [],
      activity: [],
      users: new Map(),
      seq: 1,
    };
    g.__fillmarkLocalDb = d;
    seedDemo(d);
  }
  return g.__fillmarkLocalDb;
}

function seedDemo(d: LocalDb) {
  const rows = dreamTeamRows();
  d.teams.set(DEMO_TEAM_ID, rows.team);
  for (const m of rows.members) d.members.set(m.id, m);
  d.availability.push(...rows.availability);
  d.rules.push(...rows.rules);
  for (const h of getPublicHolidays(rows.team.year, rows.team.country, rows.team.region)) {
    d.holidays.push({ team_id: DEMO_TEAM_ID, date: h.date, name: h.name, enabled: true });
  }
}

function userIdFor(d: LocalDb, email: string): string {
  let id = d.users.get(email);
  if (!id) {
    id = randomUUID();
    d.users.set(email, id);
  }
  return id;
}

function summary(m: MemberRow): MemberSummary {
  const { id, name, color, email, submitted_at, joined_at, user_id } = m;
  return { id, name, color, email, submitted_at, joined_at, user_id };
}

function inviteHash(token: string) {
  return hashToken(token);
}

async function sessionEmail(): Promise<string | null> {
  const jar = await cookies();
  const value = jar.get(LOCAL_USER_COOKIE)?.value;
  return value ? value.toLowerCase() : null;
}

function membersOf(d: LocalDb, teamId: string) {
  return [...d.members.values()].filter((m) => m.team_id === teamId);
}

async function me(d: LocalDb, teamId: string): Promise<MemberRow | null> {
  if (teamId === DEMO_TEAM_ID) return membersOf(d, teamId)[0] ?? null;
  const email = await sessionEmail();
  if (!email) return null;
  return membersOf(d, teamId).find((m) => m.email === email) ?? null;
}

async function log(d: LocalDb, teamId: string, action: string, details: Record<string, unknown>) {
  const actor = await me(d, teamId);
  d.activity.push({
    id: d.seq++,
    team_id: teamId,
    member_id: actor?.id ?? null,
    action,
    details: details as ActivityRow["details"],
    created_at: new Date().toISOString(),
  });
}

async function requireMember(d: LocalDb, teamId: string) {
  const actor = await me(d, teamId);
  if (!actor) throw new DbError("not_a_member");
  return actor;
}

/**
 * The demo team is shared by every visitor of /t/demo, so nothing they do is stored: its
 * story is written once by lib/data/demo.ts. Calendar-feed links still work (exports).
 */
function requireWritable(teamId: string) {
  if (teamId === DEMO_TEAM_ID) throw new DbError("demo_read_only");
}

/** Mirrors the collecting_lock migration: painting and homework close outside "collecting". */
function requireCollecting(d: LocalDb, teamId: string) {
  const team = d.teams.get(teamId);
  if (team && team.status !== "collecting") throw new DbError("team_locked");
}

/** Same rule as RLS: you only write your own availability and homework. */
async function requireSelf(d: LocalDb, memberId: string) {
  const m = d.members.get(memberId);
  if (!m) throw new DbError("not_a_member");
  const actor = await requireMember(d, m.team_id);
  if (actor.id !== memberId) throw new DbError("not_a_member");
  return m;
}

export function localStore(): Store {
  return {
    kind: "local",

    async getUser() {
      const email = await sessionEmail();
      return email ? { id: userIdFor(db(), email), email } : null;
    },

    async getTeam(teamId) {
      const d = db();
      const team = d.teams.get(teamId);
      if (!team) return null;
      if (teamId === DEMO_TEAM_ID) return team;
      return (await me(d, teamId)) ? team : null;
    },

    async createTeam(input) {
      const d = db();
      const email = await sessionEmail();
      if (!email) throw new DbError("not_signed_in");
      const userId = userIdFor(d, email);
      const id = randomUUID();
      d.teams.set(id, {
        id,
        name: input.name.trim(),
        year: input.year,
        country: input.country.toUpperCase(),
        region: input.region || null,
        week_start: input.weekStart as TeamRow["week_start"],
        coverage_weekday: input.coverage.weekday,
        coverage_weekend: input.coverage.weekend,
        coverage_holiday: input.coverage.holiday,
        status: "collecting",
        created_by: userId,
      });
      const memberId = randomUUID();
      d.members.set(memberId, {
        id: memberId,
        team_id: id,
        user_id: userId,
        name: input.creatorName.trim(),
        email,
        color: input.creatorColor,
        submitted_at: null,
        joined_at: new Date().toISOString(),
        invite_token_hash: null,
      });
      await log(d, id, "team.created", { name: input.name.trim() });
      return id;
    },

    async updateTeam(teamId, patch) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      const team = d.teams.get(teamId);
      if (!team) throw new DbError("not_a_member");
      const next = { ...team, ...patch };
      const changed = diffRecords(team as unknown as Record<string, unknown>, next);
      d.teams.set(teamId, next);
      if (Object.keys(changed).length) await log(d, teamId, "team.updated", { changed });
    },

    async listMembers(teamId) {
      return membersOf(db(), teamId).map(summary);
    },

    async currentMember(teamId) {
      const m = await me(db(), teamId);
      return m ? summary(m) : null;
    },

    async inviteMember(teamId, who) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      const members = membersOf(d, teamId);
      if (members.length >= 15) throw new DbError("team_full");
      const email = who.email.trim().toLowerCase();
      if (members.some((m) => m.email === email)) throw new DbError("invalid_input", "duplicate");
      const token = newToken();
      const id = randomUUID();
      d.members.set(id, {
        id,
        team_id: teamId,
        user_id: null,
        name: who.name.trim(),
        email,
        color: who.color,
        submitted_at: null,
        joined_at: null,
        invite_token_hash: inviteHash(token),
      });
      await log(d, teamId, "member.invited", { member_id: id, name: who.name.trim() });
      return { memberId: id, token };
    },

    async reissueInvite(memberId) {
      requireWritable(db().members.get(memberId)?.team_id ?? "");
      const d = db();
      const m = d.members.get(memberId);
      if (!m) throw new DbError("not_a_member");
      await requireMember(d, m.team_id);
      if (m.user_id) throw new DbError("already_joined");
      const token = newToken();
      d.members.set(memberId, { ...m, invite_token_hash: inviteHash(token) });
      return token;
    },

    async removeMember(memberId) {
      requireWritable(db().members.get(memberId)?.team_id ?? "");
      const d = db();
      const m = d.members.get(memberId);
      if (!m) return;
      await requireMember(d, m.team_id);
      d.members.delete(memberId);
      d.availability = d.availability.filter((a) => a.member_id !== memberId);
      await log(d, m.team_id, "member.removed", { member_id: memberId, name: m.name });
    },

    async invitePreview(token) {
      const d = db();
      const hash = inviteHash(token);
      const m = [...d.members.values()].find((x) => x.invite_token_hash === hash);
      const team = m && d.teams.get(m.team_id);
      if (!m || !team) return null;
      return {
        teamId: team.id,
        teamName: team.name,
        teamYear: team.year,
        memberId: m.id,
        memberName: m.name,
        memberEmail: m.email,
        memberColor: m.color,
        alreadyJoined: !!m.user_id,
      };
    },

    async acceptInvite(token) {
      const d = db();
      const email = await sessionEmail();
      if (!email) throw new DbError("not_signed_in");
      const userId = userIdFor(d, email);
      const hash = inviteHash(token);
      const m = [...d.members.values()].find((x) => x.invite_token_hash === hash);
      if (!m) throw new DbError("invite_not_found");
      if (m.user_id === userId) return m.team_id;
      if (m.user_id) throw new DbError("invite_claimed");
      if (m.email !== email) throw new DbError("email_mismatch");
      d.members.set(m.id, { ...m, user_id: userId, joined_at: new Date().toISOString() });
      await log(d, m.team_id, "member.joined", { member_id: m.id });
      return m.team_id;
    },

    async listRules(teamId) {
      return db().rules.filter((r) => r.team_id === teamId);
    },

    async insertRules(teamId, rows) {
      requireWritable(teamId);
      const d = db();
      for (const row of rows) {
        d.rules.push({ ...row, id: randomUUID(), team_id: teamId } as RuleInstanceRow);
      }
    },

    async upsertRule(teamId, templateId, patch) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      const i = d.rules.findIndex((r) => r.team_id === teamId && r.template_id === templateId);
      const current = d.rules[i];
      if (!current) throw new DbError("invalid_input", "rule missing");
      const next = {
        ...current,
        ...(patch.params !== undefined ? { params: patch.params } : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.hard !== undefined ? { hard: patch.hard } : {}),
      } as RuleInstanceRow;
      const changed = diffRecords(
        current as unknown as Record<string, unknown>,
        next as unknown as Record<string, unknown>,
      );
      d.rules[i] = next;
      if (Object.keys(changed).length) {
        await log(d, teamId, "rule.updated", { key: templateId, changed });
      }
      return next;
    },

    async listHolidays(teamId) {
      return db()
        .holidays.filter((h) => h.team_id === teamId)
        .sort((a, b) => a.date.localeCompare(b.date));
    },

    async insertHolidays(teamId, rows) {
      requireWritable(teamId);
      const d = db();
      for (const r of rows) d.holidays.push({ ...r, team_id: teamId });
    },

    async upsertHoliday(teamId, row) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      const i = d.holidays.findIndex((h) => h.team_id === teamId && h.date === row.date);
      if (i >= 0) {
        d.holidays[i] = { ...row, team_id: teamId };
        await log(d, teamId, "holiday.updated", {
          key: row.date,
          changed: { name: { from: "", to: row.name } },
        });
      } else {
        d.holidays.push({ ...row, team_id: teamId });
        await log(d, teamId, "holiday.added", { row: { ...row, team_id: teamId } });
      }
    },

    async setHolidayEnabled(teamId, date, enabled) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      const h = d.holidays.find((x) => x.team_id === teamId && x.date === date);
      if (!h || h.enabled === enabled) return;
      h.enabled = enabled;
      await log(d, teamId, "holiday.updated", {
        key: date,
        changed: { enabled: { from: !enabled, to: enabled } },
      });
    },

    async removeHoliday(teamId, date) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      const h = d.holidays.find((x) => x.team_id === teamId && x.date === date);
      if (!h) return;
      d.holidays = d.holidays.filter((x) => x !== h);
      await log(d, teamId, "holiday.removed", { row: h });
    },

    async listAvailability(teamId) {
      const ids = new Set(membersOf(db(), teamId).map((m) => m.id));
      return db().availability.filter((a) => ids.has(a.member_id));
    },

    async listCoverageOverrides(teamId) {
      return db()
        .coverageOverrides.filter((o) => o.team_id === teamId)
        .sort((a, b) => a.date.localeCompare(b.date));
    },

    async setCoverageOverrides(teamId, dates, required) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      for (const date of new Set(dates)) {
        const i = d.coverageOverrides.findIndex((o) => o.team_id === teamId && o.date === date);
        const current = d.coverageOverrides[i];
        if (required === null) {
          if (!current) continue;
          d.coverageOverrides.splice(i, 1);
          await log(d, teamId, "coverage.removed", { row: current });
        } else if (current) {
          if (current.required === required) continue;
          d.coverageOverrides[i] = { ...current, required };
          await log(d, teamId, "coverage.updated", {
            key: date,
            changed: { required: { from: current.required, to: required } },
          });
        } else {
          const row = { team_id: teamId, date, required };
          d.coverageOverrides.push(row);
          await log(d, teamId, "coverage.added", { row });
        }
      }
    },

    async paint(memberId, dates, state) {
      requireWritable(db().members.get(memberId)?.team_id ?? "");
      const d = db();
      const m = await requireSelf(d, memberId);
      requireCollecting(d, m.team_id);
      const set = new Set(dates);
      d.availability = d.availability.filter((a) => !(a.member_id === memberId && set.has(a.date)));
      if (state !== "A")
        for (const date of set) d.availability.push({ member_id: memberId, date, state });
    },

    async saveAvailability(memberId, diff) {
      requireWritable(db().members.get(memberId)?.team_id ?? "");
      const d = db();
      const m = await requireSelf(d, memberId);
      requireCollecting(d, m.team_id);
      const touched = new Set([...diff.deletes, ...diff.upserts.map((u) => u.date)]);
      d.availability = d.availability.filter(
        (a) => !(a.member_id === memberId && touched.has(a.date)),
      );
      for (const u of diff.upserts) {
        d.availability.push({ member_id: memberId, date: u.date, state: u.state });
      }
    },

    async setSubmitted(memberId, at) {
      requireWritable(db().members.get(memberId)?.team_id ?? "");
      const d = db();
      const m = await requireSelf(d, memberId);
      if (m.submitted_at === at) return;
      requireCollecting(d, m.team_id);
      d.members.set(memberId, { ...m, submitted_at: at });
      // Mirrors the members trigger in the init migration.
      await log(d, m.team_id, at ? "member.submitted" : "member.unsubmitted", {
        member_id: memberId,
      });
    },

    async latestSchedule(teamId, opts) {
      const rows = db()
        .schedules.filter((s) => s.team_id === teamId)
        .filter((s) => {
          if (!opts?.reviewableOnly) return true;
          const st = s.rules_snapshot?.solveStatus;
          return st === "optimal" || st === "feasible";
        })
        .sort((a, b) => b.version - a.version);
      return rows[0] ?? null;
    },

    async listSchedules(teamId) {
      return db()
        .schedules.filter((s) => s.team_id === teamId)
        .sort((a, b) => a.version - b.version);
    },

    async approvedSchedule(teamId) {
      return (
        db()
          .schedules.filter((s) => s.team_id === teamId && s.status === "approved")
          .sort((a, b) => b.version - a.version)[0] ?? null
      );
    },

    async rotateFeedToken(memberId) {
      const d = db();
      await requireSelf(d, memberId);
      const now = new Date().toISOString();
      for (const f of d.feeds) {
        if (f.member_id === memberId && !f.revoked_at) f.revoked_at = now;
      }
      const token = newToken();
      d.feeds.push({
        member_id: memberId,
        token_hash: hashToken(token),
        created_at: now,
        revoked_at: null,
      });
      return token;
    },

    async revokeFeed(memberId) {
      const d = db();
      await requireSelf(d, memberId);
      const now = new Date().toISOString();
      for (const f of d.feeds) {
        if (f.member_id === memberId && !f.revoked_at) f.revoked_at = now;
      }
    },

    async activeFeed(memberId) {
      const d = db();
      await requireSelf(d, memberId);
      const f = d.feeds.find((x) => x.member_id === memberId && !x.revoked_at);
      return f ? { createdAt: f.created_at } : null;
    },

    async resolveFeed(tokenHash) {
      const d = db();
      const feed = d.feeds.find((f) => f.token_hash === tokenHash && !f.revoked_at);
      const member = feed && d.members.get(feed.member_id);
      const team = member && d.teams.get(member.team_id);
      if (!member || !team) return null;
      const schedule =
        d.schedules
          .filter((s) => s.team_id === team.id && s.status === "approved")
          .sort((a, b) => b.version - a.version)[0] ?? null;
      return {
        memberId: member.id,
        team,
        members: membersOf(d, team.id).map(summary),
        holidays: d.holidays
          .filter((h) => h.team_id === team.id)
          .sort((a, b) => a.date.localeCompare(b.date)),
        schedule,
      };
    },

    async insertSchedule(teamId, row) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      const version = d.schedules.filter((s) => s.team_id === teamId).length + 1;
      const schedule: ScheduleRow = {
        id: randomUUID(),
        team_id: teamId,
        version,
        status: "draft",
        created_at: new Date().toISOString(),
        ...row,
      };
      d.schedules.push(schedule);
      await log(d, teamId, "schedule.generated", { schedule_id: schedule.id, version });
      return schedule;
    },

    async listReviews(teamId) {
      const d = db();
      const ids = new Set(d.schedules.filter((s) => s.team_id === teamId).map((s) => s.id));
      return d.reviews.filter((r) => ids.has(r.schedule_id));
    },

    async submitReview(scheduleId, input) {
      requireWritable(db().schedules.find((s) => s.id === scheduleId)?.team_id ?? "");
      const d = db();
      const schedule = d.schedules.find((s) => s.id === scheduleId);
      if (!schedule) throw new DbError("not_a_member");
      const actor = await requireMember(d, schedule.team_id);
      if (schedule.status !== "draft") throw new DbError("schedule_closed");
      if (input.decision === "changes" && !input.comment.trim()) {
        throw new DbError("invalid_input", "changes_need_a_comment");
      }

      const review: ReviewRow = {
        schedule_id: scheduleId,
        member_id: actor.id,
        decision: input.decision,
        reason_category: input.decision === "changes" ? input.reason : null,
        comment: input.decision === "changes" ? input.comment : null,
        created_at: new Date().toISOString(),
      };
      d.reviews = d.reviews.filter(
        (r) => !(r.schedule_id === scheduleId && r.member_id === actor.id),
      );
      d.reviews.push(review);

      // Mirrors apply_review() in the init migration.
      if (input.decision === "changes") {
        schedule.status = "rejected";
        await log(d, schedule.team_id, "review.changes", {
          schedule_id: scheduleId,
          member_id: actor.id,
          reason_category: review.reason_category,
          comment: review.comment,
        });
        return { scheduleStatus: schedule.status };
      }
      await log(d, schedule.team_id, "review.approved", {
        schedule_id: scheduleId,
        member_id: actor.id,
      });
      const next = statusAfterReview(
        schedule.status,
        membersOf(d, schedule.team_id),
        d.reviews.filter((r) => r.schedule_id === scheduleId),
      );
      if (next === "approved") {
        schedule.status = "approved";
        const team = d.teams.get(schedule.team_id);
        if (team) d.teams.set(team.id, { ...team, status: "approved" });
        await log(d, schedule.team_id, "schedule.approved", { schedule_id: scheduleId });
      }
      return { scheduleStatus: schedule.status };
    },

    async listActivity(teamId, limit = 50) {
      return db()
        .activity.filter((a) => a.team_id === teamId)
        .sort((a, b) => b.id - a.id)
        .slice(0, limit);
    },

    async lastActivity(teamId, action, memberId) {
      let best: ActivityRow | null = null;
      for (const a of db().activity) {
        if (a.team_id !== teamId || a.action !== action) continue;
        if (memberId !== undefined && a.member_id !== memberId) continue;
        if (!best || a.id > best.id) best = a;
      }
      return best;
    },

    async logActivity(teamId, action, details) {
      requireWritable(teamId);
      const d = db();
      await requireMember(d, teamId);
      await log(d, teamId, action, details);
    },
  };
}

/** Run the demo story's builder once for this in-memory database (lib/data/demo.ts). */
export function onceForDemo(build: () => Promise<void>): Promise<void> {
  const d = db();
  d.demoSeed ??= build().catch((err: unknown) => {
    delete d.demoSeed; // try again on the next visit
    console.error("[demo] could not build the demo schedules", err);
  });
  return d.demoSeed;
}

/** What happened to the Dream Team before you arrived (lib/data/demo.ts). */
export interface DemoHistory {
  schedules: ScheduleRow[];
  reviews: ReviewRow[];
  /** Extra marks painted after a review (added to the fixture's). */
  availability: AvailabilityRow[];
  submittedAt: Record<string, string>;
  teamStatus: TeamRow["status"];
  activity: Array<Pick<ActivityRow, "member_id" | "action" | "details" | "created_at">>;
}

/**
 * Demo team only: write a ready-made history with its own timestamps and authors. The
 * store's normal writes act as the signed-in person "now", which can't tell this story.
 */
export function writeDemoHistory(h: DemoHistory) {
  const d = db();
  if (d.schedules.some((s) => s.team_id === DEMO_TEAM_ID)) return;
  d.schedules.push(...h.schedules.map((s) => ({ ...s, team_id: DEMO_TEAM_ID })));
  d.reviews.push(...h.reviews);
  for (const a of h.availability) {
    d.availability = d.availability.filter(
      (x) => !(x.member_id === a.member_id && x.date === a.date),
    );
    d.availability.push(a);
  }
  for (const [id, at] of Object.entries(h.submittedAt)) {
    const m = d.members.get(id);
    if (m && m.team_id === DEMO_TEAM_ID) d.members.set(id, { ...m, submitted_at: at });
  }
  const team = d.teams.get(DEMO_TEAM_ID);
  if (team) d.teams.set(DEMO_TEAM_ID, { ...team, status: h.teamStatus });
  for (const a of h.activity) d.activity.push({ ...a, id: d.seq++, team_id: DEMO_TEAM_ID });
}

/** Test helper: forget everything (fresh demo team included). */
export function resetLocalStore() {
  delete g.__fillmarkLocalDb;
}
