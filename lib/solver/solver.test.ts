import { describe, expect, it } from "vitest";
import { dreamTeamRows } from "@/lib/fixtures/dream-team";
import { getPublicHolidays } from "@/lib/holidays";
import { buildSolveRequest } from "@/lib/solve-request";
import { validateSolveResponse } from "@/lib/validate";
import { loadHighs } from "./highs";
import { solve } from "./index";
import { countChangedCells } from "./stats";

function request() {
  const { team, members, availability, rules } = dreamTeamRows();
  const holidays = getPublicHolidays(2027, "US").map((h) => ({ ...h, enabled: true }));
  return buildSolveRequest({ team, members, availability, rules, holidays });
}

describe("solve() stub", () => {
  it("returns a contract-valid full year for the Dream Team", async () => {
    const req = request();
    const res = await solve(req);
    const checked = validateSolveResponse(res, req);
    expect(checked.ok ? [] : checked.issues).toEqual([]);
    expect(Object.keys(res.assignments)).toHaveLength(365);
    expect(res.conflicts).toEqual([]);
  });

  it("never schedules someone who is Unavailable, and respects S1", async () => {
    const req = request();
    const res = await solve(req);
    for (const [date, ids] of Object.entries(res.assignments)) {
      expect(ids).toHaveLength(1);
      for (const id of ids) expect(req.availability[id]?.[date]).not.toBe("U");
    }
    for (const s of Object.values(res.stats)) expect(s.longestStreak).toBeLessThanOrEqual(1);
  });

  it("keeps locked days and counts changed cells", async () => {
    const req = request();
    const first = await solve(req);
    const anna = req.members[0]!.id;
    const previous = { ...first.assignments, "2027-01-01": [anna], "2027-01-02": [anna] };
    const second = await solve({ ...req, previous, lockedUntil: "2027-01-02" });
    expect(second.assignments["2027-01-01"]).toEqual([anna]);
    expect(second.changedCells).toBe(countChangedCells(previous, second.assignments));
  });

  it("explains days nobody can cover", async () => {
    const req = request();
    for (const m of req.members) req.availability[m.id]!["2027-12-25"] = "U";
    const res = await solve(req);
    expect(res.status).toBe("infeasible");
    expect(res.conflicts[0]).toMatchObject({ dates: ["2027-12-25"], memberIds: [] });
    expect(res.conflicts[0]!.message).toMatch(/nobody is free/);
    expect(res.conflicts[0]!.fixes[0]!.patch).toEqual({
      kind: "coverage",
      dates: ["2027-12-25"],
      required: 0,
    });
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
