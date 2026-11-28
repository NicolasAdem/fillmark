import { describe, expect, it } from "vitest";
import { monthOf } from "@/lib/dates";
import { DREAM_TEAM_PEOPLE, dreamTeamAvailability } from "./dream-team";

describe("Dream Team fixture", () => {
  const marks = dreamTeamAvailability();

  it("gives everyone two non-overlapping vacations", () => {
    const ranges = DREAM_TEAM_PEOPLE.flatMap((p) => p.vacations);
    expect(DREAM_TEAM_PEOPLE.every((p) => p.vacations.length === 2)).toBe(true);
    for (const [a1, b1] of ranges) {
      for (const [a2, b2] of ranges) {
        if (a1 === a2) continue;
        expect(b1 < a2 || b2 < a1).toBe(true);
      }
    }
  });

  it("never has two people away on the same day", () => {
    const away = new Map<string, number>();
    for (const person of Object.values(marks)) {
      for (const [d, s] of Object.entries(person))
        if (s === "U") away.set(d, (away.get(d) ?? 0) + 1);
    }
    expect(Math.max(...away.values())).toBe(1);
  });

  it("has some preferences, within the 6-per-month prefer-not limit", () => {
    for (const person of Object.values(marks)) {
      const states = Object.values(person);
      expect(states.filter((s) => s === "PW").length).toBeGreaterThan(5);
      const pn = Object.entries(person).filter(([, s]) => s === "PN");
      expect(pn.length).toBeGreaterThan(5);
      const perMonth = new Map<number, number>();
      for (const [d] of pn) perMonth.set(monthOf(d), (perMonth.get(monthOf(d)) ?? 0) + 1);
      expect(Math.max(...perMonth.values())).toBeLessThanOrEqual(6);
    }
  });

  it("is deterministic", () => {
    expect(dreamTeamAvailability()).toEqual(marks);
  });
});
