import { beforeEach, describe, expect, it } from "vitest";
import { getStore } from "./store";
import { resetLocalStore } from "./store-local";
import type { NewSchedule } from "./types";

const record = (n: number): NewSchedule => ({
  assignments: { "2027-01-01": [`m${n}`] },
  stats: {},
  fairness: [],
  conflicts: [],
  rules_snapshot: {
    rules: [],
    coverage: { weekday: 1, weekend: 1, holiday: 1 },
    holidays: [],
    solveStatus: "optimal",
    solveMs: 1,
  },
});

describe("listSchedules", () => {
  beforeEach(() => resetLocalStore());

  it("returns every version of a team, oldest first", async () => {
    const store = getStore("demo");
    expect(await store.listSchedules("demo")).toEqual([]);
    await store.insertSchedule("demo", record(1));
    await store.insertSchedule("demo", record(2));
    await store.insertSchedule("demo", record(3));
    const all = await store.listSchedules("demo");
    expect(all.map((s) => s.version)).toEqual([1, 2, 3]);
    expect((await store.latestSchedule("demo"))?.version).toBe(3);
  });
});
