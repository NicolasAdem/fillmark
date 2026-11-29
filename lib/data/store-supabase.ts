/**
 * Supabase-backed store. Acts as the signed-in person (server client + session cookie), so
 * row-level security applies to everything. Team creation, invites and joining use the
 * database functions from the init migration; activity rows for rules, holidays and team
 * settings are written by triggers.
 */
import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  HolidayRow,
  Json,
  ReviewRow,
  RuleInstanceRow,
  ScheduleRow,
  TeamRow,
} from "@/lib/types";
import { DbError, toErrorCode } from "./result";
import type { Store } from "./store";
import type { MemberSummary } from "./types";

const MEMBER_COLUMNS = "id, name, color, email, submitted_at, joined_at, user_id" as const;

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type Res<T> = { data: T; error: { message: string } | null };

/** Unwrap a response; a missing payload is an error (use for rpc/single rows). */
function check<T>(res: Res<T>): NonNullable<T> {
  if (res.error) throw new DbError(toErrorCode(res.error), res.error.message);
  if (res.data === null || res.data === undefined) throw new DbError("unknown", "empty response");
  return res.data;
}

/** Unwrap a write or optional read: null is fine. */
function done<T>(res: Res<T>): T {
  if (res.error) throw new DbError(toErrorCode(res.error), res.error.message);
  return res.data;
}

/** Unwrap a list: null becomes []. */
function list<T>(res: Res<T[] | null>): T[] {
  return done(res) ?? [];
}

