import { describe, expect, it } from "vitest";
import messages from "@/messages/en.json";
import { RULE_TEMPLATE_IDS } from "@/lib/types";
import { validateDef } from "@/lib/validate";
import {
  canChooseHardness,
  defaultParams,
  defaultRuleInstances,
  messageKey,
  normalizeParams,
  RULE_TEMPLATE_LIST,
  RULE_TEMPLATES,
} from "./registry";

const lookup = (path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], messages);

describe("rule registry", () => {
  it("covers every v1 template id, in order", () => {
    expect(RULE_TEMPLATE_LIST.map((t) => t.id)).toEqual([...RULE_TEMPLATE_IDS]);
    expect(RULE_TEMPLATE_LIST).toHaveLength(12); // 11 brief lines; A2/A3 split into 2 templates
  });

  it.each(RULE_TEMPLATE_LIST.map((t) => [t.id, t] as const))(
    "%s has copy for name, description and params",
    (id, t) => {
      expect(typeof lookup(`${messageKey(id)}.name`)).toBe("string");
      expect(typeof lookup(`${messageKey(id)}.description`)).toBe("string");
      for (const key of Object.keys(t.params)) {
        expect(typeof lookup(`${messageKey(id)}.params.${key}`), `${id}.params.${key}`).toBe(
          "string",
        );
      }
      for (const spec of Object.values(t.params)) {
        if ("unit" in spec) expect(typeof lookup(`rules.units.${spec.unit}`)).toBe("string");
      }
    },
  );

  it("defaults sit inside their bounds", () => {
    for (const t of RULE_TEMPLATE_LIST) {
      for (const spec of Object.values(t.params)) {
        if (spec.type === "integer" || spec.type === "number") {
          expect(spec.default).toBeGreaterThanOrEqual(spec.min);
          expect(spec.default).toBeLessThanOrEqual(spec.max);
        }
      }
    }
  });

  it("matches the brief's v1 defaults", () => {
    expect(defaultParams("C1")).toEqual({ weekday: 1, weekend: 1, holiday: 1 });
    expect(defaultParams("F1")).toEqual({ band: 1, proportional: true });
    expect(defaultParams("S1")).toEqual({ maxInARow: 1 });
    expect(defaultParams("S2")).toEqual({ restDays: 1 });
    expect(defaultParams("A2")).toEqual({ weight: 2 });
    expect(defaultParams("A3")).toEqual({ weight: 3, maxPerMonth: 6 });
    expect(defaultParams("W4")).toEqual({ fixedDays: [] });
    expect(defaultParams("P1")).toEqual({ pairs: [] });
    expect(RULE_TEMPLATES.C1.defaultHard).toBe(true);
    expect(RULE_TEMPLATES.S2.defaultHard).toBe(false);
    expect(RULE_TEMPLATES.S5.defaultHard).toBe(false);
    expect(RULE_TEMPLATES.ST1.defaultHard).toBe(false);
    expect(RULE_TEMPLATES.A2.alwaysOn && RULE_TEMPLATES.A3.alwaysOn).toBe(true);
  });

  it("default instances satisfy the solve contract", () => {
    for (const r of defaultRuleInstances()) {
      const res = validateDef("SolveRule", {
        id: r.template_id,
        templateId: r.template_id,
        params: r.params,
        hard: r.hard,
      });
      expect(res.ok ? [] : res.issues, r.template_id).toEqual([]);
    }
  });

  it("normalizes user input", () => {
    expect(normalizeParams("S1", { maxInARow: 99, junk: true })).toEqual({ maxInARow: 14 });
    expect(normalizeParams("A3", { weight: "3" })).toEqual({ weight: 3, maxPerMonth: 6 });
    expect(normalizeParams("F1", { band: 2.6 })).toEqual({ band: 3, proportional: true });
  });

  it("S2 and S5 may be Strict, default Ideally (v1.1)", () => {
    for (const id of ["S2", "S5"] as const) {
      expect(RULE_TEMPLATES[id].hardness).toBe("either");
      expect(RULE_TEMPLATES[id].defaultHard).toBe(false);
      expect(canChooseHardness(RULE_TEMPLATES[id])).toBe(true);
    }
    const choosable = RULE_TEMPLATE_LIST.filter(canChooseHardness).map((t) => t.id);
    expect(choosable).toEqual(["F1", "F2", "F3", "S2", "S5"]);
  });
});
