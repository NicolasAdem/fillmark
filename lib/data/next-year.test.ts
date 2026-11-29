import { describe, expect, it } from "vitest";
import type { RuleInstanceRow } from "@/lib/types";
import { historyFrom, remapRules } from "./next-year";

describe("next year", () => {
  it("keeps this year's counts by email", () => {
    const stats = {
      a: {
        total: 120,
        weekends: 30,
        holidays: 3,
        hours: 0,
        prefHonored: 0,
        prefTotal: 0,
        longestStreak: 1,
      },
      b: {
        total: 121,
        weekends: 31,
        holidays: 4,
        hours: 0,
        prefHonored: 0,
        prefTotal: 0,
        longestStreak: 1,
      },
    };
    const h = historyFrom({ id: "t", year: 2027 }, { version: 2, stats }, [
      { id: "a", name: "Anna", email: "anna@x.com" },
      { id: "b", name: "Ben", email: "ben@x.com" },
    ]);
    expect(h.previous).toEqual({
      teamId: "t",
      year: 2027,
      version: 2,
      byEmail: {
        "anna@x.com": { name: "Anna", total: 120, weekends: 30, holidays: 3 },
        "ben@x.com": { name: "Ben", total: 121, weekends: 31, holidays: 4 },
      },
    });
    expect(historyFrom({ id: "t", year: 2027 }, null, [])).toEqual({});
  });

  it("points fixed days and pairs at the new member rows", () => {
    const rules = [
      {
        id: "r1",
        team_id: "t",
        template_id: "W4",
        enabled: true,
        hard: true,
        params: {
          fixedDays: [
            { memberId: "a", weekday: 2 },
            { memberId: "gone", weekday: 3 },
          ],
        },
      },
      {
        id: "r2",
        team_id: "t",
        template_id: "P1",
        enabled: true,
        hard: true,
        params: {
          pairs: [
            ["a", "b"],
            ["a", "gone"],
          ],
        },
      },
      {
        id: "r3",
        team_id: "t",
        template_id: "S1",
        enabled: true,
        hard: true,
        params: { maxInARow: 2 },
      },
    ] as unknown as RuleInstanceRow[];
    const out = remapRules(
      rules,
      new Map([
        ["a", "A2"],
        ["b", "B2"],
      ]),
    );
    expect(out.map((r) => r.params)).toEqual([
      { fixedDays: [{ memberId: "A2", weekday: 2 }] },
      { pairs: [["A2", "B2"]] },
      { maxInARow: 2 },
    ]);
    expect(out[0]).not.toHaveProperty("id");
  });
});
