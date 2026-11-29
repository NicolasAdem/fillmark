import { describe, expect, it } from "vitest";
import { isoWeekday } from "@/lib/dates";
import { expandPattern, nextWeekday, parseRangeText } from "./patterns";

const ctx = {
  year: 2027,
  holidays: [
    { date: "2027-01-01", name: "New Year's Day" },
    { date: "2027-07-05", name: "Independence Day (observed)" },
    { date: "2027-12-25", name: "Christmas Day" },
    { date: "2026-12-25", name: "Christmas Day" },
  ],
};

describe("expandPattern: weekly", () => {
  it("paints every Friday between two dates, inclusive", () => {
    const dates = expandPattern(
      { kind: "weekly", weekday: 5, from: "2027-03-01", to: "2027-03-26" },
      ctx,
    );
    expect(dates).toEqual(["2027-03-05", "2027-03-12", "2027-03-19", "2027-03-26"]);
    expect(dates.every((d) => isoWeekday(d) === 5)).toBe(true);
  });

  it("crosses month boundaries and accepts reversed bounds", () => {
    const dates = expandPattern(
      { kind: "weekly", weekday: 1, from: "2027-02-20", to: "2027-01-25" },
      ctx,
    );
    expect(dates).toEqual(["2027-01-25", "2027-02-01", "2027-02-08", "2027-02-15"]);
  });

  it("clips to the painter's year", () => {
    const dates = expandPattern(
      { kind: "weekly", weekday: 7, from: "2026-12-01", to: "2028-01-31" },
      ctx,
    );
    expect(dates[0]).toBe("2027-01-03");
    expect(dates.at(-1)).toBe("2027-12-26");
    expect(dates).toHaveLength(52);
  });

  it("covers the whole year: 52 Fridays in 2027", () => {
    expect(
      expandPattern({ kind: "weekly", weekday: 5, from: "2027-01-01", to: "2027-12-31" }, ctx),
    ).toHaveLength(53); // 2027 starts on a Friday
  });
});

describe("expandPattern: every other week", () => {
  it("alternates weeks from the first matching day", () => {
    const dates = expandPattern({ kind: "biweekly", weekday: 2, start: "2027-01-01" }, ctx);
    expect(dates.slice(0, 4)).toEqual(["2027-01-05", "2027-01-19", "2027-02-02", "2027-02-16"]);
    expect(dates.at(-1)).toBe("2027-12-21");
    expect(dates).toHaveLength(26);
  });

  it("starting mid-year runs to 31 December, across months", () => {
    const dates = expandPattern({ kind: "biweekly", weekday: 5, start: "2027-11-20" }, ctx);
    expect(dates).toEqual(["2027-11-26", "2027-12-10", "2027-12-24"]);
  });

  it("keeps the fortnight rhythm when the start is in the previous year", () => {
    // Fridays from 25 Dec 2026: 25 Dec, 8 Jan, 22 Jan... (1 Jan 2027 is the off week)
    const dates = expandPattern({ kind: "biweekly", weekday: 5, start: "2026-12-25" }, ctx);
    expect(dates.slice(0, 3)).toEqual(["2027-01-08", "2027-01-22", "2027-02-05"]);
    const odd = expandPattern({ kind: "biweekly", weekday: 5, start: "2026-12-18" }, ctx);
    expect(odd[0]).toBe("2027-01-01");
  });

  it("is empty when it starts after the year", () => {
    expect(expandPattern({ kind: "biweekly", weekday: 1, start: "2028-01-03" }, ctx)).toEqual([]);
  });
});

describe("expandPattern: ranges", () => {
  it("spans months", () => {
    const dates = expandPattern({ kind: "range", from: "2027-07-14", to: "2027-08-02" }, ctx);
    expect(dates).toHaveLength(20);
    expect(dates[0]).toBe("2027-07-14");
    expect(dates.at(-1)).toBe("2027-08-02");
  });

  it("spans years and is clipped at both ends", () => {
    expect(expandPattern({ kind: "range", from: "2027-12-28", to: "2028-01-03" }, ctx)).toEqual([
      "2027-12-28",
      "2027-12-29",
      "2027-12-30",
      "2027-12-31",
    ]);
    expect(expandPattern({ kind: "range", from: "2026-12-30", to: "2027-01-02" }, ctx)).toEqual([
      "2027-01-01",
      "2027-01-02",
    ]);
    expect(expandPattern({ kind: "range", from: "2028-02-01", to: "2028-02-03" }, ctx)).toEqual([]);
  });

  it("handles leap days", () => {
    const dates = expandPattern(
      { kind: "range", from: "2028-02-27", to: "2028-03-01" },
      { ...ctx, year: 2028 },
    );
    expect(dates).toEqual(["2028-02-27", "2028-02-28", "2028-02-29", "2028-03-01"]);
  });
});

