import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import {
  applyDates,
  initPainterState,
  type PainterAction,
  painterReducer,
  type PainterState,
  resolveTarget,
  summarize,
} from "./state";
import type { Marks } from "./types";

const config = { year: 2027, holidays: [], preferNotCap: 6 };

function run(state: PainterState, ...actions: PainterAction[]) {
  return actions.reduce(painterReducer, state);
}

describe("painting", () => {
  it("clicking a day with the same brush clears it", () => {
    const marks: Marks = { "2027-03-01": "U" };
    expect(resolveTarget(marks, "2027-03-01", "U")).toBe("A");
    expect(resolveTarget(marks, "2027-03-01", "PW")).toBe("PW");
    expect(resolveTarget(marks, "2027-03-02", "U")).toBe("U");
    expect(resolveTarget(marks, "2027-03-01", "A")).toBe("A");
  });

  it("a drag stroke is one undo step, whatever its path", () => {
    let s = initPainterState(config, {});
    s = run(
      s,
      { type: "strokeStart", date: "2027-07-14", brush: "U" },
      { type: "strokeMove", date: "2027-07-20" },
      { type: "strokeMove", date: "2027-08-02" },
      { type: "strokeMove", date: "2027-07-30" },
    );
    expect(Object.keys(s.present.marks)).toHaveLength(17);
    expect(s.past).toHaveLength(0); // nothing committed mid-stroke
    s = run(s, { type: "strokeEnd" });
    expect(s.past).toHaveLength(1);
    expect(s.notice).toMatchObject({ kind: "paint", count: 17, target: "U" });
    s = run(s, { type: "undo" });
    expect(s.present.marks).toEqual({});
    s = run(s, { type: "redo" });
    expect(summarize(s.present.marks).U).toBe(17);
  });

  it("dragging backwards paints the same range", () => {
    const s = run(
      initPainterState(config, {}),
      { type: "strokeStart", date: "2027-02-03", brush: "PW" },
      { type: "strokeMove", date: "2027-01-30" },
      { type: "strokeEnd" },
    );
    expect(Object.keys(s.present.marks).sort()).toEqual([
      "2027-01-30",
      "2027-01-31",
      "2027-02-01",
      "2027-02-02",
      "2027-02-03",
    ]);
  });

  it("a stroke that starts on a painted day erases with that brush", () => {
    const s = run(
      initPainterState(config, { "2027-05-01": "U", "2027-05-02": "U", "2027-05-03": "PW" }),
      { type: "strokeStart", date: "2027-05-01", brush: "U" },
      { type: "strokeMove", date: "2027-05-03" },
      { type: "strokeEnd" },
    );
    expect(s.present.marks).toEqual({});
  });

  it("keyboard extend (toggle off) paints even from an already-painted day", () => {
    const s = run(
      initPainterState(config, { "2027-05-01": "U" }),
      { type: "strokeStart", date: "2027-05-01", brush: "U", toggle: false },
      { type: "strokeMove", date: "2027-05-04" },
      { type: "strokeEnd" },
    );
    expect(summarize(s.present.marks).U).toBe(4);
  });

  it("a click on an unchanged day does not add history", () => {
    const s = run(
      initPainterState(config, {}),
      { type: "strokeStart", date: "2027-05-01", brush: "A" },
      { type: "strokeEnd" },
    );
    expect(s.past).toHaveLength(0);
  });

  it("new actions clear the redo stack; history is unlimited", () => {
    let s = initPainterState(config, {});
    for (let i = 1; i <= 60; i++) {
      const d = addDays("2027-01-01", i);
      s = run(s, { type: "paint", dates: [d], target: i % 2 ? "U" : "PW" });
    }
    expect(s.past).toHaveLength(60);
    s = run(s, { type: "undo" }, { type: "undo" });
    expect(s.future).toHaveLength(2);
    s = run(s, { type: "paint", dates: ["2027-04-01"], target: "U" });
    expect(s.future).toHaveLength(0);
    for (let i = 0; i < 59; i++) s = run(s, { type: "undo" });
    expect(s.present.marks).toEqual({});
    expect(run(s, { type: "undo" }).present).toBe(s.present);
  });

  it("ignores days outside the year", () => {
    const r = applyDates({}, ["2026-12-31", "2027-01-01", "2028-01-01"], "U", config);
    expect(r.changed).toEqual(["2027-01-01"]);
  });
});

