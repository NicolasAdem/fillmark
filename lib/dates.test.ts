import { describe, expect, it } from "vitest";
import {
  addDays,
  dateRange,
  datesOfYear,
  diffDays,
  isoWeekday,
  isWeekend,
  startOfWeek,
  weekendKey,
} from "./dates";

describe("dates", () => {
  it("lists every day of normal and leap years", () => {
    expect(datesOfYear(2027)).toHaveLength(365);
    expect(datesOfYear(2028)).toHaveLength(366);
    expect(datesOfYear(2027)[0]).toBe("2027-01-01");
    expect(datesOfYear(2027).at(-1)).toBe("2027-12-31");
  });

  it("does calendar arithmetic without time zones", () => {
    expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(diffDays("2027-01-01", "2027-12-31")).toBe(364);
    expect(dateRange("2027-02-27", "2027-03-02")).toEqual([
      "2027-02-27",
      "2027-02-28",
      "2027-03-01",
      "2027-03-02",
    ]);
  });

  it("knows weekdays and weekends", () => {
    expect(isoWeekday("2027-01-01")).toBe(5); // Friday
    expect(isWeekend("2027-01-02")).toBe(true);
    expect(weekendKey("2027-01-03")).toBe("2027-01-02");
    expect(weekendKey("2027-01-04")).toBeNull();
    expect(startOfWeek("2027-01-06", 1)).toBe("2027-01-04");
    expect(startOfWeek("2027-01-06", 7)).toBe("2027-01-03");
  });
});
