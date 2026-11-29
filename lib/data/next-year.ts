/**
 * "Plan {year+1}" (v1.3). Server-only. On an approved team: a new team for next year with
 * the same people (everyone but you gets an invite to paint), the same rules (member ids in
 * W4 fixed days and P1 pairs are mapped to the new rows), next year's public holidays from
 * date-holidays (days you switched off this year stay off), and this year's counts as
 * history for fairness notes.
 */
import "server-only";
import { getPublicHolidays } from "@/lib/holidays";
import type { RuleInstanceRow, ScheduleRow, TeamHistory, TeamRow } from "@/lib/types";
import { sendInviteMail } from "./mail";
import { DbError } from "./result";
import type { Store } from "./store";
import type { MemberSummary } from "./types";

/** This year's per-person counts, keyed by email (member ids change between years). */
export function historyFrom(
  team: Pick<TeamRow, "id" | "year">,
  schedule: Pick<ScheduleRow, "version" | "stats"> | null,
  members: ReadonlyArray<Pick<MemberSummary, "id" | "name" | "email">>,
): TeamHistory {
  if (!schedule) return {};
  const byEmail: NonNullable<TeamHistory["previous"]>["byEmail"] = {};
  for (const m of members) {
    const s = schedule.stats[m.id];
    if (!s) continue;
    byEmail[m.email] = { name: m.name, total: s.total, weekends: s.weekends, holidays: s.holidays };
  }
  return { previous: { teamId: team.id, year: team.year, version: schedule.version, byEmail } };
}

/** Copy rules to the new team, pointing member-specific params at the new member rows. */
export function remapRules(
  rules: readonly RuleInstanceRow[],
  idMap: ReadonlyMap<string, string>,
): Array<Omit<RuleInstanceRow, "id" | "team_id">> {
  return rules.map((r) => {
    const base = { template_id: r.template_id, enabled: r.enabled, hard: r.hard };
    if (r.template_id === "W4") {
      const p = r.params as RuleInstanceRow<"W4">["params"];
      const fixedDays = p.fixedDays.flatMap((f) => {
        const memberId = idMap.get(f.memberId);
        return memberId ? [{ ...f, memberId }] : [];
      });
      return { ...base, params: { ...p, fixedDays } } as Omit<RuleInstanceRow, "id" | "team_id">;
    }
    if (r.template_id === "P1") {
      const p = r.params as RuleInstanceRow<"P1">["params"];
      const pairs = p.pairs.flatMap(([a, b]) => {
        const x = idMap.get(a);
        const y = idMap.get(b);
        return x && y ? [[x, y] as [string, string]] : [];
      });
      return { ...base, params: { ...p, pairs } } as Omit<RuleInstanceRow, "id" | "team_id">;
    }
    return { ...base, params: r.params } as Omit<RuleInstanceRow, "id" | "team_id">;
  });
}

export async function planNextYear(
  store: Store,
  team: TeamRow,
  me: MemberSummary,
): Promise<{ teamId: string; notEmailed: string[] }> {
  if (team.status !== "approved") throw new DbError("not_approved");
  const [members, schedule, rules, holidays] = await Promise.all([
    store.listMembers(team.id),
    store.approvedSchedule(team.id),
    store.listRules(team.id),
    store.listHolidays(team.id),
  ]);
  const plan = await store.planNextYear(team.id, historyFrom(team, schedule, members));
  const idMap = new Map(plan.people.map((p) => [p.oldMemberId, p.newMemberId]));
  const year = team.year + 1;

  await store.insertRules(plan.teamId, remapRules(rules, idMap));

  // Days the team switched off this year stay off next year (matched by name).
  const off = new Set(holidays.filter((h) => !h.enabled).map((h) => h.name));
  let next: Array<{ date: string; name: string }> = [];
  try {
    next = getPublicHolidays(year, team.country, team.region);
  } catch (err) {
    console.warn("[next-year] holidays unavailable", err); // add them on the rules page
  }
  await store.insertHolidays(
    plan.teamId,
    next.map((h) => ({ ...h, enabled: !off.has(h.name) })),
  );

  const notEmailed: string[] = [];
  for (const p of plan.people) {
    if (!p.token) continue;
    const sent = await sendInviteMail({
      to: p.email,
      inviterName: me.name,
      teamName: team.name,
      year,
      token: p.token,
    });
    if (!sent) notEmailed.push(p.name);
  }
  return { teamId: plan.teamId, notEmailed };
}
