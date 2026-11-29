import { describe, expect, it } from "vitest";
import { dreamTeamRows } from "@/lib/fixtures/dream-team";
import { buildSolveRequest } from "@/lib/solve-request";
import type { ActivityRow, ConflictPatch } from "@/lib/types";
import { describeActivity } from "./activity";
import { cardsFromIssues } from "./fixes";
import { buildGenerateRequest, isReviewable, lockedUntilFor, toScheduleRecord } from "./generate";
import { parseInvitees } from "./invitees";
import { countryFromLocale } from "./locale";
import { canApply, planPatch } from "./patch";
import { safePrecheck } from "./precheck";
import { memberStatus, nudgeAvailableAt, progressStage } from "./progress";
import { sanitizeParams } from "./rule-params";

const rows = dreamTeamRows();
const holidays = [{ team_id: "demo", date: "2027-12-25", name: "Christmas Day", enabled: true }];
const snapshot = {
  team: rows.team,
  members: rows.members,
  availability: rows.availability,
  holidays,
  rules: rows.rules,
  coverageOverrides: [] as Array<{ team_id: string; date: string; required: number }>,
  previous: null,
  meId: null,
};

describe("parseInvitees", () => {
  it("reads names, angle brackets, commas and pasted lists", () => {
    const { invitees } = parseInvitees(
      'Ben <ben@x.org>, "Chloe Park" chloe@x.org; dana.k@x.org\nEli, eli@x.org',
    );
    expect(invitees).toEqual([
      { name: "Ben", email: "ben@x.org" },
      { name: "Chloe Park", email: "chloe@x.org" },
      { name: "Dana K", email: "dana.k@x.org" },
      { name: "Eli", email: "eli@x.org" },
    ]);
  });
  it("dedupes and reports names without an address", () => {
    const r = parseInvitees("a@x.org, A@x.org, Zed");
    expect(r.invitees).toHaveLength(1);
    expect(r.rejected).toEqual(["Zed"]);
  });
});

describe("countryFromLocale", () => {
  const known = new Set(["CH", "US"]);
  it("uses the region of the locale", () => {
    expect(countryFromLocale("de-CH", known)).toBe("CH");
    expect(countryFromLocale("en_US", known)).toBe("US");
    expect(countryFromLocale("en", known)).toBeNull();
    expect(countryFromLocale("fr-FR", known)).toBeNull();
  });
});

describe("buildGenerateRequest", () => {
  it("builds days from the team's coverage columns and enabled holidays", () => {
    const req = buildGenerateRequest(
      { ...snapshot, team: { ...rows.team, coverage_weekend: 2, coverage_holiday: 3 } },
      "2026-11-29",
    );
    const day = (d: string) => req.days.find((x) => x.date === d)!;
    expect(day("2027-12-25")).toMatchObject({ required: 3, holidayName: "Christmas Day" });
    expect(day("2027-01-02").required).toBe(2); // Saturday
    expect(day("2027-01-04").required).toBe(1);
    expect(req.members.every((m) => m.fte === 1)).toBe(true);
  });
  it("uses per-date coverage overrides over the team's numbers", () => {
    const req = buildGenerateRequest(
      {
        ...snapshot,
        coverageOverrides: [
          { team_id: rows.team.id, date: "2027-12-25", required: 0 },
          { team_id: rows.team.id, date: "2027-01-04", required: 2 },
        ],
      },
      "2026-11-29",
    );
    const day = (d: string) => req.days.find((x) => x.date === d)!;
    expect(day("2027-12-25")).toMatchObject({ required: 0, holidayName: "Christmas Day" });
    expect(day("2027-01-04").required).toBe(2);
    expect(day("2027-01-05").required).toBe(1);
  });
  it("sends only enabled rules", () => {
    const rules = rows.rules.map((r) => (r.template_id === "F2" ? { ...r, enabled: false } : r));
    const req = buildGenerateRequest({ ...snapshot, rules }, "2026-11-29");
    expect(req.rules.some((r) => r.templateId === "F2")).toBe(false);
  });
  it("passes the previous version and locks past days only when ST1 asks for it", () => {
    const previous = { id: "p", version: 1, assignments: { "2027-01-01": ["x"] } };
    const req = buildGenerateRequest({ ...snapshot, previous }, "2027-03-10");
    expect(req.previous).toEqual(previous.assignments);
    expect(req.lockedUntil).toBe("2027-03-09");

    const unlocked = rows.rules.map((r) =>
      r.template_id === "ST1" ? { ...r, params: { lockPast: false } } : r,
    );
    expect(
      buildGenerateRequest({ ...snapshot, previous, rules: unlocked }, "2027-03-10").lockedUntil,
    ).toBeUndefined();
  });
  it("locks nothing before the year starts, everything after it ends", () => {
    expect(lockedUntilFor(2027, "2026-11-29", true)).toBeUndefined();
    expect(lockedUntilFor(2027, "2028-02-01", true)).toBe("2027-12-31");
  });
  it("matches buildSolveRequest for the same rows", () => {
    const { previous: _previous, meId: _meId, ...input } = snapshot;
    expect(input.coverageOverrides).toEqual([]);
    expect(buildGenerateRequest(snapshot, "2026-11-29")).toEqual(buildSolveRequest(input));
  });
});

