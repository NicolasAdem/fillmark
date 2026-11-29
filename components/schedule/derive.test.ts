import { describe, expect, it } from "vitest";
import {
  dayOutcomes,
  datesWorked,
  diffVersions,
  longestStreak,
  missedDates,
  nextShifts,
  percent,
  personCounts,
  preferenceRates,
  signed,
  teamAverages,
} from "./derive";

// 2027-03-13 is a Saturday; 2027-03-14 a Sunday.
const holidays = { "2027-03-15": "Founders' Day", "2027-03-13": "Spring Fair" };
const assignments = {
  "2027-03-10": ["a"],
  "2027-03-11": ["a"],
  "2027-03-12": ["b"],
  "2027-03-13": ["a", "c"],
  "2027-03-14": ["b"],
  "2027-03-15": ["c"],
  "2027-03-16": ["a"],
};

describe("longestStreak", () => {
  it("is 0 for nothing and 1 for lonely days", () => {
    expect(longestStreak([])).toBe(0);
    expect(longestStreak(["2027-01-01", "2027-01-03", "2027-01-05"])).toBe(1);
  });
  it("counts consecutive calendar days, across month and year ends", () => {
    expect(longestStreak(["2027-01-30", "2027-01-31", "2027-02-01", "2027-02-09"])).toBe(3);
    expect(longestStreak(["2026-12-31", "2027-01-01"])).toBe(2);
  });
});

describe("personCounts", () => {
  it("counts shifts, weekend days, holidays and the longest streak", () => {
    expect(datesWorked(assignments, "a")).toEqual([
      "2027-03-10",
      "2027-03-11",
      "2027-03-13",
      "2027-03-16",
    ]);
    expect(personCounts(assignments, holidays, "a")).toEqual({
      total: 4,
      weekendDays: 1,
      holidays: 1, // the 13th is a holiday and a Saturday
      longestStreak: 2,
    });
    expect(personCounts(assignments, holidays, "nobody").total).toBe(0);
  });
});

describe("teamAverages", () => {
  it("averages each count over the people given", () => {
    const avg = teamAverages(assignments, holidays, ["a", "b", "c"]);
    expect(avg.total).toBeCloseTo(8 / 3, 5);
    expect(avg.weekendDays).toBeCloseTo(1, 5);
    expect(avg.holidays).toBeCloseTo(1, 5);
    expect(avg.longestStreak).toBeCloseTo((2 + 1 + 1) / 3, 5);
  });
  it("is zero with nobody on the team", () => {
    expect(teamAverages(assignments, holidays, []).total).toBe(0);
  });
});

describe("nextShifts", () => {
  it("returns the next shifts from today on, with who else is on", () => {
    const next = nextShifts(assignments, holidays, "a", "2027-03-12", 2);
    expect(next.map((n) => [n.date, n.inDays])).toEqual([
      ["2027-03-13", 1],
      ["2027-03-16", 4],
    ]);
    expect(next[0]).toMatchObject({ holidayName: "Spring Fair", weekend: true, withIds: ["c"] });
  });
  it("includes today and is empty after the last shift", () => {
    expect(nextShifts(assignments, holidays, "a", "2027-03-16")[0]?.inDays).toBe(0);
    expect(nextShifts(assignments, holidays, "a", "2027-03-17")).toEqual([]);
  });
});

describe("preferences", () => {
  const prefs = {
    a: { "2027-03-10": "PW", "2027-03-12": "PW", "2027-03-14": "PN" } as const,
    b: { "2027-03-14": "PN", "2027-03-16": "PN" } as const,
  };
  it("says who was honoured on a day", () => {
    expect(dayOutcomes("2027-03-14", assignments, prefs)).toEqual([
      { memberId: "a", pref: "PN", honored: true },
      { memberId: "b", pref: "PN", honored: false },
    ]);
    expect(dayOutcomes("2027-03-01", assignments, prefs)).toEqual([]);
  });
  it("computes honoured rates for the team and for one person", () => {
    const team = preferenceRates(assignments, prefs);
    expect(team.prefer).toEqual({ honored: 1, total: 2 });
    expect(team.preferNot).toEqual({ honored: 2, total: 3 });
    expect(preferenceRates(assignments, prefs, "b").preferNot).toEqual({ honored: 1, total: 2 });
    expect(percent(team.prefer)).toBe(50);
    expect(percent(team.preferNot)).toBe(67);
    expect(percent({ honored: 0, total: 0 })).toBeNull();
  });
  it("lists the missed days for a person", () => {
    expect(missedDates(assignments, prefs, "a")).toEqual(["2027-03-12"]);
    expect(missedDates(assignments, prefs, "b")).toEqual(["2027-03-14"]);
  });
});

describe("diffVersions", () => {
  const next = {
    ...assignments,
    "2027-03-11": ["b"], // a loses a weekday
    "2027-03-14": ["a"], // a gains a Sunday
    "2027-03-15": ["a", "c"], // a gains the holiday
  };
  it("reports my gains and losses and the net change in my counts", () => {
    const diff = diffVersions(assignments, next, holidays, "a");
    expect(diff.added).toEqual(["2027-03-14", "2027-03-15"]);
    expect(diff.removed).toEqual(["2027-03-11"]);
    expect(diff.delta).toEqual({ shifts: 1, weekendDays: 1, holidays: 1 });
    expect(diff.changedDays).toEqual(["2027-03-11", "2027-03-14", "2027-03-15"]);
    expect(diff.myChangedDays).toEqual(["2027-03-11", "2027-03-14", "2027-03-15"]);
  });
  it("ignores order and finds nothing when versions match", () => {
    const same = { ...assignments, "2027-03-13": ["c", "a"] };
    const diff = diffVersions(assignments, same, holidays, "a");
    expect(diff.changedDays).toEqual([]);
    expect(diff.delta).toEqual({ shifts: 0, weekendDays: 0, holidays: 0 });
  });
  it("still lists changed days when nobody is signed in", () => {
    const diff = diffVersions(assignments, next, holidays, null);
    expect(diff.added).toEqual([]);
    expect(diff.changedDays).toHaveLength(3);
  });
});

describe("signed", () => {
  it("prefixes + and uses a real minus", () => {
    expect([signed(2), signed(-1), signed(0)]).toEqual(["+2", "−1", "0"]);
  });
});
