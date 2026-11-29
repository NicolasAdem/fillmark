/**
 * The team data layer. Every server component and server action goes through a `Store`,
 * which is either Supabase (real teams, RLS applies) or an in-memory local store used for
 * the demo team and whenever Supabase isn't configured (dev, CI, e2e). Same interface, so
 * the UI cannot tell the difference.
 */
import "server-only";
import { backendMode } from "@/lib/env";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import type {
  Json,
  TeamHistory,
  ActivityRow,
  AvailabilityRow,
  CoverageOverrideRow,
  HolidayRow,
  PersonColor,
  RuleInstanceRow,
  ReviewRow,
  RuleTemplateId,
  ScheduleRow,
  TeamRow,
} from "@/lib/types";
import { DbError } from "./result";
import { localStore } from "./store-local";
import { supabaseStore } from "./store-supabase";
import type {
  AvailabilityDiff,
  CreateTeamInput,
  FeedBundle,
  InvitePreview,
  MemberSummary,
  MyTeam,
  NextYearPlan,
  NewSchedule,
  ReviewInput,
  ReviewOutcome,
  RulePatch,
  SessionUser,
  TeamPatch,
  TeamYear,
} from "./types";

export interface Store {
  readonly kind: "supabase" | "local";
  getUser(): Promise<SessionUser | null>;

  getTeam(teamId: string): Promise<TeamRow | null>;
  /** Creates the team and the signed-in person as its first member. Returns the team id. */
  createTeam(input: CreateTeamInput): Promise<string>;
  updateTeam(teamId: string, patch: TeamPatch): Promise<void>;

  listMembers(teamId: string): Promise<MemberSummary[]>;
  /** The signed-in person's member row on this team. */
  currentMember(teamId: string): Promise<MemberSummary | null>;
  /** Returns the raw invite token exactly once. */
  inviteMember(
    teamId: string,
    who: { name: string; email: string; color: PersonColor },
  ): Promise<{ memberId: string; token: string }>;
  reissueInvite(memberId: string): Promise<string>;
  removeMember(memberId: string): Promise<void>;
  invitePreview(token: string): Promise<InvitePreview | null>;
  /** Returns the team id. */
  acceptInvite(token: string): Promise<string>;

  listRules(teamId: string): Promise<RuleInstanceRow[]>;
  insertRules(teamId: string, rows: Array<Omit<RuleInstanceRow, "id" | "team_id">>): Promise<void>;
  upsertRule(
    teamId: string,
    templateId: RuleTemplateId,
    patch: RulePatch,
  ): Promise<RuleInstanceRow>;

  listHolidays(teamId: string): Promise<HolidayRow[]>;
  insertHolidays(teamId: string, rows: Array<Omit<HolidayRow, "team_id">>): Promise<void>;
  /** Insert, or rename + re-enable when the date already has a holiday. */
  upsertHoliday(teamId: string, row: Omit<HolidayRow, "team_id">): Promise<void>;
  setHolidayEnabled(teamId: string, date: string, enabled: boolean): Promise<void>;
  removeHoliday(teamId: string, date: string): Promise<void>;

  /** Per-date "people needed" overrides (v1.1), sorted by date. */
  listCoverageOverrides(teamId: string): Promise<CoverageOverrideRow[]>;
  /** Pin these dates to `required` people, or drop their overrides with `null`. Logged. */
  setCoverageOverrides(teamId: string, dates: string[], required: number | null): Promise<void>;

  listAvailability(teamId: string): Promise<AvailabilityRow[]>;
  /** Paint (or clear, with "A") days for one member. Only the person themselves. */
  paint(memberId: string, dates: string[], state: AvailabilityRow["state"] | "A"): Promise<void>;
  /** Write a painter diff for one member in one go. Only the person themselves, and only
   * while the team is collecting (`team_locked` otherwise, v1.2). Same for `paint` and
   * `setSubmitted`. */
  saveAvailability(memberId: string, diff: AvailabilityDiff): Promise<void>;
  /** "Homework done" (a timestamp) or undo it (null). Only the person themselves. */
  setSubmitted(memberId: string, at: string | null): Promise<void>;

