import { beforeEach, describe, expect, it, vi } from "vitest";

// The local store reads the signed-in email from a cookie.
let signedIn: string | null = null;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "fm_local_user" && signedIn ? { name, value: signedIn } : undefined,
  }),
}));

const { AVAILABILITY_ACTIVITY_EVERY_MS, noteAvailabilityUpdate, parseAvailabilityDiff } =
  await import("./availability");
const { localStore, resetLocalStore } = await import("./store-local");

async function newTeam() {
  signedIn = "nora@example.com";
  const store = localStore();
  const teamId = await store.createTeam({
    name: "Dream Team",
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

beforeEach(() => resetLocalStore());

describe("parseAvailabilityDiff", () => {
  it("accepts a painter diff in the team's year", () => {
    expect(
      parseAvailabilityDiff(
        { upserts: [{ date: "2027-03-01", state: "U" }], deletes: ["2027-03-02"] },
        2027,
      ),
    ).toEqual({ upserts: [{ date: "2027-03-01", state: "U" }], deletes: ["2027-03-02"] });
  });
  it("rejects other years, unknown states, duplicates and junk", () => {
    const bad = [
      { upserts: [{ date: "2028-01-01", state: "U" }], deletes: [] },
      { upserts: [{ date: "2027-01-01", state: "A" }], deletes: [] },
      { upserts: [{ date: "2027-01-01", state: "U" }], deletes: ["2027-01-01"] },
      { upserts: [], deletes: ["Jan 1"] },
      { upserts: "x", deletes: [] },
      null,
    ];
    for (const diff of bad) expect(() => parseAvailabilityDiff(diff, 2027)).toThrow();
  });
});

describe("local store: availability, homework, overrides", () => {
  it("writes your own days and homework, and nobody else's", async () => {
    const { store, teamId, me } = await newTeam();
    const { memberId } = await store.inviteMember(teamId, {
      name: "Ben",
      email: "ben@example.com",
      color: "teal",
    });

    await store.saveAvailability(me.id, {
      upserts: [
        { date: "2027-03-01", state: "U" },
        { date: "2027-03-02", state: "PW" },
      ],
      deletes: [],
    });
    await store.saveAvailability(me.id, { upserts: [], deletes: ["2027-03-02"] });
    expect(await store.listAvailability(teamId)).toEqual([
      { member_id: me.id, date: "2027-03-01", state: "U" },
    ]);
    await expect(
      store.saveAvailability(memberId, {
        upserts: [{ date: "2027-03-01", state: "U" }],
        deletes: [],
      }),
    ).rejects.toThrow("not_a_member");

    await store.setSubmitted(me.id, "2027-01-01T10:00:00.000Z");
    expect((await store.currentMember(teamId))?.submitted_at).toBe("2027-01-01T10:00:00.000Z");
    await expect(store.setSubmitted(memberId, "2027-01-01T10:00:00.000Z")).rejects.toThrow(
      "not_a_member",
    );
    expect((await store.lastActivity(teamId, "member.submitted", me.id))?.member_id).toBe(me.id);
  });

  it("logs availability.updated at most once per person per 5 minutes", async () => {
    const { store, teamId, me } = await newTeam();
    const t0 = Date.now();
    expect(await noteAvailabilityUpdate(store, teamId, me.id, 3, t0)).toBe(true);
    expect(await noteAvailabilityUpdate(store, teamId, me.id, 1, t0 + 60_000)).toBe(false);
    expect(
      await noteAvailabilityUpdate(
        store,
        teamId,
        me.id,
        1,
        t0 + AVAILABILITY_ACTIVITY_EVERY_MS + 1,
      ),
    ).toBe(true);
    const rows = (await store.listActivity(teamId)).filter(
      (a) => a.action === "availability.updated",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]!.member_id).toBe(me.id);
  });

  it("sets and clears per-date coverage overrides, logging each change", async () => {
    const { store, teamId } = await newTeam();
    await store.setCoverageOverrides(teamId, ["2027-12-31", "2027-12-24"], 0);
    await store.setCoverageOverrides(teamId, ["2027-12-31"], 2);
    await store.setCoverageOverrides(teamId, ["2027-12-31"], 2); // no-op
    expect(await store.listCoverageOverrides(teamId)).toEqual([
      { team_id: teamId, date: "2027-12-24", required: 0 },
      { team_id: teamId, date: "2027-12-31", required: 2 },
    ]);
    await store.setCoverageOverrides(teamId, ["2027-12-24"], null);
    expect((await store.listCoverageOverrides(teamId)).map((o) => o.date)).toEqual(["2027-12-31"]);
    const actions = (await store.listActivity(teamId))
      .map((a) => a.action)
      .filter((a) => a.startsWith("coverage."));
    expect(actions.sort()).toEqual([
      "coverage.added",
      "coverage.added",
      "coverage.removed",
      "coverage.updated",
    ]);

    signedIn = "zed@example.com";
    await expect(store.setCoverageOverrides(teamId, ["2027-01-01"], 1)).rejects.toThrow(
      "not_a_member",
    );
  });
});
