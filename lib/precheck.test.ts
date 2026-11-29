import { describe, expect, it } from "vitest";
import messages from "@/messages/en.json";
import { precheck, renderPrecheckIssue } from "./precheck";
import { CONFLICT_CODES, FIX_CODES } from "./solver/issues";
import { dreamTeamRequest, syntheticTeamRequest } from "./solver/fixtures";
import type { SolveRequest, SolveRule } from "./types";

const base: SolveRequest = {
  year: 2027,
  days: [
    { date: "2027-12-24", required: 1, isWeekend: false },
    { date: "2027-12-25", required: 2, isWeekend: true, holidayName: "Christmas Day" },
  ],
  members: [
    { id: "a", name: "Anna", fte: 1 },
    { id: "b", name: "Ben", fte: 1 },
  ],
  availability: { a: { "2027-12-25": "U" }, b: {} },
  rules: [],
};

function withRule(
  req: SolveRequest,
  templateId: SolveRule["templateId"],
  patch: Partial<SolveRule>,
) {
  return {
    ...req,
    rules: req.rules.map((r) =>
      r.templateId === templateId ? ({ ...r, ...patch } as SolveRule) : r,
    ),
  };
}

const range = (req: SolveRequest, from: string, to: string): SolveRequest => ({
  ...req,
  days: req.days.filter((d) => d.date >= from && d.date <= to),
  availability: Object.fromEntries(
    Object.entries(req.availability).map(([id, m]) => [
      id,
      Object.fromEntries(Object.entries(m).filter(([d]) => d >= from && d <= to)),
    ]),
  ),
});

