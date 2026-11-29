import { afterEach, describe, expect, it, vi } from "vitest";
import { isoWeekday } from "@/lib/dates";
import type { SolveRequest, SolveResponse, SolveRule } from "@/lib/types";
import { validateSolveResponse } from "@/lib/validate";
import { violations } from "./check";
import { dreamTeamRequest, syntheticTeamRequest } from "./fixtures";
import { loadHighs } from "./highs";
import { solve } from "./index";
import { prepare } from "./prepare";
import { countChangedCells } from "./stats";

const local = { solverUrl: "" };

function expectValid(req: SolveRequest, res: SolveResponse) {
  const checked = validateSolveResponse(res, req);
  expect(checked.ok ? [] : checked.issues).toEqual([]);
  expect(Object.keys(res.assignments)).toHaveLength(req.days.length);
}

/** Hard rules hold: coverage exact, nobody on an Unavailable day, no rule violations. */
function expectHardRulesHold(req: SolveRequest, res: SolveResponse) {
  for (const day of req.days) {
    const ids = res.assignments[day.date] ?? [];
    expect(ids, day.date).toHaveLength(day.required);
    for (const id of ids)
      expect(req.availability[id]?.[day.date], `${id} ${day.date}`).not.toBe("U");
  }
  const prep = prepare(req);
  const grid = prep.members.map((m) => prep.dates.map((d) => res.assignments[d]!.includes(m.id)));
  expect(violations(prep, grid)).toEqual([]);
  for (const f of res.fairness) expect(f.ok, f.ruleId).toBe(true);
}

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

/** A short stretch of the year keeps rule-by-rule tests fast. */
function slice(req: SolveRequest, from: string, to: string): SolveRequest {
  const days = req.days.filter((d) => d.date >= from && d.date <= to);
  const keep = new Set(days.map((d) => d.date));
  const availability = Object.fromEntries(
    Object.entries(req.availability).map(([id, marks]) => [
      id,
      Object.fromEntries(Object.entries(marks).filter(([d]) => keep.has(d))),
    ]),
  );
  return { ...req, days, availability };
}

describe("solve(): the seeded 3-person Dream Team", () => {
  it("returns an optimal, contract-valid full year that keeps every hard rule", async () => {
    const req = dreamTeamRequest();
    const res = await solve(req, local);
    expectValid(req, res);
    expect(res.status).toBe("optimal");
    expectHardRulesHold(req, res);
    expect(res.conflicts).toEqual([]);
    expect(res.brokenRules).toBeUndefined();
    for (const s of Object.values(res.stats)) {
      expect(s.longestStreak).toBeLessThanOrEqual(1); // S1 max 1 in a row
      expect(s.hours).toBe(s.total * 24);
    }
    // Fair: totals within one day of each other, holidays shared.
    const totals = Object.values(res.stats).map((s) => s.total);
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(1);
    expect(res.solveMs).toBeLessThan(5_000);
  });

  it("is deterministic: the same input twice gives identical output", async () => {
    const req = dreamTeamRequest();
    const a = await solve(req, local);
    const b = await solve(structuredClone(req), local);
    const strip = ({ solveMs: _ms, ...rest }: SolveResponse) => rest;
    expect(strip(b)).toEqual(strip(a));
  });

  it("honours most preferences", async () => {
    const req = dreamTeamRequest();
    const res = await solve(req, local);
    const honored = Object.values(res.stats).reduce((n, s) => n + s.prefHonored, 0);
    const total = Object.values(res.stats).reduce((n, s) => n + s.prefTotal, 0);
    expect(honored / total).toBeGreaterThan(0.85);
  });
});

describe("solve(): a 10-person team", () => {
  it("covers 2 people on weekdays and keeps every hard rule", async () => {
    const req = syntheticTeamRequest({ size: 10 });
    const res = await solve(req, local);
    expectValid(req, res);
    expect(["optimal", "feasible"]).toContain(res.status);
    expectHardRulesHold(req, res);
    const totals = Object.values(res.stats).map((s) => s.total);
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(3);
  });
});