  latestSchedule(teamId: string, opts?: { reviewableOnly?: boolean }): Promise<ScheduleRow | null>;
  insertSchedule(teamId: string, row: NewSchedule): Promise<ScheduleRow>;
  /** Every version, oldest first (version switcher and "what changed" diffs). */
  listSchedules(teamId: string): Promise<ScheduleRow[]>;

  /** Every review on every version of this team's schedule. */
  listReviews(teamId: string): Promise<ReviewRow[]>;
  /**
   * Record (or change) the signed-in person's decision on a draft. Closed schedules throw
   * `schedule_closed`. Any "changes" rejects the schedule; all approvals approve it and
   * the team. Mirrors the reviews triggers in Postgres.
   */
  submitReview(scheduleId: string, input: ReviewInput): Promise<ReviewOutcome>;

  /** Latest APPROVED schedule: the only kind that is ever exported. */
  approvedSchedule(teamId: string): Promise<ScheduleRow | null>;

  /** New calendar feed token for yourself (revokes older ones). The raw token is shown once. */
  rotateFeedToken(memberId: string): Promise<string>;
  /** Revoke your active feed link: its URL answers 404 from now on. */
  revokeFeed(memberId: string): Promise<void>;
  /** When your active feed link was made, or null when you have none. */
  activeFeed(memberId: string): Promise<{ createdAt: string } | null>;
  /**
   * Public feed lookup by `hashToken(token)`; no session needed (calendar apps send none).
   * Null when the token is unknown or revoked.
   */
  resolveFeed(tokenHash: string): Promise<FeedBundle | null>;

  listActivity(teamId: string, limit?: number): Promise<ActivityRow[]>;
  /** Newest activity row with this action (by this member, when given). */
  lastActivity(teamId: string, action: string, memberId?: string): Promise<ActivityRow | null>;
  logActivity(teamId: string, action: string, details: Record<string, unknown>): Promise<void>;

  /* ------------------------------ v1.3 (launch) ------------------------------ */

  /** Every team you're on or invited to, deleted ones included (they show "Undo"). */
  listMyTeams(): Promise<MyTeam[]>;
  /** Join every team that invited your address (signing in proves it). Returns how many. */
  claimInvites(): Promise<number>;
  /** Leave a team; the last person out takes the team with them. */
  leaveTeam(teamId: string): Promise<void>;
  /** Soft delete; `confirmName` must match the team name (`name_mismatch`). */
  deleteTeam(teamId: string, confirmName: string): Promise<void>;
  /** Undo a delete within 7 days (`too_late` after). */
  restoreTeam(teamId: string): Promise<void>;
  /** "Plan {year+1}" on an approved team: copies team and people (rules/holidays: caller). */
  planNextYear(teamId: string, history: TeamHistory): Promise<NextYearPlan>;
  /** Every year of this team you're on or invited to, oldest first. */
  teamYears(teamId: string): Promise<TeamYear[]>;
  /** Everything stored about you ("Download my data"). */
  exportMyData(): Promise<Json>;
  /** Leave every team, drop invites to your address, anonymise reviews and activity. */
  deleteMyAccountData(): Promise<void>;
}

/**
 * The demo team always lives in the local store; everything else follows the environment
 * (`backendMode()`, lib/env.ts). In production without Supabase nothing runs in memory:
 * every call for a real team throws `maintenance`.
 */
export function getStore(teamId?: string): Store {
  if (teamId === DEMO_TEAM_ID) return localStore();
  const mode = backendMode();
  if (mode === "supabase") return supabaseStore();
  if (mode === "local") return localStore();
  return maintenanceStore;
}

export function isLocalMode(): boolean {
  return backendMode() === "local";
}

/** Production without a database: every method fails with `maintenance`. */
const maintenanceStore: Store = new Proxy({ kind: "local" } as Store, {
  get(target, prop) {
    if (prop === "kind") return target.kind;
    if (prop === "then") return undefined;
    return () => Promise.reject(new DbError("maintenance"));
  },
});
