"use server";

import { headers } from "next/headers";
import { nextPersonColor } from "@/lib/brand";
import { signupsPaused } from "@/lib/env";
import { clientIp, LIMIT, takeLimit } from "@/lib/limits";
import { isEmail, type Invitee } from "@/lib/data/invitees";
import { sendInviteMail } from "@/lib/data/mail";
import { asLimit, fail, toErrorCode, type ActionResult } from "@/lib/data/result";
import { getStore } from "@/lib/data/store";
import { weekStartForCountry } from "@/lib/i18n/format";
import { getPublicHolidays, listRegions } from "@/lib/holidays";
import { defaultRuleInstances } from "@/lib/rules/registry";
import { LIMITS } from "@/lib/types";

export async function listRegionsAction(
  country: string,
): Promise<Array<{ code: string; name: string }>> {
  if (!/^[A-Z]{2}$/.test(country)) return [];
  try {
    return listRegions(country);
  } catch {
    return [];
  }
}

export interface CreateTeamPayload {
  name: string;
  creatorName: string;
  year: number;
  country: string;
  region: string | null;
  coverage: { weekday: number; weekend: number; holiday: number };
  invitees: Invitee[];
}

export interface CreateTeamResult {
  teamId: string;
  invited: number;
  /** Names whose invite email could not be sent (they can be re-sent from settings). */
  failed: string[];
}

const coverageOk = (n: unknown) =>
  typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= LIMITS.maxCoverage;

export async function createTeamAction(
  input: CreateTeamPayload,
): Promise<ActionResult<CreateTeamResult>> {
  try {
    const name = input.name?.trim() ?? "";
    const creatorName = input.creatorName?.trim() ?? "";
    const valid =
      name.length >= 1 &&
      name.length <= 80 &&
      creatorName.length >= 1 &&
      creatorName.length <= 60 &&
      Number.isInteger(input.year) &&
      input.year >= LIMITS.minYear &&
      input.year <= LIMITS.maxYear &&
      /^[A-Z]{2}$/.test(input.country) &&
      coverageOk(input.coverage?.weekday) &&
      coverageOk(input.coverage?.weekend) &&
      coverageOk(input.coverage?.holiday) &&
      input.invitees.length < LIMITS.maxMembers &&
      input.invitees.every((i) => isEmail(i.email) && i.name.trim().length > 0);
    if (!valid) return { ok: false, error: "invalid_input" };
    if (signupsPaused()) return { ok: false, error: "signups_paused" };

    const store = getStore();
    const user = await store.getUser();
    if (!user) return { ok: false, error: "not_signed_in" };
    // 10 new teams per IP per day (5 per person per day is enforced in create_team).
    if (await takeLimit(LIMIT.teamIp, clientIp(await headers()))) {
      return { ok: false, error: "too_many_teams" };
    }

    const region = input.region || null;
    const teamId = await asLimit("too_many_teams", () =>
      store.createTeam({
        name,
        year: input.year,
        country: input.country,
        region,
        weekStart: weekStartForCountry(input.country),
        coverage: input.coverage,
        creatorName,
        creatorColor: nextPersonColor([]),
      }),
    );

    await store.insertRules(
      teamId,
      defaultRuleInstances().map((r) =>
        r.template_id === "C1" ? { ...r, params: { ...input.coverage } } : r,
      ),
    );
    let holidays: Array<{ date: string; name: string }> = [];
    try {
      holidays = getPublicHolidays(input.year, input.country, region);
    } catch (err) {
      console.warn("[new] holidays unavailable", err); // The team still works; add them on the rules page.
    }
    await store.insertHolidays(
      teamId,
      holidays.map((h) => ({ ...h, enabled: true })),
    );

    const used = [nextPersonColor([])];
    const failed: string[] = [];
    let invited = 0;
    for (const who of input.invitees) {
      const email = who.email.trim().toLowerCase();
      if (email === user.email) continue;
      try {
        const color = nextPersonColor(used);
        used.push(color);
        const { token } = await store.inviteMember(teamId, { name: who.name.trim(), email, color });
        invited++;
        const sent = await sendInviteMail({
          to: email,
          inviterName: creatorName,
          teamName: name,
          year: input.year,
          token,
        });
        if (!sent) failed.push(who.name);
      } catch (err) {
        console.warn("[new] invite failed", toErrorCode(err));
        failed.push(who.name);
      }
    }
    return { ok: true, data: { teamId, invited, failed } };
  } catch (err) {
    return fail(err);
  }
}