describe("solve(): infeasible requests", () => {
  it("impossible Christmas: explains it, offers one-click fixes, still returns a schedule", async () => {
    const req = dreamTeamRequest();
    for (const m of req.members) req.availability[m.id]!["2027-12-25"] = "U";
    const res = await solve(req, local);
    expectValid(req, res);
    expect(res.status).toBe("relaxed");
    expect(res.conflicts[0]).toMatchObject({ dates: ["2027-12-25"], memberIds: [] });
    expect(res.conflicts[0]!.message).toBe("On Dec 25, nobody is free, but 1 is needed.");
    expect(res.conflicts[0]!.fixes[0]!.patch).toEqual({
      kind: "coverage",
      dates: ["2027-12-25"],
      required: 0,
    });
    expect(res.conflicts[0]!.fixes.length).toBeGreaterThanOrEqual(1);
    expect(res.conflicts[0]!.fixes.length).toBeLessThanOrEqual(3);
    // The relaxed schedule bends exactly one thing on exactly one day.
    expect(res.brokenRules).toHaveLength(1);
    expect(res.brokenRules![0]!.dates).toEqual(["2027-12-25"]);
    const filled = req.days.filter((d) => (res.assignments[d.date] ?? []).length === d.required);
    expect(filled.length).toBe(req.days.length);
  });

  it("impossible rest rule: 3 people, 1 a day, 2 hard rest days", async () => {
    const req = withRule(dreamTeamRequest(), "S2", { hard: true, params: { restDays: 2 } });
    const res = await solve(req, local);
    expectValid(req, res);
    expect(res.status).toBe("relaxed");
    const rest = res.conflicts.find((c) => c.ruleId === "demo-S2");
    expect(rest?.message).toMatch(/everyone has to work exactly every 3rd day/);
    expect(rest?.fixes[0]?.patch).toEqual({ kind: "rule", ruleId: "demo-S2", hard: false });
    expect(res.conflicts.filter((c) => c.ruleId === "demo-S2")).toHaveLength(1);
    expect(res.brokenRules?.length).toBeGreaterThan(0);
    expect(res.solveMs).toBeLessThan(15_000);
  });

  it("two people can't cover a 2-rest-day rule at all", async () => {
    const base = syntheticTeamRequest({
      size: 2,
      coverage: { weekday: 1, weekend: 1, holiday: 1 },
      vacationsPerPerson: 0,
      rules: { S2: { hard: true, params: { restDays: 2 } } },
    });
    const req = slice(base, "2027-03-01", "2027-03-31");
    const res = await solve(req, local);
    expectValid(req, res);
    expect(res.status).toBe("relaxed");
    expect(res.conflicts[0]!.message).toMatch(/can cover at most \d+ of the 31 shifts/);
  });
});

describe("solve(): regeneration and locking", () => {
  it("one person changes 3 days: only a few cells change", async () => {
    const req = dreamTeamRequest();
    const first = await solve(req, local);
    const anna = req.members[0]!.id;
    const annaDays = Object.entries(first.assignments)
      .filter(([d, ids]) => ids.includes(anna) && d > "2027-04-15" && !req.availability[anna]![d])
      .map(([d]) => d)
      .slice(0, 3);
    expect(annaDays).toHaveLength(3);
    const next = structuredClone(req);
    for (const d of annaDays) next.availability[anna]![d] = "U";
    next.previous = first.assignments;
    const second = await solve(next, local);
    expectHardRulesHold(next, second);
    expect(second.changedCells).toBe(countChangedCells(first.assignments, second.assignments));
    // 3 days have to move (6 cells), plus a little rebalancing.
    expect(second.changedCells).toBeGreaterThanOrEqual(6);
    expect(second.changedCells).toBeLessThanOrEqual(30);
  });

  it("keeps days up to lockedUntil exactly as before", async () => {
    const req = dreamTeamRequest();
    const first = await solve(req, local);
    const ben = req.members[1]!.id;
    const previous = { ...first.assignments, "2027-01-01": [ben], "2027-01-02": [ben] };
    const second = await solve({ ...req, previous, lockedUntil: "2027-01-02" }, local);
    expect(second.assignments["2027-01-01"]).toEqual([ben]);
    expect(second.assignments["2027-01-02"]).toEqual([ben]);
    expect(second.changedCells).toBe(countChangedCells(previous, second.assignments));
  });
});

