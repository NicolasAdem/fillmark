import { describe, expect, it } from "vitest";
import { formatDate, formatList, weekdayLabels, weekStartForCountry } from "./format";

describe("locale-aware formatting", () => {
  it("picks the week start from the team's country", () => {
    expect(weekStartForCountry("US")).toBe(7);
    expect(weekStartForCountry("GB")).toBe(1);
    expect(weekStartForCountry("DE")).toBe(1);
    expect(weekStartForCountry("BR")).toBe(7);
  });

  it("formats calendar days in UTC, regionally", () => {
    expect(formatDate("2027-12-24", "short", "US")).toBe("Dec 24");
    expect(formatDate("2027-12-24", "short", "GB")).toBe("24 Dec");
    // ICU versions differ on the comma after the weekday.
    expect(formatDate("2027-01-01", "long", "GB")).toMatch(/^Friday,? 1 January 2027$/);
  });

  it("lists names and weekdays", () => {
    expect(formatList(["Anna", "Ben", "Chloe"], "US")).toBe("Anna, Ben, and Chloe");
    expect(weekdayLabels(7, "short", "US").map((d) => d.label)).toEqual([
      "Sun",
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
    ]);
  });
});
