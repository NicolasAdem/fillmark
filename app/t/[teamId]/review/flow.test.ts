import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mailer } from "./flow";

// The local store reads the signed-in email from a cookie.
let signedIn: string | null = null;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "fm_local_user" && signedIn ? { name, value: signedIn } : undefined,
  }),
}));

const { localStore, resetLocalStore } = await import("@/lib/data/store-local");
const { applyReview, nudgeReviewer } = await import("./flow");

const EMAILS = { nora: "nora@example.com", ben: "ben@example.com", chloe: "chloe@example.com" };

function fakeMailer() {
  const calls = {
    changes: [] as Array<Parameters<Mailer["changesRequested"]>[0]>,
    approved: [] as Array<Parameters<Mailer["approved"]>[0]>,
    nudges: [] as Array<Parameters<Mailer["reviewNudge"]>[0]>,
  };
  const mail: Mailer = {
    changesRequested: async (i) => (calls.changes.push(i), true),
    approved: async (i) => (calls.approved.push(i), true),
    reviewNudge: async (i) => (calls.nudges.push(i), true),
  };
  return { calls, mail };
}

/** A team of three with everyone joined and a reviewable draft (v1). */
async function teamWithDraft() {
  signedIn = EMAILS.nora;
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
  for (const [name, email, color] of [
    ["Ben", EMAILS.ben, "sky"],
    ["Chloe", EMAILS.chloe, "teal"],
  ] as const) {
    const { token } = await store.inviteMember(teamId, { name, email, color });
    signedIn = email;
    await store.acceptInvite(token);
    signedIn = EMAILS.nora;
  }
  const schedule = await newDraft(teamId);
  await store.updateTeam(teamId, { status: "review" });
  return { store, teamId, schedule };
}

