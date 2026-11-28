import { describe, expect, it } from "vitest";
import { getPublicHolidays, listRegions } from "./holidays";

describe("holidays", () => {
  it("returns US federal holidays for 2027", () => {
    const hs = getPublicHolidays(2027, "US");
    const dates = hs.map((h) => h.date);
    expect(dates).toContain("2027-01-01");
    expect(dates).toContain("2027-07-04");
    expect(dates).toContain("2027-12-25");
    expect(new Set(dates).size).toBe(dates.length);
    expect(dates).toEqual([...dates].sort());
  });

  it("knows regions", () => {
    expect(listRegions("US").some((r) => r.code === "CA")).toBe(true);
  });
});