describe("prefer-not cap", () => {
  it("stops at the monthly limit and says which months", () => {
    const s = run(
      initPainterState(config, { "2027-03-01": "PN" }),
      { type: "strokeStart", date: "2027-03-02", brush: "PN" },
      { type: "strokeMove", date: "2027-04-10" },
      { type: "strokeEnd" },
    );
    const s2 = summarize(s.present.marks);
    expect(s2.PN).toBe(12); // 6 in March (1 existing + 5), 6 in April
    expect(s.notice?.capped).toEqual([3, 4]);
    expect(s.present.marks["2027-03-06"]).toBe("PN");
    expect(s.present.marks["2027-03-07"]).toBeUndefined();
  });

  it("frees a slot when a prefer-not day is repainted", () => {
    const full: Record<string, "PN"> = {};
    for (let d = 1; d <= 6; d++) full[`2027-06-0${d}`] = "PN";
    const r1 = applyDates(full, ["2027-06-01", "2027-06-09"], "U", config);
    const r2 = applyDates(r1.marks, ["2027-06-10"], "PN", config);
    expect(r2.changed).toEqual(["2027-06-10"]);
    expect(applyDates(r2.marks, ["2027-06-11"], "PN", config).capped).toEqual([6]);
  });

  it("reports the cap even when nothing could change", () => {
    const full: Record<string, "PN"> = {};
    for (let d = 1; d <= 6; d++) full[`2027-06-0${d}`] = "PN";
    const s = run(initPainterState(config, full), {
      type: "paint",
      dates: ["2027-06-20"],
      target: "PN",
    });
    expect(s.past).toHaveLength(0);
    expect(s.notice).toMatchObject({ count: 0, capped: [6] });
  });
});

describe("patterns as chips", () => {
  it("applies with a brush and removes as one unit", () => {
    let s = initPainterState(config, { "2027-01-08": "PW" });
    s = run(s, {
      type: "applyPattern",
      id: "fri",
      pattern: { kind: "weekly", weekday: 5, from: "2027-01-01", to: "2027-01-31" },
      brush: "U",
    });
    expect(summarize(s.present.marks).U).toBe(5);
    expect(s.present.patterns).toHaveLength(1);
    // Paint over one Friday by hand: removal leaves it alone.
    s = run(s, { type: "paint", dates: ["2027-01-15"], target: "PW" });
    s = run(s, { type: "removePattern", id: "fri" });
    expect(s.present.patterns).toHaveLength(0);
    expect(s.present.marks).toEqual({ "2027-01-08": "PW", "2027-01-15": "PW" });
    expect(s.notice).toMatchObject({ kind: "unpattern", count: 4 });
    // Removing is itself undoable.
    s = run(s, { type: "undo" });
    expect(s.present.patterns).toHaveLength(1);
    expect(summarize(s.present.marks).U).toBe(4);
  });

  it("keeps days that another remaining pattern also paints", () => {
    let s = initPainterState(config, {});
    s = run(
      s,
      {
        type: "applyPattern",
        id: "a",
        pattern: { kind: "range", from: "2027-07-01", to: "2027-07-10" },
        brush: "U",
      },
      {
        type: "applyPattern",
        id: "b",
        pattern: { kind: "range", from: "2027-07-08", to: "2027-07-15" },
        brush: "U",
      },
      { type: "removePattern", id: "a" },
    );
    expect(Object.keys(s.present.marks).sort()[0]).toBe("2027-07-08");
    expect(summarize(s.present.marks).U).toBe(8);
  });
});