describe("schedule record", () => {
  it("freezes rules, coverage, holidays and the solve status", () => {
    const req = buildGenerateRequest(snapshot, "2026-11-29");
    const record = toScheduleRecord(req, {
      status: "relaxed",
      assignments: {},
      stats: {},
      fairness: [],
      conflicts: [],
      brokenRules: [{ ruleId: "r", dates: [], message: "m" }],
      changedCells: 0,
      solveMs: 12,
    });
    expect(record.rules_snapshot).toMatchObject({
      solveStatus: "relaxed",
      coverage: { weekday: 1, weekend: 1, holiday: 1 },
      holidays: [{ date: "2027-12-25", name: "Christmas Day" }],
      solveMs: 12,
    });
    expect(isReviewable("relaxed")).toBe(false);
    expect(isReviewable("feasible")).toBe(true);
  });
});

describe("conflict fixes", () => {
  const ctx = { team: rows.team, rules: rows.rules, holidays };
  it("plans rule, coverage, holiday and availability patches", () => {
    const f1 = rows.rules.find((r) => r.template_id === "S1")!;
    const rule: ConflictPatch = { kind: "rule", ruleId: f1.id, params: { maxInARow: 2 } };
    expect(planPatch(rule, ctx)).toEqual([
      {
        op: "rule",
        ruleId: f1.id,
        templateId: "S1",
        update: { params: { maxInARow: 2 } },
      },
    ]);
    expect(
      planPatch({ kind: "coverage", dates: ["2027-12-25", "2027-01-04"], required: 2 }, ctx),
    ).toEqual([{ op: "override", dates: ["2027-12-25", "2027-01-04"], required: 2 }]);
    const c1 = ctx.rules.find((r) => r.template_id === "C1")!;
    expect(planPatch({ kind: "rule", ruleId: c1.id, params: { weekday: 3 } }, ctx)).toEqual([
      { op: "coverage", update: { coverage_weekday: 3 } },
    ]);
    expect(planPatch({ kind: "holiday", date: "2027-12-25", enabled: false }, ctx)).toHaveLength(1);
    expect(planPatch({ kind: "rule", ruleId: "nope", enabled: false }, ctx)).toEqual([]);
  });
  it("only lets people paint their own days", () => {
    const p: ConflictPatch = {
      kind: "availability",
      memberId: "a",
      dates: ["2027-01-01"],
      state: "A",
    };
    expect(canApply(p, "a")).toBe(true);
    expect(canApply(p, "b")).toBe(false);
  });
  it("groups a hundred short days into one card with one fix", () => {
    const req = buildGenerateRequest(
      { ...snapshot, team: { ...rows.team, coverage_weekday: 4 } },
      "2026-11-29",
    );
    const cards = cardsFromIssues(safePrecheck(req), req);
    const weekdays = cards.find((c) => c.group && c.values?.available === 3);
    expect(weekdays?.group?.count).toBeGreaterThan(20);
    expect(weekdays?.templateId).toBe("C1");
    expect(weekdays?.fixes).toHaveLength(1);
    expect(weekdays?.fixes[0]?.patch).toMatchObject({ kind: "rule", params: { weekday: 3 } });
    // Precheck's own cards keep their fixes and land under the rule they're about.
    const capacity = cards.find((c) => c.code === "capacityWindow");
    expect(capacity?.fixes.length).toBeGreaterThan(0);
  });
});

