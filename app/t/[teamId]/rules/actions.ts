"use server";

import { revalidatePath } from "next/cache";
import { saveCoverage } from "@/lib/data/coverage";
import { DbError, fail, type ActionResult } from "@/lib/data/result";
import { sanitizeParams } from "@/lib/data/rule-params";
import { getStore } from "@/lib/data/store";
import { canChooseHardness, isRuleTemplateId, RULE_TEMPLATES } from "@/lib/rules/registry";
import { isISODate } from "@/lib/data/iso";
import type { ActivityRow, RuleInstanceRow } from "@/lib/types";

async function actor(teamId: string) {
  const store = getStore(teamId);
  const me = await store.currentMember(teamId);
  if (!me) throw new DbError("not_a_member");
  return store;
}

async function feed(teamId: string): Promise<ActivityRow[]> {
  return getStore(teamId).listActivity(teamId, 60);
}

export interface RuleSaved {
  rule: RuleInstanceRow;
  activity: ActivityRow[];
}

/** Autosave for one rule card: any of params / on-off / strict-ideally. */
export async function saveRuleAction(input: {
  teamId: string;
  templateId: string;
  params?: unknown;
  enabled?: boolean;
  hard?: boolean;
}): Promise<ActionResult<RuleSaved>> {
  try {
    if (!isRuleTemplateId(input.templateId)) return { ok: false, error: "invalid_input" };
    const store = await actor(input.teamId);
    const template = RULE_TEMPLATES[input.templateId];
    const members = await store.listMembers(input.teamId);

    const patch: { params?: RuleInstanceRow["params"]; enabled?: boolean; hard?: boolean } = {};
    if (input.params !== undefined) {
      patch.params = sanitizeParams(
        input.templateId,
        input.params,
        new Set(members.map((m) => m.id)),
      );
    }
    if (typeof input.enabled === "boolean" && !template.alwaysOn) patch.enabled = input.enabled;
    // Only rules with a Strict / Ideally choice may flip; the rest are fixed.
    if (typeof input.hard === "boolean" && canChooseHardness(template)) {
      patch.hard = input.hard;
    }

    if (input.templateId === "C1" && patch.params) {
      const c = patch.params as { weekday: number; weekend: number; holiday: number };
      await saveCoverage(store, input.teamId, {
        coverage_weekday: c.weekday,
        coverage_weekend: c.weekend,
        coverage_holiday: c.holiday,
      });
    }
    const rule = await store.upsertRule(input.teamId, input.templateId, patch);
    revalidatePath(`/t/${input.teamId}`, "layout");
    return { ok: true, data: { rule, activity: await feed(input.teamId) } };
  } catch (err) {
    return fail(err);
  }
}

export async function toggleHolidayAction(input: {
  teamId: string;
  date: string;
  enabled: boolean;
}): Promise<ActionResult<{ activity: ActivityRow[] }>> {
  try {
    if (!isISODate(input.date)) return { ok: false, error: "invalid_input" };
    const store = await actor(input.teamId);
    await store.setHolidayEnabled(input.teamId, input.date, !!input.enabled);
    return { ok: true, data: { activity: await feed(input.teamId) } };
  } catch (err) {
    return fail(err);
  }
}

export async function addHolidayAction(input: {
  teamId: string;
  date: string;
  name: string;
}): Promise<ActionResult<{ activity: ActivityRow[] }>> {
  try {
    const name = input.name.trim();
    if (!isISODate(input.date) || !name || name.length > 120) {
      return { ok: false, error: "invalid_input" };
    }
    const store = await actor(input.teamId);
    const team = await store.getTeam(input.teamId);
    if (!team || !input.date.startsWith(`${team.year}-`)) {
      return { ok: false, error: "invalid_input" };
    }
    await store.upsertHoliday(input.teamId, { date: input.date, name, enabled: true });
    return { ok: true, data: { activity: await feed(input.teamId) } };
  } catch (err) {
    return fail(err);
  }
}

export async function removeHolidayAction(input: {
  teamId: string;
  date: string;
}): Promise<ActionResult<{ activity: ActivityRow[] }>> {
  try {
    if (!isISODate(input.date)) return { ok: false, error: "invalid_input" };
    const store = await actor(input.teamId);
    await store.removeHoliday(input.teamId, input.date);
    return { ok: true, data: { activity: await feed(input.teamId) } };
  } catch (err) {
    return fail(err);
  }
}
