import { describe, expect, it } from "vitest";
import contract from "@/lib/solver-contract.json";
import { dreamTeamRows } from "@/lib/fixtures/dream-team";
import { RULE_TEMPLATE_LIST } from "@/lib/rules/registry";
import { buildSolveRequest } from "@/lib/solve-request";
import type { SolveRequest } from "@/lib/types";
import {
  isRealDate,
  validateDef,
  validateSolveRequest,
  validateSolveResponse,
} from "@/lib/validate";

function fixtureRequest(): SolveRequest {
  const { team, members, availability, rules } = dreamTeamRows();
  return buildSolveRequest({
    team,
    members,
    availability,
    rules,
    holidays: [{ date: "2027-12-25", name: "Christmas Day", enabled: true }],
  });
}

describe("validateSolveRequest", () => {
  it("accepts the Dream Team request", () => {
    const res = validateSolveRequest(fixtureRequest());
    expect(res.ok ? [] : res.issues).toEqual([]);
  });

  it("reports missing fields with paths", () => {
    const res = validateSolveRequest({ year: 2027 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.map((i) => i.path)).toContain("/days");
  });

  it.each([
    ["bad date", (r: SolveRequest) => (r.days[0]!.date = "2027-02-30")],
    ["wrong year", (r: SolveRequest) => (r.days[0]!.date = "2026-01-01")],
    ["unsorted days", (r: SolveRequest) => r.days.reverse()],
    ["unknown availability member", (r: SolveRequest) => (r.availability.ghost = {})],
    [
      "bad state",
      (r: SolveRequest) => (r.availability[r.members[0]!.id]!["2027-01-01"] = "X" as "U"),
    ],
    ["coverage too high", (r: SolveRequest) => (r.days[0]!.required = 99)],
    [
      "too many members",
      (r: SolveRequest) => {
        r.members = Array.from({ length: 16 }, (_, i) => ({ id: `m${i}`, name: `M${i}`, fte: 1 }));
      },
    ],
    ["unknown template", (r: SolveRequest) => (r.rules[0]!.templateId = "Z9" as "C1")],
    [
      "extra param",
      (r: SolveRequest) =>
        ((r.rules.find((x) => x.templateId === "S1")!.params as Record<string, unknown>).oops = 1),
    ],
    [
      "W4 unknown member",
      (r: SolveRequest) => {
        r.rules.find((x) => x.templateId === "W4")!.params = {
          fixedDays: [{ memberId: "ghost", weekday: 2 }],
        };
      },
    ],
    [
      "P1 self pair",
      (r: SolveRequest) => {
        const id = r.members[0]!.id;
        r.rules.find((x) => x.templateId === "P1")!.params = { pairs: [[id, id]] };
      },
    ],
    ["duplicate rule id", (r: SolveRequest) => (r.rules[1]!.id = r.rules[0]!.id)],
  ])("rejects %s", (_name, mutate) => {
    const req = fixtureRequest();
    mutate(req);
    expect(validateSolveRequest(req).ok).toBe(false);
  });

  it("validates real calendar dates", () => {
    expect(isRealDate("2028-02-29")).toBe(true);
    expect(isRealDate("2027-02-29")).toBe(false);
  });
});

describe("validateSolveResponse", () => {
  it("rejects assignments to unknown members", () => {
    const req = fixtureRequest();
    const res = validateSolveResponse(
      {
        status: "feasible",
        assignments: { "2027-01-01": ["ghost"] },
        stats: {},
        fairness: [],
        conflicts: [],
        changedCells: 0,
        solveMs: 1,
      },
      req,
    );
    expect(res.ok).toBe(false);
  });

  it("checks conflict patches by kind", () => {
    const base = { ruleId: "C1", dates: ["2027-12-25"], memberIds: [], message: "x" };
    expect(
      validateDef("Conflict", {
        ...base,
        fixes: [{ label: "l", patch: { kind: "coverage", dates: ["2027-12-25"], required: 0 } }],
      }).ok,
    ).toBe(true);
    expect(
      validateDef("Conflict", { ...base, fixes: [{ label: "l", patch: { kind: "teleport" } }] }).ok,
    ).toBe(false);
  });
});

describe("registry <-> JSON Schema", () => {
  const variants = contract.$defs.SolveRule.oneOf as unknown as Array<{
    properties: {
      templateId: { const: string };
      params: { properties: Record<string, { minimum?: number; maximum?: number; type?: string }> };
    };
  }>;

  it("has one schema variant per template", () => {
    expect(variants.map((v) => v.properties.templateId.const).sort()).toEqual(
      RULE_TEMPLATE_LIST.map((t) => t.id).sort(),
    );
  });

  it.each(RULE_TEMPLATE_LIST.map((t) => [t.id, t] as const))("%s params match", (id, template) => {
    const variant = variants.find((v) => v.properties.templateId.const === id)!;
    const schemaParams = variant.properties.params.properties;
    expect(Object.keys(schemaParams).sort()).toEqual(Object.keys(template.params).sort());
    for (const [key, spec] of Object.entries(template.params)) {
      const s = schemaParams[key]!;
      if (spec.type === "integer" || spec.type === "number") {
        expect(s.minimum, `${id}.${key}.min`).toBe(spec.min);
        expect(s.maximum, `${id}.${key}.max`).toBe(spec.max);
      }
    }
  });
});

describe("SolveErrorResponse (v1.1)", () => {
  it("accepts rate_limited with a retry hint and rejects unknown codes", () => {
    expect(
      validateDef("SolveErrorResponse", {
        error: "rate_limited",
        message: "One schedule at a time.",
        retryAfterMs: 4000,
      }).ok,
    ).toBe(true);
    expect(validateDef("SolveErrorResponse", { error: "busy" }).ok).toBe(false);
  });
});
