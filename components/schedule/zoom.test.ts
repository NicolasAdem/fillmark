import { describe, expect, it } from "vitest";
import { dayWidth, labelDetail, MONTH_DAY_PX, stepZoom } from "./zoom";

describe("dayWidth", () => {
  it("fits the year on a wide screen and scrolls on a narrow one", () => {
    expect(dayWidth("year", 1095, 365)).toBeCloseTo(3);
    expect(dayWidth("year", 300, 365)).toBe(2);
  });
  it("shows about a quarter at quarter zoom, and a name-sized day at month zoom", () => {
    expect(dayWidth("quarter", 1095, 365)).toBe(18);
    expect(dayWidth("quarter", 2190, 365)).toBeCloseTo(24);
    expect(dayWidth("month", 1000, 365)).toBe(MONTH_DAY_PX);
  });
});

describe("stepZoom", () => {
  it("moves one level and stops at the ends", () => {
    expect(stepZoom("year", "in")).toBe("quarter");
    expect(stepZoom("quarter", "in")).toBe("month");
    expect(stepZoom("month", "in")).toBe("month");
    expect(stepZoom("year", "out")).toBe("year");
    expect(stepZoom("month", "out")).toBe("quarter");
  });
});

describe("labelDetail", () => {
  it("prints names only when they fit", () => {
    expect(labelDetail(3)).toBe("none");
    expect(labelDetail(18)).toBe("initials");
    expect(labelDetail(MONTH_DAY_PX)).toBe("name");
  });
});
