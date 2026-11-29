import { describe, expect, it } from "vitest";
import { datesOfYear } from "@/lib/dates";
import {
  buildItems,
  indexAt,
  monthAt,
  MONTH_HEIGHT,
  ROW_HEIGHT,
  visibleRange,
} from "./list-layout";

const heights = { month: 40, row: 60 };

describe("buildItems", () => {
  it("puts a header before each month and stacks everything without gaps", () => {
    const { items, total } = buildItems(datesOfYear(2027), heights);
    expect(items.filter((i) => i.kind === "month")).toHaveLength(12);
    expect(items.filter((i) => i.kind === "day")).toHaveLength(365);
    expect(total).toBe(12 * 40 + 365 * 60);
    items.slice(1).forEach((item, i) => {
      const prev = items[i]!;
      expect(item.top).toBe(prev.top + prev.height);
    });
  });
  it("skips months that have no days (a filtered list)", () => {
    const { items } = buildItems(["2027-03-02", "2027-03-09", "2027-07-01"]);
    expect(items.map((i) => i.kind)).toEqual(["month", "day", "day", "month", "day"]);
    expect(items[0]!.height).toBe(MONTH_HEIGHT);
    expect(items[1]!.height).toBe(ROW_HEIGHT);
  });
  it("is empty for no days", () => {
    expect(buildItems([])).toEqual({ items: [], total: 0 });
  });
});

describe("windowing", () => {
  const { items } = buildItems(datesOfYear(2027), heights);

  it("finds the item under a scroll offset", () => {
    expect(indexAt(items, 0)).toBe(0);
    expect(indexAt(items, 39)).toBe(0);
    expect(indexAt(items, 40)).toBe(1); // first day row
    expect(indexAt(items, 1e9)).toBe(items.length - 1);
  });

  it("renders only what is on screen plus overscan", () => {
    const [start, end] = visibleRange(items, 5_000, 600, 4);
    expect(end - start).toBeLessThan(25);
    expect(items[start]!.top).toBeLessThanOrEqual(5_000);
    expect(items[end - 1]!.top + items[end - 1]!.height).toBeGreaterThanOrEqual(5_600);
  });

  it("clamps at both ends", () => {
    expect(visibleRange(items, 0, 600, 6)[0]).toBe(0);
    expect(visibleRange(items, 1e9, 600, 6)[1]).toBe(items.length);
    expect(visibleRange([], 0, 600)).toEqual([0, 0]);
  });

  it("knows which month is pinned", () => {
    expect(monthAt(items, 0)).toBe(1);
    const feb = items.find((i) => i.kind === "month" && i.month === 2)!;
    expect(monthAt(items, feb.top - 1)).toBe(1);
    expect(monthAt(items, feb.top)).toBe(2);
    expect(monthAt(items, feb.top + 500)).toBe(2);
  });
});
