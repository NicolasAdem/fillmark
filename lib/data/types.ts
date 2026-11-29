/**
 * Shapes shared by the team data layer (store, actions and UI). Plain data only, so it is
 * safe to import from client components.
 */
import type {
  ActivityRow,
  AvailabilityRow,
  AvailabilityState,
  CoverageOverrideRow,
  HolidayRow,
  ISODate,
  MemberRow,
  PersonColor,
  RuleInstanceRow,
  RuleTemplateId,
  ScheduleRow,
  TeamRow,
} from "@/lib/types";
import type { ReviewInput } from "./review";

export type MemberSummary = Pick<
  MemberRow,
  "id" | "name" | "color" | "email" | "submitted_at" | "joined_at" | "user_id"
>;

export interface SessionUser {
  id: string;
  email: string;
}

export interface CreateTeamInput {
  name: string;
  year: number;
  country: string;
  region: string | null;
  weekStart: number;
  coverage: { weekday: number; weekend: number; holiday: number };
  creatorName: string;
  creatorColor: PersonColor;
}

export type TeamPatch = Partial<
  Pick<TeamRow, "name" | "coverage_weekday" | "coverage_weekend" | "coverage_holiday" | "status">
>;

export interface InvitePreview {
  teamId: string;
  teamName: string;
  teamYear: number;
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberColor: PersonColor;
  alreadyJoined: boolean;
}

export interface RulePatch {
  params?: RuleInstanceRow["params"];
  enabled?: boolean;
  hard?: boolean;
}

/** One person's painted changes: states to write, and dates back to Available (deleted). */
export interface AvailabilityDiff {
  upserts: Array<{ date: ISODate; state: AvailabilityState }>;
  deletes: ISODate[];
}

export interface NewSchedule {
  assignments: ScheduleRow["assignments"];
  stats: ScheduleRow["stats"];
  fairness: ScheduleRow["fairness"];
  conflicts: ScheduleRow["conflicts"];
  rules_snapshot: ScheduleRow["rules_snapshot"];
}

/** Everything the generate flow needs, in one round trip. */
export interface GenerateSnapshot {
  team: TeamRow;
  members: MemberSummary[];
  availability: AvailabilityRow[];
  holidays: HolidayRow[];
  rules: RuleInstanceRow[];
  coverageOverrides: CoverageOverrideRow[];
  /** Latest reviewable schedule (for ST1), if any. */
  previous: { id: string; version: number; assignments: ScheduleRow["assignments"] } | null;
  /** The signed-in person's member id (null in demo mode when signed out). */
  meId: string | null;
}

/**
 * Everything a calendar feed needs, resolved from a feed token's hash. `schedule` is the
 * latest APPROVED schedule (null until the team approves one); drafts are never exported.
 */
export interface FeedBundle {
  memberId: string;
  team: TeamRow;
  members: MemberSummary[];
  holidays: HolidayRow[];
  schedule: ScheduleRow | null;
}

export type { ActivityRow, CoverageOverrideRow, HolidayRow, RuleTemplateId };

/** What a review did to the schedule (the database triggers' result). */
export interface ReviewOutcome {
  scheduleStatus: ScheduleRow["status"];
}

export type { ReviewInput };

/* --------------------------------- v1.3 ---------------------------------- */

/** A team on "Your teams": you're on it (joined) or were invited to it by email. */
export interface MyTeam {
  team: TeamRow;
  memberId: string;
  joined: boolean;
}

/** One year of a team that carries over year to year ("Plan {year+1}"). */
export interface TeamYear {
  teamId: string;
  year: number;
  name: string;
  /** False when you're invited to that year but haven't opened it yet. */
  joined: boolean;
}

/** What plan_next_year made: the new team and, per person, their new member row. */
export interface NextYearPlan {
  teamId: string;
  people: Array<{
    oldMemberId: string;
    newMemberId: string;
    email: string;
    name: string;
    /** Raw invite token for everyone but you (null for you: you're already in). */
    token: string | null;
  }>;
}