describe("solve(): every rule template", () => {
  const team = () =>
    slice(
      syntheticTeamRequest({ size: 4, coverage: { weekday: 1, weekend: 1, holiday: 1 }, seed: 7 }),
      "2027-05-01",
      "2027-06-30",
    );

  it("W4 fixed day: Anna works every Tuesday she is available", async () => {
    const req = team();
    const anna = req.members[0]!.id;
    const r = withRule(req, "W4", { params: { fixedDays: [{ memberId: anna, weekday: 2 }] } });
    const res = await solve(r, local);
    expect(res.status).toBe("optimal");
    expectHardRulesHold(r, res);
    for (const day of r.days) {
      if (isoWeekday(day.date) === 2 && r.availability[anna]?.[day.date] !== "U")
        expect(res.assignments[day.date]).toContain(anna);
    }
  });

  it("P1 never together and S1 max in a row with 2 people a day", async () => {
    const base = slice(
      syntheticTeamRequest({ size: 5, coverage: { weekday: 2, weekend: 2, holiday: 2 }, seed: 3 }),
      "2027-09-01",
      "2027-10-31",
    );
    const [a, b] = [base.members[0]!.id, base.members[1]!.id];
    let req = withRule(base, "P1", { params: { pairs: [[a, b]] } });
    req = withRule(req, "S1", { params: { maxInARow: 2 } });
    const res = await solve(req, local);
    expectHardRulesHold(req, res);
    for (const ids of Object.values(res.assignments))
      expect(ids.includes(a) && ids.includes(b)).toBe(false);
    for (const s of Object.values(res.stats)) expect(s.longestStreak).toBeLessThanOrEqual(2);
  });

  it("S5 hard: no back-to-back weekends", async () => {
    // With 1 a day and no two days in a row, a weekend needs 2 people, so 6 people leave
    // room for vacations (4 would be exactly tight).
    const base = slice(
      syntheticTeamRequest({ size: 6, coverage: { weekday: 1, weekend: 1, holiday: 1 }, seed: 7 }),
      "2027-05-01",
      "2027-06-30",
    );
    const req = withRule(base, "S5", { hard: true });
    const res = await solve(req, local);
    expect(res.status).toBe("optimal");
    expectHardRulesHold(req, res);
  });

  it("S2 soft rest and A2/A3 weights steer the schedule", async () => {
    let req = withRule(team(), "S1", { params: { maxInARow: 3 } });
    req = withRule(req, "S2", { hard: false, params: { restDays: 1 } });
    const res = await solve(req, local);
    expectHardRulesHold(req, res);
    const honored = Object.values(res.stats).reduce((n, s) => n + s.prefHonored, 0);
    const none = await solve(
      { ...req, weights: { fairness: 10, preferences: 0, stability: 3 } },
      local,
    );
    const honoredNone = Object.values(none.stats).reduce((n, s) => n + s.prefHonored, 0);
    expect(honored).toBeGreaterThanOrEqual(honoredNone);
  });

  it("F1 band is enforced and reported", async () => {
    const req = team();
    const res = await solve(req, local);
    const f1 = res.fairness.find((f) => f.ruleId === "rule-F1")!;
    expect(f1.ok).toBe(true);
    expect(f1.label).toBe("Total days");
  });
});

describe("solve(): backends", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("forwards to SOLVER_URL when set and validates the answer", async () => {
    const req = slice(dreamTeamRequest(), "2027-01-01", "2027-01-31");
    const expected = await solve(req, local);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ...expected, solveMs: 1 })));
    vi.stubGlobal("fetch", fetchMock);
    const res = await solve(req, { solverUrl: "https://cpsat.example/solve" });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(res.solveMs).toBe(1);
  });

  it("falls back to HiGHS when the external solver fails", async () => {
    const req = slice(dreamTeamRequest(), "2027-01-01", "2027-01-31");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 503 })),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await solve(req, { solverUrl: "https://cpsat.example/solve" });
    expect(res.status).toBe("optimal");
  });
});

describe("HiGHS (WebAssembly)", () => {
  it("loads in Node and solves a tiny MIP", async () => {
    const highs = await loadHighs();
    const sol = highs.solve(
      ["Maximize", " obj: x + 2 y", "Subject To", " c1: x + y <= 1", "Binary", " x y", "End"].join(
        "\n",
      ),
      { time_limit: 5 },
    );
    expect(sol.Status).toBe("Optimal");
    expect(sol.ObjectiveValue).toBe(2);
  });
});

describe("fairness notes", () => {
  it("explains an imbalance by availability or by an uneven split", async () => {
    const { computeFairness, computeStats } = await import("./stats");
    const req = slice(dreamTeamRequest(), "2027-01-01", "2027-01-11");
    for (const r of req.rules) if (r.templateId === "F3") r.params = { band: 1 };
    const [a, b, c] = req.members.map((m) => m.id) as [string, string, string];
    // 11 "holidays": Ben is away on 5 of them and works 3, the others 4.
    req.days = req.days.map((d) => ({ ...d, required: 1, holidayName: "Holiday" }));
    req.availability = { [a]: {}, [b]: {}, [c]: {} };
    for (const d of req.days.slice(0, 5)) req.availability[b]![d.date] = "U";
    const assignments: Record<string, string[]> = {};
    const order = [a, c, a, c, a, b, c, b, a, b, c];
    req.days.forEach((d, i) => (assignments[d.date] = [order[i]!]));
    const f3 = computeFairness(req, computeStats(req, assignments)).find(
      (f) => f.ruleId === "demo-F3",
    )!;
    expect(f3.note).toBe("Ben has 3, others 4: Ben is unavailable on 5 of 11 public holidays.");

    req.availability = { [a]: {}, [b]: {}, [c]: {} };
    const even = computeFairness(req, computeStats(req, assignments)).find(
      (f) => f.ruleId === "demo-F3",
    )!;
    expect(even.note).toBe("11 holiday shifts don't split evenly between 3 people.");
  });
});