describe("precheck", () => {
  it("flags days with fewer free people than needed", () => {
    const issues = precheck(base);
    expect(issues).toEqual([
      expect.objectContaining({
        code: "notEnoughPeople",
        dates: ["2027-12-25"],
        memberIds: ["b"],
        values: { date: "2027-12-25", available: 1, required: 2 },
      }),
    ]);
    expect(issues[0]!.fixes[0]!.patch).toEqual({
      kind: "coverage",
      dates: ["2027-12-25"],
      required: 1,
    });
    expect(renderPrecheckIssue(issues[0]!).message).toBe(
      "On Dec 25, only 1 person is free, but 2 are needed.",
    );
  });

  it("warns when someone is never available", () => {
    const req = {
      ...base,
      availability: { a: { "2027-12-24": "U", "2027-12-25": "U" }, b: {} },
    } as SolveRequest;
    expect(precheck(req).some((i) => i.code === "nobodyAvailable" && i.memberIds[0] === "a")).toBe(
      true,
    );
  });

  it("explains the tight 3-person rest pattern and suggests making rest a preference", () => {
    const req = withRule(dreamTeamRequest(), "S2", { hard: true, params: { restDays: 2 } });
    const issue = precheck(req).find((i) => i.code === "restExact")!;
    expect(issue.severity).toBe("error"); // vacations break the every-third-day pattern
    expect(issue.values).toMatchObject({ people: 3, required: 1, rest: 2, cycle: 3 });
    expect(issue.fixes[0]!.patch).toEqual({ kind: "rule", ruleId: "demo-S2", hard: false });
    const text = renderPrecheckIssue(issue).message;
    expect(text).toMatch(
      /^With 3 people, 1 person needed per day and 2 rest days after each shift, everyone has to work exactly every 3rd day\./,
    );

    const clean = { ...req, availability: Object.fromEntries(req.members.map((m) => [m.id, {}])) };
    expect(precheck(clean).find((i) => i.code === "restExact")?.severity).toBe("warning");
  });

  it("compares capacity with demand using the rest bound", () => {
    const req = range(
      syntheticTeamRequest({
        size: 2,
        coverage: { weekday: 1, weekend: 1, holiday: 1 },
        vacationsPerPerson: 0,
        rules: { S2: { hard: true, params: { restDays: 2 } } },
      }),
      "2027-03-01",
      "2027-03-31",
    );
    const issue = precheck(req).find((i) => i.code === "restTooTight")!;
    // ceil(31 / 3) = 11 shifts each, 22 of 31.
    expect(issue.values).toMatchObject({ capacity: 22, demand: 31 });
    expect(issue.severity).toBe("error");
  });

  it("finds the tightest window of dates (Hall's condition)", () => {
    // 3 people, 1 a day, never 2 days in a row; Ben and Chloe are both away for a week, so
    // Anna alone can cover at most 4 of those 7 days even though she is free on each one.
    const req = range(dreamTeamRequest(), "2027-09-01", "2027-09-30");
    const [, ben, chloe] = req.members;
    for (let d = 10; d <= 16; d++) {
      req.availability[ben!.id]![`2027-09-${d}`] = "U";
      req.availability[chloe!.id]![`2027-09-${d}`] = "U";
    }
    const issues = precheck(req);
    expect(issues.some((i) => i.code === "notEnoughPeople")).toBe(false);
    const w = issues.find((i) => i.code === "capacityWindow")!;
    expect(w.values).toMatchObject({
      start: "2027-09-10",
      end: "2027-09-16",
      demand: 7,
      capacity: 4,
    });
    expect(renderPrecheckIssue(w).message).toBe(
      "From Sep 10 to Sep 16, 7 shifts are needed, but the people free then can cover at most 4 under the current rules.",
    );
    expect(w.fixes.map((f) => f.patch)).toContainEqual({
      kind: "rule",
      ruleId: "demo-S1",
      params: { maxInARow: 2 },
    });
  });

  it("spots contradictory rules", () => {
    const req = range(dreamTeamRequest(), "2027-01-01", "2027-03-31");
    const [anna, ben] = req.members;
    let r = withRule(req, "W4", {
      params: {
        fixedDays: [
          { memberId: anna!.id, weekday: 2 },
          { memberId: ben!.id, weekday: 2 },
        ],
      },
    });
    r = withRule(r, "P1", { params: { pairs: [[anna!.id, ben!.id]] } });
    r.availability[anna!.id]!["2027-01-05"] = "U"; // a Tuesday
    const issues = precheck(r);
    const apart = issues.find((i) => i.code === "fixedApart")!;
    expect(apart.severity).toBe("error");
    expect(renderPrecheckIssue(apart).message).toBe(
      "Anna and Ben both always work Tuesdays, but they can never work the same day.",
    );
    expect(apart.fixes[0]!.patch).toEqual({
      kind: "rule",
      ruleId: "demo-P1",
      params: { pairs: [] },
    });
    expect(issues.find((i) => i.code === "fixedTooMany")?.values).toMatchObject({ required: 1 });
    const skipped = issues.find((i) => i.code === "fixedUnavailable")!;
    expect(skipped.severity).toBe("warning");
    expect(skipped.dates).toContain("2027-01-05");
  });

  it("runs in milliseconds for 15 people x 365 days", () => {
    const req = syntheticTeamRequest({
      size: 15,
      coverage: { weekday: 3, weekend: 2, holiday: 2 },
    });
    const started = performance.now();
    precheck(req);
    expect(performance.now() - started).toBeLessThan(250);
  });
});

describe("solver copy", () => {
  it("has a message for every conflict, fix and broken-rule code", () => {
    const s = messages.solver as unknown as Record<string, Record<string, unknown> | undefined>;
    for (const code of CONFLICT_CODES) expect(s.conflicts?.[code], code).toBeTypeOf("string");
    for (const code of FIX_CODES) expect(s.fixes?.[code], code).toBeTypeOf("string");
    for (const kind of ["coverage", "unavailable", "S1", "S2", "S5", "W4", "P1", "band"])
      expect(s.broken?.[kind], kind).toBeTypeOf("string");
  });
});
