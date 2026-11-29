/**
 * Validate and clamp rule params coming from the browser before they reach the database.
 * Wraps the registry's normalizeParams and adds the checks that need team context
 * (people must be on the team, weekdays must be 1-7, pairs must be two different people).
 */
import { normalizeParams } from "@/lib/rules/registry";
import type { FixedDay, ISOWeekday, MemberPair, RuleParams, RuleTemplateId } from "@/lib/types";

export function sanitizeParams<T extends RuleTemplateId>(
  templateId: T,
  params: unknown,
  memberIds: ReadonlySet<string>,
): RuleParams<T> {
  const clean = normalizeParams(templateId, params) as Record<string, unknown>;

  if (templateId === "W4") {
    const seen = new Set<string>();
    clean.fixedDays = (clean.fixedDays as unknown[]).flatMap((raw): FixedDay[] => {
      const r = raw as Partial<FixedDay> | null;
      const weekday = Number(r?.weekday);
      if (!r?.memberId || !memberIds.has(r.memberId)) return [];
      if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return [];
      const key = `${r.memberId}:${weekday}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ memberId: r.memberId, weekday: weekday as ISOWeekday }];
    });
  }

  if (templateId === "P1") {
    const seen = new Set<string>();
    clean.pairs = (clean.pairs as unknown[]).flatMap((raw): MemberPair[] => {
      if (!Array.isArray(raw) || raw.length !== 2) return [];
      const [a, b] = raw as [string, string];
      if (!memberIds.has(a) || !memberIds.has(b) || a === b) return [];
      const key = [a, b].sort().join(":");
      if (seen.has(key)) return [];
      seen.add(key);
      return [[a, b]];
    });
  }
  return clean as RuleParams<T>;
}
