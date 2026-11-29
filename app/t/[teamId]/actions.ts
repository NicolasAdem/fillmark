"use server";

import { after } from "next/server";
import { serverEnv } from "@/lib/env";
import { saveCoverage } from "@/lib/data/coverage";
import { isReviewable } from "@/lib/data/generate";
import {
  joinUrl,
  sendDraftReady,
  sendInviteMail,
  sendNudgeMail,
  sendTeamDeleted,
} from "@/lib/data/mail";
import { isEmail } from "@/lib/data/invitees";
import { planPatch, type PatchOp } from "@/lib/data/patch";
import { NUDGE_COOLDOWN_MS, nudgeAvailableAt } from "@/lib/data/progress";
import { asLimit, DbError, fail, type ActionResult } from "@/lib/data/result";
import { getStore } from "@/lib/data/store";
import type { GenerateSnapshot, NewSchedule } from "@/lib/data/types";
import { nextPersonColor } from "@/lib/brand";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import { addDays, todayISO } from "@/lib/dates";
import { formatDate } from "@/lib/i18n/format";
import { planNextYear } from "@/lib/data/next-year";
import type { ConflictPatch } from "@/lib/types";

const uuidish = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

async function actor(teamId: string, opts: { allowDeleted?: boolean } = {}) {
  // Visitors share the demo: refuse up front (before a solve is spent on it).
  if (teamId === DEMO_TEAM_ID) throw new DbError("demo_read_only");
  const store = getStore(teamId);
  const [me, team] = await Promise.all([store.currentMember(teamId), store.getTeam(teamId)]);
  if (!me || !team) throw new DbError("not_a_member");
  // A deleted team is frozen until someone presses Undo (v1.3).
  if (team.deleted_at && !opts.allowDeleted) throw new DbError("team_deleted");
  return { store, me, team };
}

/* ------------------------------- homework -------------------------------- */

export async function nudgeAction(input: {
  teamId: string;
  memberId: string;
}): Promise<ActionResult<{ nextAt: number }>> {
  try {
    const { store, me } = await actor(input.teamId);
    const [team, members, activity] = await Promise.all([
      store.getTeam(input.teamId),
      store.listMembers(input.teamId),
      store.listActivity(input.teamId, 300),
    ]);
    const target = members.find((m) => m.id === input.memberId);
    if (!team || !target || target.id === me.id || target.submitted_at) {
      return { ok: false, error: "invalid_input" };
    }
    const last = activity.find(
      (a) => a.action === "member.nudged" && a.details.member_id === target.id,
    );
    const now = Date.now();
    const wait = nudgeAvailableAt(last?.created_at, now);
    if (wait) return { ok: false, error: "too_soon", detail: String(wait) };

    const url = target.joined_at
      ? `${serverEnv.appUrl()}/t/${team.id}/availability`
      : joinUrl(await asLimit("too_many_invites", () => store.reissueInvite(target.id)));
    const sent = await sendNudgeMail({
      to: target.email,
      name: target.name,
      fromName: me.name,
      teamName: team.name,
      year: team.year,
      url,
    });
    if (!sent) return { ok: false, error: "unknown" };
    await store.logActivity(team.id, "member.nudged", { member_id: target.id, name: target.name });
    return { ok: true, data: { nextAt: now + NUDGE_COOLDOWN_MS } };
  } catch (err) {
    return fail(err);
  }
}

/* -------------------------------- generate ------------------------------- */

export async function prepareGenerateAction(
  teamId: string,
): Promise<ActionResult<GenerateSnapshot>> {
  try {
    const { store, me } = await actor(teamId);
    const [team, members, availability, holidays, rules, coverageOverrides, previous] =
      await Promise.all([
        store.getTeam(teamId),
        store.listMembers(teamId),
        store.listAvailability(teamId),
        store.listHolidays(teamId),
        store.listRules(teamId),
        store.listCoverageOverrides(teamId),
        store.latestSchedule(teamId, { reviewableOnly: true }),
      ]);
    if (!team) return { ok: false, error: "not_a_member" };
    return {
      ok: true,
      data: {
        team,
        members,
        availability,
        holidays,
        rules,
        coverageOverrides,
        previous: previous
          ? { id: previous.id, version: previous.version, assignments: previous.assignments }
          : null,
        meId: me.id,
      },
    };
  } catch (err) {
    return fail(err);
  }
}

export async function saveScheduleAction(input: {
  teamId: string;
  record: NewSchedule;
}): Promise<ActionResult<{ scheduleId: string; version: number; reviewable: boolean }>> {
  try {
    const { store } = await actor(input.teamId);
    const status = input.record?.rules_snapshot?.solveStatus;
    if (!status || typeof input.record.assignments !== "object") {
      return { ok: false, error: "invalid_input" };
    }
    // Always a draft. Relaxed / infeasible results are saved so people can see why, but
    // rules_snapshot.solveStatus marks them unreviewable (nobody can approve them).
    const schedule = await store.insertSchedule(input.teamId, input.record);
    const reviewable = isReviewable(status);
    if (reviewable) {
      await store.updateTeam(input.teamId, { status: "review" });
      // Tell everyone the draft is ready, after the response.
      const [team, members] = await Promise.all([
        store.getTeam(input.teamId),
        store.listMembers(input.teamId),
      ]);
      if (team) {
        after(() =>
          sendDraftReady({
            teamId: team.id,
            teamName: team.name,
            year: team.year,
            version: schedule.version,
            scheduleId: schedule.id,
            to: members.map((m) => m.email),
          }),
        );
      }
    }
    return { ok: true, data: { scheduleId: schedule.id, version: schedule.version, reviewable } };
  } catch (err) {
    return fail(err);
  }
}

