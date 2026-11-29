import { describe, expect, it } from "vitest";
import { monthGrid, yearGrid } from "./calendar-grid";

describe("yearGrid", () => {
  it("lays 2027 out in 53 week columns starting on a Sunday", () => {
    const g = yearGrid(2027, 7);
    expect(g.weeks).toHaveLength(53);
    // 2027-01-01 is a Friday: Sunday-start puts it in row 5 of the first column.
    expect(g.weeks[0]!.indexOf("2027-01-01")).toBe(5);
    expect(g.weeks[0]!.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(g.weeks.flat().filter(Boolean)).toHaveLength(365);
  });
  it("starts on Monday when the week does", () => {
    const g = yearGrid(2027, 1);
    expect(g.weeks[0]!.indexOf("2027-01-01")).toBe(4);
    expect(g.weeks.flat().filter(Boolean)).toHaveLength(365);
  });
  it("counts leap years and finds every month start", () => {
    const g = yearGrid(2028, 1);
    expect(g.weeks.flat().filter(Boolean)).toHaveLength(366);
    expect(g.monthCols.map((m) => m.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(g.monthCols[0]).toEqual({ month: 1, col: 0 });
  });
});

describe("monthGrid", () => {
  it("pads to whole weeks", () => {
    const rows = monthGrid(2027, 2, 1); // Feb 2027: Mon 1 .. Sun 28 = exactly 4 weeks
    expect(rows).toHaveLength(4);
    expect(rows[0]![0]).toBe("2027-02-01");
    expect(rows[3]![6]).toBe("2027-02-28");
  });
  it("pads before the 1st and after the last day", () => {
    const rows = monthGrid(2027, 12, 7); // Dec 2027 starts on a Wednesday
    expect(rows[0]!.slice(0, 3)).toEqual([null, null, null]);
    expect(rows[0]![3]).toBe("2027-12-01");
    expect(rows.at(-1)!.filter(Boolean).at(-1)).toBe("2027-12-31");
    expect(rows.every((r) => r.length === 7)).toBe(true);
  });
});