async function newDraft(teamId: string) {
  const store = localStore();
  return store.insertSchedule(teamId, {
    assignments: {},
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
}

async function as(email: string, fn: () => Promise<unknown>) {
  signedIn = email;
  return fn();
}

function runner() {
  const jobs: Array<() => Promise<unknown>> = [];
  return {
    schedule: (job: () => Promise<unknown>) => void jobs.push(job),
    flush: async () => {
      for (const j of jobs.splice(0)) await j();
    },
  };
}

beforeEach(() => {
  resetLocalStore();
  signedIn = null;
});

describe("approval flow (local store)", () => {
  it("approves the schedule and the team when everyone approves, and emails everyone once", async () => {
    const { store, teamId, schedule } = await teamWithDraft();
    const { calls, mail } = fakeMailer();
    const run = runner();

    for (const email of [EMAILS.nora, EMAILS.ben]) {
      const res = await as(email, () =>
        applyReview(store, teamId, { decision: "approve" }, { ...run, mail }),
      );
      expect(res).toEqual({ ok: true, data: { decision: "approve", scheduleStatus: "draft" } });
    }
    await run.flush();
    expect(calls.approved).toHaveLength(0);
    expect((await store.getTeam(teamId))?.status).toBe("review");

    const last = await as(EMAILS.chloe, () =>
      applyReview(store, teamId, { decision: "approve" }, { ...run, mail }),
    );
    expect(last).toEqual({ ok: true, data: { decision: "approve", scheduleStatus: "approved" } });
    await run.flush();

    expect((await store.latestSchedule(teamId))?.status).toBe("approved");
    expect((await store.getTeam(teamId))?.status).toBe("approved");
    expect(calls.approved).toHaveLength(1);
    expect(calls.approved[0]).toMatchObject({
      teamId,
      version: 1,
      scheduleId: schedule.id,
      to: expect.arrayContaining(Object.values(EMAILS)),
    });
    const actions = (await store.listActivity(teamId, 50)).map((a) => a.action);
    expect(actions).toContain("schedule.approved");
  });

  it("one request for changes rejects v1, reopens the team and emails the comment verbatim", async () => {
    const { store, teamId, schedule } = await teamWithDraft();
    const { calls, mail } = fakeMailer();
    const run = runner();
    await as(EMAILS.nora, () =>
      applyReview(store, teamId, { decision: "approve" }, { ...run, mail }),
    );

    const comment = "I'm at a conference 14-18 March,\nand on call on the 16th.";
    const res = await as(EMAILS.ben, () =>
      applyReview(
        store,
        teamId,
        { decision: "changes", reason: "availability", comment },
        { ...run, mail },
      ),
    );
    expect(res).toEqual({ ok: true, data: { decision: "changes", scheduleStatus: "rejected" } });
    await run.flush();

    expect((await store.latestSchedule(teamId))?.status).toBe("rejected");
    expect((await store.getTeam(teamId))?.status).toBe("collecting");
    expect(calls.approved).toHaveLength(0);
    expect(calls.changes).toHaveLength(1);
    expect(calls.changes[0]).toMatchObject({
      byName: "Ben",
      reason: "availability",
      comment,
      version: 1,
      scheduleId: schedule.id,
    });
    expect(calls.changes[0]?.to).toHaveLength(3);

    // Closed: nobody can review v1 any more.
    const late = await as(EMAILS.chloe, () =>
      applyReview(store, teamId, { decision: "approve" }, { ...run, mail }),
    );
    expect(late).toEqual({ ok: false, error: "schedule_closed" });
  });

  it("lets people change their decision until the schedule is decided", async () => {
    const { store, teamId } = await teamWithDraft();
    const { calls, mail } = fakeMailer();
    const run = runner();
    const review = (email: string, input: object) =>
      as(email, () => applyReview(store, teamId, input, { ...run, mail }));

    await review(EMAILS.nora, { decision: "approve" });
    await review(EMAILS.ben, { decision: "approve" });
    // Ben thinks again: a second tap on Approve is a no-op, not a duplicate review.
    await review(EMAILS.ben, { decision: "approve" });
    let reviews = await store.listReviews(teamId);
    expect(reviews.filter((r) => r.decision === "approve")).toHaveLength(2);

    // Ben switches to changes: that rejects the schedule.
    const switched = await review(EMAILS.ben, {
      decision: "changes",
      reason: "fairness",
      comment: "Chloe has more weekends than me.",
    });
    expect(switched).toMatchObject({ ok: true, data: { scheduleStatus: "rejected" } });
    reviews = await store.listReviews(teamId);
    expect(reviews.find((r) => r.decision === "changes")?.reason_category).toBe("fairness");
    expect(reviews).toHaveLength(2);
    await run.flush();
    expect(calls.changes).toHaveLength(1);
  });

  it("validates input before touching anything", async () => {
    const { store, teamId } = await teamWithDraft();
    const run = runner();
    const bad = await applyReview(
      store,
      teamId,
      { decision: "changes", reason: "fairness", comment: "meh" },
      { ...run, mail: fakeMailer().mail },
    );
    expect(bad).toEqual({ ok: false, error: "comment_too_short" });
    expect(await store.listReviews(teamId)).toHaveLength(0);
    expect((await store.latestSchedule(teamId))?.status).toBe("draft");
  });

  it("reviews v2 independently: v1 stays rejected, v2 can be approved", async () => {
    const { store, teamId } = await teamWithDraft();
    const run = runner();
    const { mail } = fakeMailer();
    await as(EMAILS.ben, () =>
      applyReview(
        store,
        teamId,
        { decision: "changes", reason: "other", comment: "Please rebalance the weekends." },
        { ...run, mail },
      ),
    );
    await as(EMAILS.nora, () => newDraft(teamId));
    for (const email of Object.values(EMAILS)) {
      await as(email, () => applyReview(store, teamId, { decision: "approve" }, { ...run, mail }));
    }
    const versions = await store.listSchedules(teamId);
    expect(versions.map((v) => `${v.version}:${v.status}`)).toEqual(["2:approved", "1:rejected"]);
    expect((await store.getTeam(teamId))?.status).toBe("approved");
  });
});

describe("nudging reviewers", () => {
  it("emails someone who hasn't reviewed, once per 24 hours", async () => {
    const { store, teamId } = await teamWithDraft();
    const { calls, mail } = fakeMailer();
    const run = runner();
    const members = await store.listMembers(teamId);
    const ben = members.find((m) => m.name === "Ben")!;
    const nora = members.find((m) => m.name === "Nora")!;
    await as(EMAILS.ben, () =>
      applyReview(store, teamId, { decision: "approve" }, { ...run, mail }),
    );

    const t0 = Date.parse("2027-01-05T09:00:00Z");
    // Ben already reviewed, and nobody nudges themselves.
    expect(
      await as(EMAILS.nora, () => nudgeReviewer(store, teamId, ben.id, { now: t0, mail })),
    ).toEqual({
      ok: false,
      error: "invalid_input",
    });
    expect(
      await as(EMAILS.nora, () => nudgeReviewer(store, teamId, nora.id, { now: t0, mail })),
    ).toMatchObject({
      ok: false,
    });

    const chloe = members.find((m) => m.name === "Chloe")!;
    const first = await as(EMAILS.nora, () => nudgeReviewer(store, teamId, chloe.id, { mail }));
    expect(first).toMatchObject({ ok: true });
    expect(calls.nudges).toEqual([
      expect.objectContaining({ to: EMAILS.chloe, name: "Chloe", fromName: "Nora", version: 1 }),
    ]);

    const again = await as(EMAILS.nora, () => nudgeReviewer(store, teamId, chloe.id, { mail }));
    expect(again).toMatchObject({ ok: false, error: "too_soon" });
    expect(calls.nudges).toHaveLength(1);
  });
});