describe("rule params from the browser", () => {
  const ids = new Set(["a", "b"]);
  it("clamps numbers and drops unknown people", () => {
    expect(sanitizeParams("S1", { maxInARow: 99 }, ids)).toEqual({ maxInARow: 14 });
    expect(
      sanitizeParams(
        "W4",
        {
          fixedDays: [
            { memberId: "a", weekday: 2 },
            { memberId: "z", weekday: 1 },
          ],
        },
        ids,
      ),
    ).toEqual({ fixedDays: [{ memberId: "a", weekday: 2 }] });
    expect(
      sanitizeParams(
        "P1",
        {
          pairs: [
            ["a", "a"],
            ["a", "b"],
            ["b", "a"],
          ],
        },
        ids,
      ),
    ).toEqual({
      pairs: [["a", "b"]],
    });
  });
});

describe("homework progress", () => {
  it("derives status, stage and nudge availability", () => {
    expect(memberStatus({ submitted_at: "x", joined_at: "y" })).toBe("done");
    expect(memberStatus({ submitted_at: null, joined_at: "y" })).toBe("painting");
    expect(memberStatus({ submitted_at: null, joined_at: null })).toBe("invited");
    expect(progressStage(0, 3)).toBe("none");
    expect(progressStage(1, 3)).toBe("started");
    expect(progressStage(2, 3)).toBe("almost");
    expect(progressStage(3, 3)).toBe("all");
    const now = Date.parse("2027-01-02T12:00:00Z");
    expect(nudgeAvailableAt(undefined, now)).toBeNull();
    expect(nudgeAvailableAt("2027-01-02T00:00:00Z", now)).toBe(Date.parse("2027-01-03T00:00:00Z"));
    expect(nudgeAvailableAt("2027-01-01T00:00:00Z", now)).toBeNull();
  });
});

describe("activity", () => {
  const row = (action: string, details: ActivityRow["details"]): ActivityRow => ({
    id: 1,
    team_id: "t",
    member_id: "m",
    action,
    details,
    created_at: "2027-01-01T10:00:00Z",
  });
  it("describes a changed rule parameter", () => {
    const lines = describeActivity(
      row("rule.updated", {
        key: "S1",
        changed: { params: { from: { maxInARow: 1 }, to: { maxInARow: 2 } } },
      }),
    );
    expect(lines).toEqual([{ type: "param", templateId: "S1", paramKey: "maxInARow", value: 2 }]);
  });
  it("describes holiday toggles and skips seeding", () => {
    expect(
      describeActivity(
        row("holiday.updated", {
          key: "2027-12-25",
          changed: { enabled: { from: true, to: false } },
        }),
        { holidayNames: new Map([["2027-12-25", "Christmas Day"]]) },
      ),
    ).toEqual([{ type: "holiday", change: "off", date: "2027-12-25", name: "Christmas Day" }]);
    expect(
      describeActivity(row("holiday.added", { row: { date: "2027-01-01", name: "New Year" } }), {
        seedUntil: Date.parse("2027-01-01T10:01:00Z"),
      }),
    ).toEqual([]);
  });
  it("describes coverage overrides (v1.1)", () => {
    expect(
      describeActivity(row("coverage.added", { row: { date: "2027-12-31", required: 0 } })),
    ).toEqual([{ type: "override", date: "2027-12-31", required: 0 }]);
    expect(
      describeActivity(
        row("coverage.updated", { key: "2027-12-31", changed: { required: { from: 0, to: 2 } } }),
      ),
    ).toEqual([{ type: "override", date: "2027-12-31", required: 2 }]);
    expect(
      describeActivity(row("coverage.removed", { row: { date: "2027-12-31", required: 2 } })),
    ).toEqual([{ type: "override", date: "2027-12-31", required: null }]);
  });
});
