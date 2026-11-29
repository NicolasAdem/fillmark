import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import { ensureDemoSchedules, weddingWeekend } from "./demo";
import { getStore } from "./store";
import { resetLocalStore } from "./store-local";

describe("ensureDemoSchedules", () => {
  beforeEach(() => resetLocalStore());

  it("tells the demo story with the real solver: v1 rejected by Ben, v2 approved by all", async () => {
    // Concurrent first visits share one build.
    await Promise.all([ensureDemoSchedules(DEMO_TEAM_ID), ensureDemoSchedules(DEMO_TEAM_ID)]);
    await ensureDemoSchedules(DEMO_TEAM_ID);

    const store = getStore(DEMO_TEAM_ID);
    const [versions, reviews, members, team] = await Promise.all([
      store.listSchedules(DEMO_TEAM_ID),
      store.listReviews(DEMO_TEAM_ID),
      store.listMembers(DEMO_TEAM_ID),
      store.getTeam(DEMO_TEAM_ID),
    ]);
    expect(versions.map((v) => `${v.version}:${v.status}`)).toEqual(["1:rejected", "2:approved"]);
    expect(team?.status).toBe("approved");
    expect(members.every((m) => m.submitted_at)).toBe(true);

    const [v1, v2] = versions as [(typeof versions)[0], (typeof versions)[0]];
    for (const v of [v1, v2]) {
      expect(["optimal", "feasible"]).toContain(v.rules_snapshot.solveStatus);
      expect(Object.keys(v.assignments)).toHaveLength(365);
      expect(v.fairness.length).toBeGreaterThan(0);
    }

    const ben = members.find((m) => m.name === "Ben")!;
    const ask = reviews.find((r) => r.schedule_id === v1.id && r.decision === "changes");
    expect(ask?.member_id).toBe(ben.id);
    expect(ask?.comment).toMatch(/sister's wedding is on \w+ \d+, 2027/);
    expect(reviews.filter((r) => r.schedule_id === v2.id && r.decision === "approve")).toHaveLength(
      3,
    );

    // Ben is off his wedding weekend in v2 and it shows as Unavailable; little else moved.
    const weekend = weddingWeekend(v1.assignments, ben.id, 2027)!;
    for (const d of weekend) expect(v2.assignments[d]).not.toContain(ben.id);
    const marks = await store.listAvailability(DEMO_TEAM_ID);
    for (const d of weekend) {
      expect(marks.find((a) => a.member_id === ben.id && a.date === d)?.state).toBe("U");
    }
    const changed = Object.keys(v2.assignments).filter(
      (d) => v2.assignments[d]?.join() !== v1.assignments[d]?.join(),
    );
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.length).toBeLessThan(40);
  }, 60_000);

  it("does nothing for real teams", async () => {
    await ensureDemoSchedules("00000000-0000-4000-8000-000000000000");
    expect(await getStore(DEMO_TEAM_ID).listSchedules(DEMO_TEAM_ID)).toEqual([]);
  });
});