export async function applyPatchAction(input: {
  teamId: string;
  patch: ConflictPatch;
}): Promise<ActionResult> {
  try {
    const { store, me } = await actor(input.teamId);
    const [team, rules, holidays] = await Promise.all([
      store.getTeam(input.teamId),
      store.listRules(input.teamId),
      store.listHolidays(input.teamId),
    ]);
    if (!team) return { ok: false, error: "not_a_member" };
    const ops: PatchOp[] = planPatch(input.patch, { team, rules, holidays });
    if (!ops.length) return { ok: false, error: "patch_not_applicable" };
    for (const op of ops) {
      switch (op.op) {
        case "rule":
          await store.upsertRule(input.teamId, op.templateId, op.update);
          break;
        case "coverage":
          await saveCoverage(store, input.teamId, op.update);
          break;
        case "override":
          await store.setCoverageOverrides(input.teamId, op.dates, op.required);
          break;
        case "holiday":
          await store.setHolidayEnabled(input.teamId, op.date, op.enabled);
          break;
        case "availability":
          if (op.memberId !== me.id) return { ok: false, error: "not_a_member" };
          await store.paint(op.memberId, op.dates, op.state);
          break;
      }
    }
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/* -------------------------------- settings ------------------------------- */

export async function renameTeamAction(input: {
  teamId: string;
  name: string;
}): Promise<ActionResult> {
  try {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 80) return { ok: false, error: "invalid_input" };
    const { store } = await actor(input.teamId);
    await store.updateTeam(input.teamId, { name });
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function addMemberAction(input: {
  teamId: string;
  name: string;
  email: string;
}): Promise<ActionResult<{ emailed: boolean }>> {
  try {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    if (!name || name.length > 60 || !isEmail(email)) return { ok: false, error: "invalid_input" };
    const { store, me } = await actor(input.teamId);
    const [team, members] = await Promise.all([
      store.getTeam(input.teamId),
      store.listMembers(input.teamId),
    ]);
    if (!team) return { ok: false, error: "not_a_member" };
    if (members.some((m) => m.email === email)) return { ok: false, error: "invalid_input" };
    const color = nextPersonColor(members.map((m) => m.color));
    const { token } = await asLimit("too_many_invites", () =>
      store.inviteMember(team.id, { name, email, color }),
    );
    const emailed = await sendInviteMail({
      to: email,
      inviterName: me.name,
      teamName: team.name,
      year: team.year,
      token,
    });
    return { ok: true, data: { emailed } };
  } catch (err) {
    return fail(err);
  }
}

export async function removeMemberAction(input: {
  teamId: string;
  memberId: string;
}): Promise<ActionResult> {
  try {
    if (!uuidish(input.memberId)) return { ok: false, error: "invalid_input" };
    const { store, me } = await actor(input.teamId);
    if (input.memberId === me.id) return { ok: false, error: "invalid_input" };
    const members = await store.listMembers(input.teamId);
    if (!members.some((m) => m.id === input.memberId)) return { ok: false, error: "invalid_input" };
    await store.removeMember(input.memberId);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function resendInviteAction(input: {
  teamId: string;
  memberId: string;
}): Promise<ActionResult<{ emailed: boolean }>> {
  try {
    const { store, me } = await actor(input.teamId);
    const [team, members] = await Promise.all([
      store.getTeam(input.teamId),
      store.listMembers(input.teamId),
    ]);
    const target = members.find((m) => m.id === input.memberId);
    if (!team || !target || target.user_id) return { ok: false, error: "invalid_input" };
    const token = await asLimit("too_many_invites", () => store.reissueInvite(target.id));
    const emailed = await sendInviteMail({
      to: target.email,
      inviterName: me.name,
      teamName: team.name,
      year: team.year,
      token,
    });
    return { ok: true, data: { emailed } };
  } catch (err) {
    return fail(err);
  }
}

/* ------------------------------ v1.3 lifecycle ----------------------------- */

/** Leave the team (the last person out takes it with them). */
export async function leaveTeamAction(input: { teamId: string }): Promise<ActionResult> {
  try {
    const { store } = await actor(input.teamId, { allowDeleted: true });
    await store.leaveTeam(input.teamId);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Soft-delete: type the name to confirm; everyone is emailed; Undo for 7 days. */
export async function deleteTeamAction(input: {
  teamId: string;
  confirmName: string;
}): Promise<ActionResult> {
  try {
    const { store, me, team } = await actor(input.teamId);
    const members = await store.listMembers(input.teamId);
    await store.deleteTeam(input.teamId, input.confirmName ?? "");
    const until = formatDate(addDays(todayISO(), 7), "full", team.country);
    after(() =>
      sendTeamDeleted({
        teamId: team.id,
        teamName: team.name,
        year: team.year,
        byName: me.name,
        until,
        to: members.map((m) => m.email),
      }),
    );
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function restoreTeamAction(input: { teamId: string }): Promise<ActionResult> {
  try {
    const { store } = await actor(input.teamId, { allowDeleted: true });
    await store.restoreTeam(input.teamId);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** "Plan {year+1}": same people and rules, next year's holidays, invites for everyone. */
export async function planNextYearAction(input: {
  teamId: string;
}): Promise<ActionResult<{ teamId: string; notEmailed: string[] }>> {
  try {
    const { store, me, team } = await actor(input.teamId);
    const data = await planNextYear(store, team, me);
    return { ok: true, data };
  } catch (err) {
    return fail(err);
  }
}
