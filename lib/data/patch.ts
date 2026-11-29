/**
 * One-click conflict fixes. The solver (and precheck) propose a `ConflictPatch`; this turns
 * it into the database writes that apply it. Pure, so it is unit tested.
 */
import { isWeekend } from "@/lib/dates";
import type {
  ConflictPatch,
  HolidayRow,
  ISODate,
  RuleInstanceRow,
  RuleTemplateId,
  TeamRow,
  UUID,
} from "@/lib/types";

export type DayCategory = "weekday" | "weekend" | "holiday";

export type PatchOp =
  | {
      op: "rule";
      ruleId: string;
      templateId: RuleTemplateId;
      update: { params?: RuleInstanceRow["params"]; enabled?: boolean; hard?: boolean };
    }
  /** Team-wide numbers per kind of day (teams.coverage_*), from the C1 rule. */
  | { op: "coverage"; update: Partial<Pick<TeamRow, `coverage_${DayCategory}`>> }
  /** Specific dates (coverage_overrides, v1.1), from a `coverage` patch. */
  | { op: "override"; dates: ISODate[]; required: number }
  | { op: "holiday"; date: ISODate; enabled: boolean }
  | { op: "availability"; memberId: UUID; dates: ISODate[]; state: "A" | "U" | "PW" | "PN" };

export interface PatchContext {
  team: Pick<TeamRow, "coverage_weekday" | "coverage_weekend" | "coverage_holiday">;
  rules: RuleInstanceRow[];
  holidays: Pick<HolidayRow, "date" | "enabled">[];
}

export function categoryOf(date: ISODate, holidays: PatchContext["holidays"]): DayCategory {
  if (holidays.some((h) => h.enabled && h.date === date)) return "holiday";
  return isWeekend(date) ? "weekend" : "weekday";
}

export function planPatch(patch: ConflictPatch, ctx: PatchContext): PatchOp[] {
  switch (patch.kind) {
    case "rule": {
      const rule = ctx.rules.find((r) => r.id === patch.ruleId);
      if (!rule) return [];
      if (rule.template_id === "C1" && patch.params) {
        // C1's numbers live in teams.coverage_* (SPEC 5.2); its row keeps only `hard`.
        const coverage: Extract<PatchOp, { op: "coverage" }>["update"] = {};
        for (const c of ["weekday", "weekend", "holiday"] as const) {
          const n = patch.params[c];
          if (typeof n === "number") coverage[`coverage_${c}`] = n;
        }
        const ops: PatchOp[] = Object.keys(coverage).length
          ? [{ op: "coverage", update: coverage }]
          : [];
        if (patch.enabled !== undefined || patch.hard !== undefined) {
          ops.push({
            op: "rule",
            ruleId: rule.id,
            templateId: rule.template_id,
            update: {
              ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
              ...(patch.hard !== undefined ? { hard: patch.hard } : {}),
            },
          });
        }
        return ops;
      }
      const update: Extract<PatchOp, { op: "rule" }>["update"] = {};
      if (patch.enabled !== undefined) update.enabled = patch.enabled;
      if (patch.hard !== undefined) update.hard = patch.hard;
      if (patch.params) {
        update.params = {
          ...(rule.params as object),
          ...patch.params,
        } as RuleInstanceRow["params"];
      }
      return Object.keys(update).length
        ? [{ op: "rule", ruleId: rule.id, templateId: rule.template_id, update }]
        : [];
    }
    case "coverage":
      // v1.1: a fix on specific dates pins exactly those dates (coverage_overrides). To
      // change a whole kind of day, the fix is a C1 rule patch instead (see above).
      return patch.dates.length
        ? [{ op: "override", dates: [...new Set(patch.dates)], required: patch.required }]
        : [];
    case "holiday":
      return [{ op: "holiday", date: patch.date, enabled: patch.enabled }];
    case "availability":
      return patch.dates.length
        ? [{ op: "availability", memberId: patch.memberId, dates: patch.dates, state: patch.state }]
        : [];
  }
}

/** Can this person apply the fix themselves? Nobody else's days can be painted for them. */
export function canApply(patch: ConflictPatch, meId: string | null): boolean {
  return patch.kind !== "availability" || (meId !== null && patch.memberId === meId);
}
