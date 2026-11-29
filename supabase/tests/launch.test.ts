/**
 * Contract 1.3 (migration 20261130000000_launch.sql): limits, self-service and next year.
 * Runs on PGlite by default and on the real project with RLS_TARGET=remote (harness.ts).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openTestDb, type TestDb, type TestUser } from "./harness";

let t: TestDb;
let u: Record<"anna" | "ben" | "chloe" | "zed" | "solo" | "spam", TestUser>;

const createTeam = (who: TestUser, name: string, year = 2027) =>
  t.as(
    who,
    async () =>
      (
        await t.one<{ id: string }>("select public.create_team($1, $2, 'DE', $3) as id", [
          name,
          year,
          "Me",
        ])
      ).id,
  );
const invite = (who: TestUser, teamId: string, invitee: TestUser, name: string) =>
  t.as(who, () =>
    t.one<{ member_id: string; token: string }>("select * from public.invite_member($1, $2, $3)", [
      teamId,
      name,
      invitee.email,
    ]),
  );
const memberOf = async (teamId: string, who: TestUser) =>
  (
    await t.one<{ id: string }>("select id from public.members where team_id = $1 and email = $2", [
      teamId,
      who.email,
    ])
  ).id;

beforeAll(async () => {
  t = await openTestDb();
  u = {
    anna: t.user("anna"),
    ben: t.user("ben"),
    chloe: t.user("chloe"),
    zed: t.user("zed"),
    solo: t.user("solo"),
    spam: t.user("spam"),
  };
  await t.addUsers(Object.values(u));
}, 120_000);

afterAll(async () => {
  await t?.cleanup();
}, 60_000);

describe("launch migration (contract 1.3)", () => {
  let team: string;

  it("claim_invites joins every team that invited your address", async () => {
    team = await createTeam(u.anna, "Night Owls");
    await invite(u.anna, team, u.ben, "Ben");
    await invite(u.anna, team, u.chloe, "Chloe");
    expect(
      await t.as(u.ben, () => t.q("select * from public.teams where id = $1", [team])),
    ).toEqual([]);
    const { n } = await t.as(u.ben, () =>
      t.one<{ n: number }>("select public.claim_invites() as n"),
    );
    expect(n).toBe(1);
    expect(
      await t.as(u.ben, () => t.q("select id from public.teams where id = $1", [team])),
    ).toHaveLength(1);
    // Idempotent, and nobody else's invite is touched.
    expect(
      (await t.as(u.ben, () => t.one<{ n: number }>("select public.claim_invites() as n"))).n,
    ).toBe(0);
    const chloe = await t.one<{ user_id: string | null }>(
      "select user_id from public.members where team_id = $1 and email = $2",
      [team, u.chloe.email],
    );
    expect(chloe.user_id).toBeNull();
    await t.as(u.chloe, () => t.q("select public.claim_invites()"));
  });

  it("any member removes a teammate; reviews stay, anonymised", async () => {
    const v1 = await t.as(u.anna, () =>
      t.one<{ id: string }>("insert into public.schedules (team_id) values ($1) returning id", [
        team,
      ]),
    );
    const chloeId = await memberOf(team, u.chloe);
    const annaId = await memberOf(team, u.anna);
    const benId = await memberOf(team, u.ben);
    await t.as(u.chloe, () =>
      t.q(
        "insert into public.reviews (schedule_id, member_id, decision) values ($1, $2, 'approve')",
        [v1.id, chloeId],
      ),
    );
    await t.as(u.anna, () =>
      t.q(
        "insert into public.reviews (schedule_id, member_id, decision) values ($1, $2, 'approve')",
        [v1.id, annaId],
      ),
    );
    // Ben (an equal) removes Chloe: her approval stays without her name on it.
    await t.as(u.ben, () => t.q("delete from public.members where id = $1", [chloeId]));
    const reviews = await t.as(u.anna, () =>
      t.q<{ member_id: string | null }>(
        "select member_id from public.reviews where schedule_id = $1 order by member_id nulls first",
        [v1.id],
      ),
    );
    expect(reviews.map((r) => r.member_id)).toEqual([null, annaId]);
    const removed = await t.as(u.anna, () =>
      t.one<{ member_id: string; details: { name: string } }>(
        "select member_id, details from public.activity where team_id = $1 and action = 'member.removed'",
        [team],
      ),
    );
    expect(removed.member_id).toBe(benId);
    expect(removed.details.name).toBe("Chloe");
    // An anonymised approval doesn't count: Ben still has to decide.
    expect(
      (
        await t.one<{ status: string }>("select status from public.schedules where id = $1", [
          v1.id,
        ])
      ).status,
    ).toBe("draft");
    await t.as(u.ben, () =>
      t.q(
        "insert into public.reviews (schedule_id, member_id, decision) values ($1, $2, 'approve')",
        [v1.id, benId],
      ),
    );
    expect(
      (await t.one<{ status: string }>("select status from public.teams where id = $1", [team]))
        .status,
    ).toBe("approved");
  });

  it("leaving approves a draft everyone left has already approved", async () => {
    const other = await createTeam(u.anna, "Early Birds");
    await invite(u.anna, other, u.ben, "Ben");
    await invite(u.anna, other, u.zed, "Zed");
    await t.as(u.ben, () => t.q("select public.claim_invites()"));
    await t.as(u.zed, () => t.q("select public.claim_invites()"));
    const draft = await t.as(u.anna, () =>
      t.one<{ id: string }>("insert into public.schedules (team_id) values ($1) returning id", [
        other,
      ]),
    );
    for (const who of [u.anna, u.ben]) {
      const id = await memberOf(other, who);
      await t.as(who, () =>
        t.q(
          "insert into public.reviews (schedule_id, member_id, decision) values ($1, $2, 'approve')",
          [draft.id, id],
        ),
      );
    }
    await t.as(u.zed, () => t.q("select public.leave_team($1)", [other]));
    expect(
      (
        await t.one<{ status: string }>("select status from public.schedules where id = $1", [
          draft.id,
        ])
      ).status,
    ).toBe("approved");
    const left = await t.as(u.anna, () =>
      t.one<{ details: { name: string } }>(
        "select details from public.activity where team_id = $1 and action = 'member.left'",
        [other],
      ),
    );
    expect(left.details.name).toBe("Zed");
    await expect(t.as(u.zed, () => t.q("select public.leave_team($1)", [other]))).rejects.toThrow(
      /not_a_member/,
    );
  });

  it("the last person out takes the team with them", async () => {
    const lonely = await createTeam(u.solo, "Party of One");
    await t.as(u.solo, () => t.q("select public.leave_team($1)", [lonely]));
    expect(await t.q("select id from public.teams where id = $1", [lonely])).toEqual([]);
  });

  it("delete_team needs the exact name; restore_team undoes it", async () => {
    await expect(
      t.as(u.ben, () => t.q("select public.delete_team($1, 'night owl')", [team])),
    ).rejects.toThrow(/name_mismatch/);
    await expect(
      t.as(u.zed, () => t.q("select public.delete_team($1, 'Night Owls')", [team])),
    ).rejects.toThrow(/not_a_member/);
    await t.as(u.ben, () => t.q("select public.delete_team($1, '  night owls ')", [team]));
    const gone = await t.as(u.anna, () =>
      t.one<{ deleted_at: string | null; deleted_by: string }>(
        "select deleted_at, deleted_by from public.teams where id = $1",
        [team],
      ),
    );
    expect(gone.deleted_at).not.toBeNull();
    expect(gone.deleted_by).toBe("Ben");
    // Clients can't touch the lifecycle columns directly.
    await expect(
      t.as(u.anna, () => t.q("update public.teams set deleted_at = null where id = $1", [team])),
    ).rejects.toThrow(/permission denied/);
    await t.as(u.anna, () => t.q("select public.restore_team($1)", [team]));
    const back = await t.one<{ deleted_at: string | null }>(
      "select deleted_at from public.teams where id = $1",
      [team],
    );
    expect(back.deleted_at).toBeNull();
    const actions = await t.as(u.anna, () =>
      t.q<{ action: string }>(
        "select action from public.activity where team_id = $1 and action in ('team.created', 'team.deleted', 'team.restored') order by id",
        [team],
      ),
    );
    expect(actions.map((a) => a.action)).toEqual(["team.created", "team.deleted", "team.restored"]);
  });

  it("restore_team refuses after 7 days", async () => {
    await t.as(u.anna, () => t.q("select public.delete_team($1, 'Night Owls')", [team]));
    await t.q("update public.teams set deleted_at = now() - interval '8 days' where id = $1", [
      team,
    ]);
    await expect(t.as(u.anna, () => t.q("select public.restore_team($1)", [team]))).rejects.toThrow(
      /too_late/,
    );
    await t.q("update public.teams set deleted_at = null where id = $1", [team]);
  });

  it("plan_next_year copies the team and invites everyone else", async () => {
    const history = { previous: { year: 2027, byEmail: { [u.ben.email]: { holidays: 3 } } } };
    const rows = await t.as(u.anna, () =>
      t.q<{
        new_team_id: string;
        old_member_id: string;
        new_member_id: string;
        email: string;
        token: string | null;
      }>("select * from public.plan_next_year($1, $2::jsonb)", [team, JSON.stringify(history)]),
    );
    expect(rows).toHaveLength(2);
    const next = rows[0]!.new_team_id;
    const mine = rows.find((r) => r.email === u.anna.email)!;
    const bens = rows.find((r) => r.email === u.ben.email)!;
    expect(mine.token).toBeNull();
    expect(bens.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const nextTeam = await t.as(u.anna, () =>
      t.one<{ year: number; previous_team_id: string; history: typeof history; status: string }>(
        "select year, previous_team_id, history, status from public.teams where id = $1",
        [next],
      ),
    );
    expect(nextTeam).toMatchObject({
      year: 2028,
      previous_team_id: team,
      history,
      status: "collecting",
    });
    await expect(
      t.as(u.anna, () => t.q("select * from public.plan_next_year($1)", [team])),
    ).rejects.toThrow(/already_planned/);

    // Years link both ways, for joined and invited people.
    const years = await t.as(u.ben, () =>
      t.q<{ year: number; joined: boolean }>("select year, joined from public.team_years($1)", [
        team,
      ]),
    );
    expect(years).toEqual([
      { year: 2027, joined: true },
      { year: 2028, joined: false },
    ]);
    expect(await t.as(u.zed, () => t.q("select * from public.team_years($1)", [team]))).toEqual([]);
  });

  it("plan_next_year needs an approved year", async () => {
    const fresh = await createTeam(u.ben, "Not Yet");
    await expect(
      t.as(u.ben, () => t.q("select * from public.plan_next_year($1)", [fresh])),
    ).rejects.toThrow(/not_approved/);
  });

  it("create_team allows 5 per person per day", async () => {
    for (let i = 0; i < 5; i++) await createTeam(u.spam, `Spam ${i}`);
    await expect(createTeam(u.spam, "Spam 6")).rejects.toThrow(/rate_limited/);
  });

  it("rate_take counts per bucket and key, server only", async () => {
    const key = `${t.tag}-ip-198.51.100.7`;
    const take = () =>
      t.as("service_role", () =>
        t.one<{ wait: number }>("select public.rate_take('test', $1, 2, 3600) as wait", [key]),
      );
    expect((await take()).wait).toBe(0);
    expect((await take()).wait).toBe(0);
    const third = (await take()).wait;
    expect(third).toBeGreaterThan(3500);
    expect(third).toBeLessThanOrEqual(3600);
    // Keys are hashed: no raw address in the table.
    const raw = await t.q("select 1 from public.rate_events where key_hash like '%198.51%'");
    expect(raw).toEqual([]);
    await expect(
      t.as(u.anna, () => t.q("select public.rate_take('test', 'x', 1, 60)")),
    ).rejects.toThrow(/permission denied/);
    await t.q("delete from public.rate_events where bucket = 'test'");
  });

  it.each(["rate_events", "reminders", "waitlist"])(
    "clients can't read or write %s",
    async (table) => {
      for (const actor of ["anon", u.anna] as const) {
        await expect(t.as(actor, () => t.q(`select * from public.${table}`))).rejects.toThrow(
          /permission denied/,
        );
      }
    },
  );

  it("health_ping is server only", async () => {
    expect(
      (await t.as("service_role", () => t.one<{ ok: number }>("select public.health_ping() as ok")))
        .ok,
    ).toBe(1);
    await expect(t.as("anon", () => t.q("select public.health_ping()"))).rejects.toThrow(
      /permission denied/,
    );
  });

  it("export_my_data returns only your own things", async () => {
    const annaId = await memberOf(team, u.anna);
    await t.as(u.anna, () =>
      t.q("update public.teams set status = 'collecting' where id = $1", [team]),
    );
    await t.as(u.anna, () =>
      t.q(
        "insert into public.availability (member_id, date, state) values ($1, '2027-05-01', 'PN')",
        [annaId],
      ),
    );
    const { data } = await t.as(u.anna, () =>
      t.one<{
        data: {
          teams: Array<{
            team: { name: string };
            you: { email: string };
            availability: unknown[];
            reviews: unknown[];
          }>;
        };
      }>("select public.export_my_data() as data"),
    );
    const night = data.teams.find(
      (x) => x.team.name === "Night Owls" && x.you.email === u.anna.email,
    )!;
    expect(night.availability).toEqual([{ date: "2027-05-01", state: "PN" }]);
    expect(night.reviews).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain(u.ben.email);
    await expect(t.as("anon", () => t.q("select public.export_my_data()"))).rejects.toThrow(
      /permission denied|not_signed_in/,
    );
  });

  it("delete_my_account_data leaves every team and keeps reviews anonymised", async () => {
    const benId = await memberOf(team, u.ben);
    const alone = await createTeam(u.ben, "Ben Alone");
    const n = await t.as(u.ben, () =>
      t.one<{ n: number }>("select public.delete_my_account_data() as n"),
    );
    expect(n.n).toBeGreaterThanOrEqual(3);
    expect(await t.q("select 1 from public.members where email = $1", [u.ben.email])).toEqual([]);
    expect(await t.q("select 1 from public.teams where id = $1", [alone])).toEqual([]);
    const team1 = await t.q<{ member_id: string | null }>(
      "select r.member_id from public.reviews r join public.schedules s on s.id = r.schedule_id where s.team_id = $1",
      [team],
    );
    expect(team1.some((r) => r.member_id === null)).toBe(true);
    // Nothing in the team's activity names Ben any more, by id or by name.
    const activity = await t.q<{ details: Record<string, unknown> }>(
      "select details from public.activity where team_id = $1",
      [team],
    );
    expect(JSON.stringify(activity)).not.toContain(benId);
    expect(activity.some((a) => a.details.name === "Ben")).toBe(false);
  });
});
