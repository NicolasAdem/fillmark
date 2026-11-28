import { describe, expect, it } from "vitest";
import { precheck } from "./precheck";
import type { SolveRequest } from "./types";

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
});
