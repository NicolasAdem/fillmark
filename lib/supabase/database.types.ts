/**
 * supabase-js `Database` type, hand-derived from lib/types.ts so table rows and app types
 * can't drift. Mirrors supabase/migrations. If you need to compare against the live schema:
 *   npx supabase gen types typescript --local > /tmp/generated.ts
 */
import type {
  ActivityRow,
  AvailabilityRow,
  CalendarFeedRow,
  CoverageOverrideRow,
  HolidayRow,
  MemberRow,
  PersonColor,
  ReviewRow,
  RuleInstanceRow,
  ScheduleRow,
  TeamRow,
  WaitlistRow,
} from "@/lib/types";

/** Interfaces -> type literals (supabase-js requires index-signature-compatible rows). */
type Plain<T> = { [K in keyof T]: T[K] };
type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Plain<Row>;
  Insert: Plain<Insert>;
  Update: Plain<Update>;
  Relationships: [];
};
type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

export type Database = {
  public: {
    Tables: {
      teams: Table<
        TeamRow,
        Optional<
          TeamRow,
          | "id"
          | "region"
          | "week_start"
          | "coverage_weekday"
          | "coverage_weekend"
          | "coverage_holiday"
          | "status"
          | "created_by"
        >
      >;
      members: Table<
        MemberRow,
        Optional<
          MemberRow,
          "id" | "user_id" | "color" | "submitted_at" | "joined_at" | "invite_token_hash"
        >,
        Partial<Pick<MemberRow, "name" | "color" | "submitted_at">>
      >;
      availability: Table<AvailabilityRow, AvailabilityRow>;
      holidays: Table<HolidayRow, Optional<HolidayRow, "enabled">>;
      coverage_overrides: Table<CoverageOverrideRow, CoverageOverrideRow>;
      /** Service role only (no client privileges, RLS on with no policies). */
      waitlist: Table<WaitlistRow, Optional<WaitlistRow, "id" | "source" | "created_at">, never>;
      rule_instances: Table<RuleInstanceRow, Optional<RuleInstanceRow, "id" | "enabled" | "hard">>;
      schedules: Table<
        ScheduleRow,
        Optional<
          ScheduleRow,
          | "id"
          | "version"
          | "status"
          | "stats"
          | "fairness"
          | "conflicts"
          | "rules_snapshot"
          | "created_at"
        >,
        never
      >;
      reviews: Table<ReviewRow, Optional<ReviewRow, "reason_category" | "comment" | "created_at">>;
      calendar_feeds: Table<CalendarFeedRow, never, Partial<Pick<CalendarFeedRow, "revoked_at">>>;
      activity: Table<
        ActivityRow,
        Optional<Omit<ActivityRow, "id">, "member_id" | "details" | "created_at">,
        never
      >;
    };
    Views: Record<never, never>;
    Functions: {
      create_team: {
        Args: {
          p_name: string;
          p_year: number;
          p_country: string;
          p_member_name: string;
          p_region?: string | null;
          p_week_start?: number;
          p_coverage_weekday?: number;
          p_coverage_weekend?: number;
          p_coverage_holiday?: number;
          p_member_color?: PersonColor;
        };
        Returns: string;
      };
      invite_member: {
        Args: { p_team_id: string; p_name: string; p_email: string; p_color?: PersonColor };
        Returns: { member_id: string; token: string }[];
      };
      reissue_invite: { Args: { p_member_id: string }; Returns: string };
      invite_preview: {
        Args: { p_token: string };
        Returns: {
          team_id: string;
          team_name: string;
          team_year: number;
          member_id: string;
          member_name: string;
          member_email: string;
          member_color: PersonColor;
          already_joined: boolean;
        }[];
      };
      accept_invite: { Args: { p_token: string }; Returns: string };
      rotate_feed_token: { Args: { p_member_id: string }; Returns: string };
      is_team_member: { Args: { p_team_id: string }; Returns: boolean };
      current_member_id: { Args: { p_team_id: string }; Returns: string | null };
      hash_token: { Args: { token: string }; Returns: string };
    };
    Enums: {
      team_status: TeamRow["status"];
      availability_state: AvailabilityRow["state"];
      schedule_status: ScheduleRow["status"];
      review_decision: ReviewRow["decision"];
    };
    CompositeTypes: Record<never, never>;
  };
};

/** Errors raised by the RPCs/triggers (Postgres `raise exception '<code>'`). */
export type DbErrorCode =
  | "not_signed_in"
  | "not_a_member"
  | "already_joined"
  | "invite_not_found"
  | "invite_claimed"
  | "email_mismatch"
  | "not_your_feed"
  | "not_your_homework"
  | "schedule_closed"
  | "wrong_team"
  | "team_full"
  /** v1.2: availability or homework changed while the team isn't collecting. */
  | "team_locked";
