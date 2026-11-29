/**
 * Apply a ConflictPatch to a SolveRequest in memory: what "one click" does, without the
 * database round trip. The solver uses it to build a good warm start for the elastic solve;
 * the UI may use it to preview a fix. Pure, browser-safe.
 */
import type { ConflictPatch, Json, RuleParamsMap, SolveRequest, SolveRule } from "@/lib/types";

export function applyPatch(req: SolveRequest, patch: ConflictPatch): SolveRequest {
  switch (patch.kind) {
    case "rule": {
      const rules = req.rules
        .filter((r) => !(r.id === patch.ruleId && patch.enabled === false))
        .map((r): SolveRule => {
          if (r.id !== patch.ruleId) return r;
          const params = patch.params
            ? ({
                ...(r.params as Record<string, unknown>),
                ...(patch.params as Record<string, Json>),
              } as SolveRule["params"])
            : r.params;
          return { ...r, params, hard: patch.hard ?? r.hard };
        });
      return { ...req, rules };
    }
    case "coverage": {
      const dates = new Set(patch.dates);
      return {
        ...req,
        days: req.days.map((d) => (dates.has(d.date) ? { ...d, required: patch.required } : d)),
      };
    }
    case "holiday": {
      if (patch.enabled) return req;
      const c1 = req.rules.find((r) => r.templateId === "C1")?.params as
        RuleParamsMap["C1"] | undefined;
      return {
        ...req,
        days: req.days.map((d) => {
          if (d.date !== patch.date || !d.holidayName) return d;
          const { holidayName: _drop, ...rest } = d;
          return c1 ? { ...rest, required: d.isWeekend ? c1.weekend : c1.weekday } : rest;
        }),
      };
    }
    case "availability": {
      const marks = { ...(req.availability[patch.memberId] ?? {}) };
      for (const date of patch.dates) {
        if (patch.state === "A") delete marks[date];
        else marks[date] = patch.state;
      }
      return { ...req, availability: { ...req.availability, [patch.memberId]: marks } };
    }
  }
}

export function applyPatches(req: SolveRequest, patches: readonly ConflictPatch[]): SolveRequest {
  return patches.reduce(applyPatch, req);
}