describe("expandPattern: holidays and weekends", () => {
  it("takes the year's public holidays only", () => {
    expect(expandPattern({ kind: "holidays" }, ctx)).toEqual([
      "2027-01-01",
      "2027-07-05",
      "2027-12-25",
    ]);
  });

  it("finds every Saturday and Sunday in a month", () => {
    expect(expandPattern({ kind: "weekends", month: 2 }, ctx)).toEqual([
      "2027-02-06",
      "2027-02-07",
      "2027-02-13",
      "2027-02-14",
      "2027-02-20",
      "2027-02-21",
      "2027-02-27",
      "2027-02-28",
    ]);
    expect(expandPattern({ kind: "weekends", month: 1 }, ctx)).toHaveLength(10);
  });
});

describe("nextWeekday", () => {
  it("returns the same day when it already matches", () => {
    expect(nextWeekday("2027-01-01", 5)).toBe("2027-01-01");
    expect(nextWeekday("2027-01-01", 4)).toBe("2027-01-07");
  });
});

describe("parseRangeText", () => {
  const p = (s: string, dayFirst = false) => parseRangeText(s, 2027, { dayFirst });

  it("parses the classic vacation", () => {
    expect(p("Jul 14 - Aug 2")).toEqual({ from: "2027-07-14", to: "2027-08-02" });
    expect(p("July 14 – August 2")).toEqual({ from: "2027-07-14", to: "2027-08-02" });
    expect(p("jul 14 to aug 2")).toEqual({ from: "2027-07-14", to: "2027-08-02" });
    expect(p("14 Jul - 2 Aug")).toEqual({ from: "2027-07-14", to: "2027-08-02" });
    expect(p("14th July until 2nd August")).toEqual({ from: "2027-07-14", to: "2027-08-02" });
  });

  it("borrows a shared month", () => {
    expect(p("Jul 14-18")).toEqual({ from: "2027-07-14", to: "2027-07-18" });
    expect(p("14-18 Jul")).toEqual({ from: "2027-07-14", to: "2027-07-18" });
  });

  it("parses single days", () => {
    expect(p("Oct 14")).toEqual({ from: "2027-10-14", to: "2027-10-14" });
    expect(p("2027-10-14")).toEqual({ from: "2027-10-14", to: "2027-10-14" });
  });

  it("wraps into the next year when the end comes first", () => {
    expect(p("Dec 28 - Jan 3")).toEqual({ from: "2027-12-28", to: "2028-01-03" });
    expect(p("Dec 20 2026 - Jan 5 2027")).toEqual({ from: "2026-12-20", to: "2027-01-05" });
    expect(p("Dec 20 - Jan 5 2027")).toEqual({ from: "2026-12-20", to: "2027-01-05" });
  });

  it("parses ISO ranges", () => {
    expect(p("2027-07-14 - 2027-08-02")).toEqual({ from: "2027-07-14", to: "2027-08-02" });
    expect(p("2027-12-30 to 2028-01-02")).toEqual({ from: "2027-12-30", to: "2028-01-02" });
  });

  it("reads numeric dates in the team's order", () => {
    expect(p("7/14 - 8/2")).toEqual({ from: "2027-07-14", to: "2027-08-02" });
    expect(p("14/7 - 2/8", true)).toEqual({ from: "2027-07-14", to: "2027-08-02" });
  });

  it("keeps a leading label", () => {
    expect(p("Vacation: Jul 14 - Aug 2")).toEqual({
      from: "2027-07-14",
      to: "2027-08-02",
      label: "Vacation",
    });
    expect(p("Trip to Lisbon Mar 22 - Apr 2")).toEqual({
      from: "2027-03-22",
      to: "2027-04-02",
      label: "Trip to Lisbon",
    });
  });

  it("rejects nonsense and impossible dates", () => {
    expect(p("")).toBeNull();
    expect(p("soon")).toBeNull();
    expect(p("Feb 30")).toBeNull();
    expect(p("Jul 14 - ")).toEqual({ from: "2027-07-14", to: "2027-07-14" });
    expect(p("Jul 14 - banana")).toBeNull();
    expect(p("Aug 2 2027 - Jul 14 2027")).toBeNull();
  });
});