export function supabaseStore(): Store {
  let clientPromise: Promise<Client> | null = null;
  const sb = () => (clientPromise ??= createSupabaseServerClient());

  const store: Store = {
    kind: "supabase",

    async getUser() {
      const { data } = await (await sb()).auth.getUser();
      const u = data.user;
      return u?.email ? { id: u.id, email: u.email.toLowerCase() } : null;
    },

    async getTeam(teamId) {
      const res = await (await sb()).from("teams").select("*").eq("id", teamId).maybeSingle();
      return (done(res) as TeamRow | null) ?? null;
    },

    async createTeam(input) {
      const res = await (
        await sb()
      ).rpc("create_team", {
        p_name: input.name,
        p_year: input.year,
        p_country: input.country,
        p_member_name: input.creatorName,
        p_region: input.region,
        p_week_start: input.weekStart,
        p_coverage_weekday: input.coverage.weekday,
        p_coverage_weekend: input.coverage.weekend,
        p_coverage_holiday: input.coverage.holiday,
        p_member_color: input.creatorColor,
      });
      return check(res);
    },

    async updateTeam(teamId, patch) {
      done(await (await sb()).from("teams").update(patch).eq("id", teamId));
    },

    async listMembers(teamId) {
      const res = await (
        await sb()
      )
        .from("members")
        .select(MEMBER_COLUMNS)
        .eq("team_id", teamId)
        .order("joined_at", { ascending: true, nullsFirst: false });
      return list(res) as MemberSummary[];
    },

    async currentMember(teamId) {
      const user = await store.getUser();
      if (!user) return null;
      const members = await store.listMembers(teamId);
      return members.find((m) => m.user_id === user.id) ?? null;
    },

    async inviteMember(teamId, who) {
      const res = await (
        await sb()
      ).rpc("invite_member", {
        p_team_id: teamId,
        p_name: who.name,
        p_email: who.email,
        p_color: who.color,
      });
      const row = list(res)[0];
      if (!row) throw new DbError("unknown");
      return { memberId: row.member_id, token: row.token };
    },

    async reissueInvite(memberId) {
      return check(await (await sb()).rpc("reissue_invite", { p_member_id: memberId }));
    },

    async removeMember(memberId) {
      done(await (await sb()).from("members").delete().eq("id", memberId));
    },

    async invitePreview(token) {
      const row = list(await (await sb()).rpc("invite_preview", { p_token: token }))[0];
      if (!row) return null;
      return {
        teamId: row.team_id,
        teamName: row.team_name,
        teamYear: row.team_year,
        memberId: row.member_id,
        memberName: row.member_name,
        memberEmail: row.member_email,
        memberColor: row.member_color,
        alreadyJoined: row.already_joined,
      };
    },

    async acceptInvite(token) {
      return check(await (await sb()).rpc("accept_invite", { p_token: token }));
    },

    async listRules(teamId) {
      const res = await (await sb()).from("rule_instances").select("*").eq("team_id", teamId);
      return list(res) as RuleInstanceRow[];
    },

    async insertRules(teamId, rows) {
      done(
        await (
          await sb()
        )
          .from("rule_instances")
          .insert(rows.map((r) => ({ ...r, team_id: teamId }))),
      );
    },

    async upsertRule(teamId, templateId, patch) {
      const res = await (
        await sb()
      )
        .from("rule_instances")
        .update({
          ...(patch.params !== undefined ? { params: patch.params } : {}),
          ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          ...(patch.hard !== undefined ? { hard: patch.hard } : {}),
        })
        .eq("team_id", teamId)
        .eq("template_id", templateId)
        .select("*")
        .maybeSingle();
      const row = done(res) as RuleInstanceRow | null;
      if (!row) throw new DbError("invalid_input", "rule missing");
      return row;
    },

    async listHolidays(teamId) {
      const res = await (
        await sb()
      )
        .from("holidays")
        .select("*")
        .eq("team_id", teamId)
        .order("date");
      return list(res);
    },

    async insertHolidays(teamId, rows) {
      if (!rows.length) return;
      done(
        await (await sb()).from("holidays").insert(rows.map((r) => ({ ...r, team_id: teamId }))),
      );
    },

    async upsertHoliday(teamId, row) {
      done(
        await (
          await sb()
        )
          .from("holidays")
          .upsert({ ...row, team_id: teamId }, { onConflict: "team_id,date" }),
      );
    },

    async setHolidayEnabled(teamId, date, enabled) {
      done(
        await (
          await sb()
        )
          .from("holidays")
          .update({ enabled })
          .eq("team_id", teamId)
          .eq("date", date),
      );
    },

    async removeHoliday(teamId, date) {
      done(await (await sb()).from("holidays").delete().eq("team_id", teamId).eq("date", date));
    },

    async listAvailability(teamId) {
      const client = await sb();
      const members = list(await client.from("members").select("id").eq("team_id", teamId));
      const ids = members.map((m) => m.id);
      if (!ids.length) return [];
      // PostgREST caps a response at 1000 rows by default: page through.
      const out: Array<{ member_id: string; date: string; state: "U" | "PW" | "PN" }> = [];
      for (let from = 0; ; from += 1000) {
        const page = list(
          await client
            .from("availability")
            .select("*")
            .in("member_id", ids)
            .order("member_id")
            .order("date")
            .range(from, from + 999),
        );
        out.push(...page);
        if (page.length < 1000) break;
      }
      return out;
    },

    async listCoverageOverrides(teamId) {
      const res = await (
        await sb()
      )
        .from("coverage_overrides")
        .select("*")
        .eq("team_id", teamId)
        .order("date");
      return list(res);
    },

    async setCoverageOverrides(teamId, dates, required) {
      const unique = [...new Set(dates)];
      if (!unique.length) return;
      const client = await sb();
      if (required === null) {
        done(
          await client.from("coverage_overrides").delete().eq("team_id", teamId).in("date", unique),
        );
        return;
      }
      // The table's trigger writes one activity row per date that actually changed.
      done(
        await client.from("coverage_overrides").upsert(
          unique.map((date) => ({ team_id: teamId, date, required })),
          { onConflict: "team_id,date" },
        ),
      );
    },

    async saveAvailability(memberId, diff) {
      const client = await sb();
      if (diff.upserts.length) {
        done(
          await client.from("availability").upsert(
            diff.upserts.map((u) => ({ member_id: memberId, date: u.date, state: u.state })),
            { onConflict: "member_id,date" },
          ),
        );
      }
      if (diff.deletes.length) {
        done(
          await client
            .from("availability")
            .delete()
            .eq("member_id", memberId)
            .in("date", diff.deletes),
        );
      }
    },

    async setSubmitted(memberId, at) {
      // RLS + guard_member_update: only the person themselves (else `not_your_homework`).
      done(await (await sb()).from("members").update({ submitted_at: at }).eq("id", memberId));
    },

    async paint(memberId, dates, state) {
      const client = await sb();
      done(await client.from("availability").delete().eq("member_id", memberId).in("date", dates));
      if (state !== "A") {
        done(
          await client
            .from("availability")
            .insert(dates.map((date) => ({ member_id: memberId, date, state }))),
        );
      }
    },

    async latestSchedule(teamId, opts) {
      const res = await (
        await sb()
      )
        .from("schedules")
        .select("*")
        .eq("team_id", teamId)
        .order("version", { ascending: false })
        .limit(opts?.reviewableOnly ? 20 : 1);
      const rows = list(res) as ScheduleRow[];
      if (!opts?.reviewableOnly) return rows[0] ?? null;
      return (
        rows.find((s) => {
          const st = s.rules_snapshot?.solveStatus;
          return st === "optimal" || st === "feasible";
        }) ?? null
      );
    },

    async listSchedules(teamId) {
      const res = await (
        await sb()
      )
        .from("schedules")
        .select("*")
        .eq("team_id", teamId)
        .order("version", { ascending: true });
      return list(res) as ScheduleRow[];
    },

    async approvedSchedule(teamId) {
      const res = await (
        await sb()
      )
        .from("schedules")
        .select("*")
        .eq("team_id", teamId)
        .eq("status", "approved")
        .order("version", { ascending: false })
        .limit(1);
      return (list(res) as ScheduleRow[])[0] ?? null;
    },

    async rotateFeedToken(memberId) {
      return check(await (await sb()).rpc("rotate_feed_token", { p_member_id: memberId }));
    },

    async revokeFeed(memberId) {
      done(
        await (
          await sb()
        )
          .from("calendar_feeds")
          .update({ revoked_at: new Date().toISOString() })
          .eq("member_id", memberId)
          .is("revoked_at", null),
      );
    },

    async activeFeed(memberId) {
      const res = await (
        await sb()
      )
        .from("calendar_feeds")
        .select("created_at")
        .eq("member_id", memberId)
        .is("revoked_at", null)
        .maybeSingle();
      const row = done(res) as { created_at: string } | null;
      return row ? { createdAt: row.created_at } : null;
    },

    async resolveFeed(tokenHash) {
      // Calendar apps send no session, so this one read uses the service role. It is keyed by
      // the hash of a secret token and returns only what the feed prints.
      const admin = createSupabaseAdminClient();
      const feed = done(
        await admin
          .from("calendar_feeds")
          .select("member_id")
          .eq("token_hash", tokenHash)
          .is("revoked_at", null)
          .maybeSingle(),
      );
      if (!feed) return null;
      const member = done(
        await admin.from("members").select("id, team_id").eq("id", feed.member_id).maybeSingle(),
      );
      if (!member) return null;
      const [team, members, holidays, schedules] = await Promise.all([
        admin.from("teams").select("*").eq("id", member.team_id).maybeSingle(),
        admin
          .from("members")
          .select(MEMBER_COLUMNS)
          .eq("team_id", member.team_id)
          .order("joined_at"),
        admin.from("holidays").select("*").eq("team_id", member.team_id).order("date"),
        admin
          .from("schedules")
          .select("*")
          .eq("team_id", member.team_id)
          .eq("status", "approved")
          .order("version", { ascending: false })
          .limit(1),
      ]);
      const teamRow = done(team) as TeamRow | null;
      if (!teamRow || teamRow.deleted_at) return null;
      return {
        memberId: member.id,
        team: teamRow,
        members: list(members) as MemberSummary[],
        holidays: list(holidays) as HolidayRow[],
        schedule: (list(schedules) as ScheduleRow[])[0] ?? null,
      };
    },

    async insertSchedule(teamId, row) {
      const res = await (
        await sb()
      )
        .from("schedules")
        .insert({ team_id: teamId, ...row })
        .select("*")
        .single();
      return check(res) as ScheduleRow;
    },

    async listReviews(teamId) {
      const client = await sb();
      const schedules = list(await client.from("schedules").select("id").eq("team_id", teamId));
      if (!schedules.length) return [];
      const res = await client
        .from("reviews")
        .select("*")
        .in(
          "schedule_id",
          schedules.map((s) => s.id),
        );
      return list(res) as ReviewRow[];
    },

    async submitReview(scheduleId, input) {
      const client = await sb();
      const schedule = check(
        await client.from("schedules").select("team_id").eq("id", scheduleId).maybeSingle(),
      );
      const member = await store.currentMember(schedule.team_id);
      if (!member) throw new DbError("not_a_member");
      // The database guards the rest (draft only, comment required) and moves the schedule
      // and team to rejected / approved with its triggers.
      done(
        await client.from("reviews").upsert(
          {
            schedule_id: scheduleId,
            member_id: member.id,
            decision: input.decision,
            reason_category: input.decision === "changes" ? input.reason : null,
            comment: input.decision === "changes" ? input.comment : null,
          },
          { onConflict: "schedule_id,member_id" },
        ),
      );
      const after = check(
        await client.from("schedules").select("status").eq("id", scheduleId).single(),
      );
      return { scheduleStatus: after.status };
    },

    async listActivity(teamId, limit = 50) {
      const res = await (
        await sb()
      )
        .from("activity")
        .select("*")
        .eq("team_id", teamId)
        .order("id", { ascending: false })
        .limit(limit);
      return list(res);
    },

    async lastActivity(teamId, action, memberId) {
      let query = (await sb())
        .from("activity")
        .select("*")
        .eq("team_id", teamId)
        .eq("action", action);
      if (memberId !== undefined) query = query.eq("member_id", memberId);
      const rows = list(await query.order("id", { ascending: false }).limit(1));
      return rows[0] ?? null;
    },

    async listMyTeams() {
      const user = await store.getUser();
      if (!user) return [];
      const client = await sb();
      // RLS shows teammates' rows too: keep only yours.
      const mine = list(
        await client.from("members").select("id, team_id, user_id").eq("user_id", user.id),
      );
      if (!mine.length) return [];
      const teams = list(
        await client
          .from("teams")
          .select("*")
          .in(
            "id",
            mine.map((m) => m.team_id),
          ),
      ) as TeamRow[];
      const byId = new Map(teams.map((t) => [t.id, t]));
      return mine.flatMap((m) => {
        const team = byId.get(m.team_id);
        return team ? [{ team, memberId: m.id, joined: true }] : [];
      });
    },

    async claimInvites() {
      return check(await (await sb()).rpc("claim_invites"));
    },

    async leaveTeam(teamId) {
      done(await (await sb()).rpc("leave_team", { p_team_id: teamId }));
    },

    async deleteTeam(teamId, confirmName) {
      done(
        await (await sb()).rpc("delete_team", { p_team_id: teamId, p_confirm_name: confirmName }),
      );
    },

    async restoreTeam(teamId) {
      done(await (await sb()).rpc("restore_team", { p_team_id: teamId }));
    },

    async planNextYear(teamId, history) {
      const rows = list(
        await (
          await sb()
        ).rpc("plan_next_year", { p_team_id: teamId, p_history: history as unknown as Json }),
      );
      const first = rows[0];
      if (!first) throw new DbError("unknown", "plan_next_year returned nothing");
      return {
        teamId: first.new_team_id,
        people: rows.map((r) => ({
          oldMemberId: r.old_member_id,
          newMemberId: r.new_member_id,
          email: r.email,
          name: r.name,
          token: r.token,
        })),
      };
    },

    async teamYears(teamId) {
      const rows = list(await (await sb()).rpc("team_years", { p_team_id: teamId }));
      return rows.map((r) => ({ teamId: r.team_id, year: r.year, name: r.name, joined: r.joined }));
    },

    async exportMyData() {
      return check(await (await sb()).rpc("export_my_data"));
    },

    async deleteMyAccountData() {
      done(await (await sb()).rpc("delete_my_account_data"));
    },

    async logActivity(teamId, action, details) {
      const member = await store.currentMember(teamId);
      if (!member) throw new DbError("not_a_member");
      done(
        await (await sb()).from("activity").insert({
          team_id: teamId,
          member_id: member.id,
          action,
          details: details as Record<string, Json>,
        }),
      );
    },
  };
  return store;
}
