import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NewSchedule } from "./types";

// The local store reads the signed-in email from a cookie.
let signedIn: string | null = null;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "fm_local_user" && signedIn ? { name, value: signedIn } : undefined,
  }),
}));

const { localStore, resetLocalStore } = await import("./store-local");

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

async function newTeam() {
  signedIn = "nora@example.com";
  const store = localStore();
  const teamId = await store.createTeam({
    name: "Night Owls",
    year: 2027,
    country: "US",
    region: null,
    weekStart: 1,
    coverage: { weekday: 1, weekend: 1, holiday: 1 },
    creatorName: "Nora",
    creatorColor: "indigo",
  });
  const me = (await store.currentMember(teamId))!;
  return { store, teamId, me };
}

beforeEach(() => {
  resetLocalStore();
  signedIn = null;
});

describe("listSchedules", () => {
  it("returns every version of a team with its assignments, oldest first", async () => {
    const { store, teamId } = await newTeam();
    expect(await store.listSchedules(teamId)).toEqual([]);
    await store.insertSchedule(teamId, record(1));
    await store.insertSchedule(teamId, record(2));
    await store.insertSchedule(teamId, record(3));
    const all = await store.listSchedules(teamId);
    expect(all.map((s) => s.version)).toEqual([1, 2, 3]);
    expect(all[1]?.assignments).toEqual({ "2027-01-01": ["m2"] });
    expect((await store.latestSchedule(teamId))?.version).toBe(3);
  });
});

describe("collecting lock (mirrors the collecting_lock migration)", () => {
  it("refuses paint and homework outside collecting, and reopens after", async () => {
    const { store, teamId, me } = await newTeam();
    await store.saveAvailability(me.id, {
      upserts: [{ date: "2027-03-01", state: "U" }],
      deletes: [],
    });
    await store.updateTeam(teamId, { status: "review" });
    await expect(
      store.saveAvailability(me.id, { upserts: [{ date: "2027-03-02", state: "U" }], deletes: [] }),
    ).rejects.toMatchObject({ code: "team_locked" });
    await expect(store.paint(me.id, ["2027-03-02"], "PN")).rejects.toMatchObject({
      code: "team_locked",
    });
    await expect(store.setSubmitted(me.id, new Date().toISOString())).rejects.toMatchObject({
      code: "team_locked",
    });

    await store.updateTeam(teamId, { status: "collecting" }); // a change request
    await store.paint(me.id, ["2027-03-02"], "PN");
    await store.setSubmitted(me.id, new Date().toISOString());
    expect((await store.currentMember(teamId))?.submitted_at).not.toBeNull();
  });
});

describe("the demo team", () => {
  it("is read-only for everyone, except calendar-feed links", async () => {
    const store = localStore();
    const anna = (await store.currentMember("demo"))!;
    await expect(store.updateTeam("demo", { name: "Hacked" })).rejects.toMatchObject({
      code: "demo_read_only",
    });
    await expect(store.insertSchedule("demo", record(1))).rejects.toMatchObject({
      code: "demo_read_only",
    });
    await expect(store.paint(anna.id, ["2027-03-02"], "U")).rejects.toMatchObject({
      code: "demo_read_only",
    });
    expect((await store.getTeam("demo"))?.name).toBe("Dream Team");
    expect(await store.rotateFeedToken(anna.id)).toMatch(/^[A-Za-z0-9_-]{20,}$/);
  });
});
