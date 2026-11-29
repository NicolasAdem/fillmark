/**
 * Runs the real migration in PGlite (Postgres compiled to WASM) with a minimal stand-in for
 * Supabase's auth schema and roles, then checks the access model end to end.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "@/lib/tokens";

const MIGRATIONS = join(__dirname, "..", "migrations");

const SUPABASE_SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  create schema if not exists extensions;
  grant usage on schema extensions to anon, authenticated, service_role;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  -- Supabase grants table privileges to these roles by default; the migration narrows them.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

const users = {
  anna: { id: "00000000-0000-4000-8000-00000000000a", email: "anna@example.com" },
  ben: { id: "00000000-0000-4000-8000-00000000000b", email: "ben@example.com" },
  zed: { id: "00000000-0000-4000-8000-00000000000f", email: "zed@example.com" },
};
type User = (typeof users)[keyof typeof users];

let db: PGlite;

async function as<T>(user: User | "anon", fn: () => Promise<T>): Promise<T> {
  if (user === "anon") {
    await db.exec(`set role anon; set request.jwt.claim.sub = ''; set request.jwt.claims = '{}';`);
  } else {
    const claims = JSON.stringify({ sub: user.id, email: user.email, role: "authenticated" });
    await db.exec(
      `set role authenticated; set request.jwt.claim.sub = '${user.id}'; set request.jwt.claims = '${claims}';`,
    );
  }
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; set request.jwt.claim.sub = ''; set request.jwt.claims = '{}';`);
  }
}

const q = async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<R>(sql, params)).rows;
const one = async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await q<R>(sql, params))[0]!;

let teamId: string;
let annaMember: string;
let benMember: string;
let benToken: string;

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_SHIM);
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  await db.exec(`grant all on all tables in schema public to service_role;`);
  for (const u of Object.values(users)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [u.id, u.email]);
  }
}, 60_000);

describe("migration + RLS", () => {
  it("creates a team with its first member via create_team()", async () => {
    teamId = await as(
      users.anna,
      async () =>
        (
          await one<{ id: string }>(
            "select public.create_team('Dream Team', 2027, 'us', 'Anna', null, 7) as id",
          )
        ).id,
    );
    expect(teamId).toMatch(/[0-9a-f-]{36}/);
    const team = await as(users.anna, () =>
      one("select * from public.teams where id = $1", [teamId]),
    );
    expect(team).toMatchObject({
      name: "Dream Team",
      country: "US",
      week_start: 7,
      created_by: users.anna.id,
    });
    const me = await as(users.anna, () =>
      one<{ id: string; email: string }>("select * from public.members where team_id = $1", [
        teamId,
      ]),
    );
    annaMember = me.id;
    expect(me.email).toBe("anna@example.com");
  });

  it("cannot insert teams or members directly", async () => {
    await expect(
      as(users.anna, () =>
        q("insert into public.teams (name, year, country) values ('X', 2027, 'US')"),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(users.anna, () =>
        q("insert into public.members (team_id, name, email) values ($1, 'Eve', 'eve@x.com')", [
          teamId,
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("invites with a hashed token and previews it signed-out", async () => {
    const row = await as(users.anna, () =>
      one<{ member_id: string; token: string }>(
        "select * from public.invite_member($1, 'Ben', 'Ben@Example.com', 'teal')",
        [teamId],
      ),
    );
    benMember = row.member_id;
    benToken = row.token;
    expect(benToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = await one<{ invite_token_hash: string; email: string }>(
      "select invite_token_hash, email from public.members where id = $1",
      [benMember],
    );
    expect(stored.email).toBe("ben@example.com");
    expect(stored.invite_token_hash).toBe(hashToken(benToken));
    expect(stored.invite_token_hash).not.toContain(benToken);

    const preview = await as("anon", () =>
      one("select * from public.invite_preview($1)", [benToken]),
    );
    expect(preview).toMatchObject({
      team_name: "Dream Team",
      member_name: "Ben",
      already_joined: false,
    });
  });

  it("outsiders can't invite, read or edit", async () => {
    await expect(
      as(users.zed, () =>
        q("select * from public.invite_member($1, 'Zed', 'zed@example.com')", [teamId]),
      ),
    ).rejects.toThrow(/not_a_member/);
    expect(await as(users.zed, () => q("select * from public.teams"))).toHaveLength(0);
    expect(await as(users.zed, () => q("select * from public.members"))).toHaveLength(0);
    await as(users.zed, () => q("update public.teams set name = 'Hacked' where id = $1", [teamId]));
    expect(
      (await one<{ name: string }>("select name from public.teams where id = $1", [teamId])).name,
    ).toBe("Dream Team");
  });

  it("accept_invite checks the email, then joins idempotently", async () => {
    await expect(
      as(users.zed, () => q("select public.accept_invite($1)", [benToken])),
    ).rejects.toThrow(/email_mismatch/);
    const joined = await as(users.ben, () =>
      one<{ team: string }>("select public.accept_invite($1) as team", [benToken]),
    );
    expect(joined.team).toBe(teamId);
    const again = await as(users.ben, () =>
      one<{ team: string }>("select public.accept_invite($1) as team", [benToken]),
    );
    expect(again.team).toBe(teamId);
    await expect(
      as(users.zed, () => q("select public.accept_invite($1)", [benToken])),
    ).rejects.toThrow(/invite_claimed/);
  });

  it("availability: read the team's, write only your own", async () => {
    await as(users.ben, () =>
      q("insert into public.availability (member_id, date, state) values ($1, '2027-03-01', 'U')", [
        benMember,
      ]),
    );
    await expect(
      as(users.ben, () =>
        q(
          "insert into public.availability (member_id, date, state) values ($1, '2027-03-01', 'U')",
          [annaMember],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    const seen = await as(users.anna, () => q("select * from public.availability"));
    expect(seen).toHaveLength(1);
    expect(await as(users.zed, () => q("select * from public.availability"))).toHaveLength(0);
  });

  it("homework: only you can tick your own", async () => {
    await expect(
      as(users.ben, () =>
        q("update public.members set submitted_at = now() where id = $1", [annaMember]),
      ),
    ).rejects.toThrow(/not_your_homework/);
    await as(users.ben, () =>
      q("update public.members set submitted_at = now() where id = $1", [benMember]),
    );
    await expect(
      as(users.ben, () =>
        q("update public.members set user_id = null where id = $1", [annaMember]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("any member edits settings and rules, and every change is logged", async () => {
    await as(users.ben, async () => {
      await q("update public.teams set coverage_weekend = 2 where id = $1", [teamId]);
      await q(
        `insert into public.rule_instances (team_id, template_id, params, enabled, hard)
         values ($1, 'S1', '{"maxInARow": 1}', true, true)`,
        [teamId],
      );
      await q("update public.rule_instances set params = '{\"maxInARow\": 2}' where team_id = $1", [
        teamId,
      ]);
      await q(
        "insert into public.holidays (team_id, date, name) values ($1, '2027-12-25', 'Christmas Day')",
        [teamId],
      );
      await q("update public.teams set created_by = $2 where id = $1", [
        teamId,
        users.ben.id,
      ]).catch(() => null);
    });
    const team = await one<{ created_by: string; coverage_weekend: number }>(
      "select created_by, coverage_weekend from public.teams where id = $1",
      [teamId],
    );
    expect(team).toMatchObject({ created_by: users.anna.id, coverage_weekend: 2 });

    const log = await as(users.anna, () =>
      q<{ action: string; member_id: string; details: Record<string, unknown> }>(
        "select action, member_id, details from public.activity where team_id = $1 order by id",
        [teamId],
      ),
    );
    const actions = log.map((r) => r.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "member.joined",
        "team.created",
        "member.invited",
        "member.submitted",
        "team.updated",
        "rule.added",
        "rule.updated",
        "holiday.added",
      ]),
    );
    const update = log.find((r) => r.action === "team.updated")!;
    expect(update.member_id).toBe(benMember);
    expect(update.details).toEqual({ changed: { coverage_weekend: { from: 1, to: 2 } } });
    expect(JSON.stringify(log)).not.toContain(hashToken(benToken));
  });

  it("coverage overrides: any member edits them, outsiders can't, changes are logged", async () => {
    await as(users.ben, async () => {
      await q(
        "insert into public.coverage_overrides (team_id, date, required) values ($1, '2027-12-31', 0)",
        [teamId],
      );
      await q(
        "update public.coverage_overrides set required = 2 where team_id = $1 and date = '2027-12-31'",
        [teamId],
      );
    });
    await expect(
      as(users.ben, () =>
        q(
          "insert into public.coverage_overrides (team_id, date, required) values ($1, '2027-01-01', 99)",
          [teamId],
        ),
      ),
    ).rejects.toThrow(/check constraint/);
    expect(
      await as(users.zed, () =>
        q("select * from public.coverage_overrides where team_id = $1", [teamId]),
      ),
    ).toEqual([]);
    await expect(
      as(users.zed, () =>
        q(
          "insert into public.coverage_overrides (team_id, date, required) values ($1, '2027-01-02', 1)",
          [teamId],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await as(users.anna, () =>
      q("delete from public.coverage_overrides where team_id = $1", [teamId]),
    );
    const log = await as(users.anna, () =>
      q<{ action: string; member_id: string; details: Record<string, unknown> }>(
        "select action, member_id, details from public.activity where team_id = $1 and action like 'coverage.%' order by id",
        [teamId],
      ),
    );
    expect(log.map((r) => r.action)).toEqual([
      "coverage.added",
      "coverage.updated",
      "coverage.removed",
    ]);
    expect(log[0]!.member_id).toBe(benMember);
    expect(log[1]!.details).toEqual({
      key: "2027-12-31",
      changed: { required: { from: 0, to: 2 } },
    });
    expect(log[2]!.member_id).toBe(annaMember);
  });

  it("schedules get versions; reviews need comments; all approvals finalise", async () => {
    const v1 = await as(users.anna, () =>
      one<{ id: string; version: number }>(
        "insert into public.schedules (team_id, version) values ($1, 99) returning id, version",
        [teamId],
      ),
    );
    expect(v1.version).toBe(1);

    await expect(
      as(users.ben, () =>
        q(
          "insert into public.reviews (schedule_id, member_id, decision) values ($1, $2, 'changes')",
          [v1.id, benMember],
        ),
      ),
    ).rejects.toThrow(/changes_need_a_comment/);
    await as(users.ben, () =>
      q(
        "insert into public.reviews (schedule_id, member_id, decision, reason_category, comment) values ($1, $2, 'changes', 'fairness', 'Too many Fridays')",
        [v1.id, benMember],
      ),
    );
    expect(
      (await one<{ status: string }>("select status from public.schedules where id = $1", [v1.id]))
        .status,
    ).toBe("rejected");
    // A change request reopens painting (v1.2): the team is collecting again.
    expect(
      (await one<{ status: string }>("select status from public.teams where id = $1", [teamId]))
        .status,
    ).toBe("collecting");

    const v2 = await as(users.anna, () =>
      one<{ id: string; version: number }>(
        "insert into public.schedules (team_id) values ($1) returning id, version",
        [teamId],
      ),
    );
    expect(v2.version).toBe(2);
    await expect(
      as(users.ben, () =>
        q(
          "insert into public.reviews (schedule_id, member_id, decision) values ($1, $2, 'approve')",
          [v2.id, annaMember],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await as(users.ben, () =>
      q(
        "insert into public.reviews (schedule_id, member_id, decision) values ($1, $2, 'approve')",
        [v2.id, benMember],
      ),
    );
    await as(users.anna, () =>
      q(
        "insert into public.reviews (schedule_id, member_id, decision) values ($1, $2, 'approve')",
        [v2.id, annaMember],
      ),
    );
    expect(
      (await one<{ status: string }>("select status from public.schedules where id = $1", [v2.id]))
        .status,
    ).toBe("approved");
    expect(
      (await one<{ status: string }>("select status from public.teams where id = $1", [teamId]))
        .status,
    ).toBe("approved");
    await expect(
      as(users.ben, () =>
        q(
          "update public.reviews set decision = 'changes', comment = 'wait' where schedule_id = $1 and member_id = $2",
          [v2.id, benMember],
        ),
      ),
    ).rejects.toThrow(/schedule_closed/);
  });

  it("calendar feed tokens are private and stored hashed", async () => {
    const { token } = await as(users.ben, () =>
      one<{ token: string }>("select public.rotate_feed_token($1) as token", [benMember]),
    );
    const stored = await q<{ token_hash: string }>(
      "select token_hash from public.calendar_feeds where member_id = $1",
      [benMember],
    );
    expect(stored).toEqual([{ token_hash: hashToken(token) }]);
    await expect(
      as(users.ben, () => q("select public.rotate_feed_token($1)", [annaMember])),
    ).rejects.toThrow(/not_your_feed/);
    expect(await as(users.anna, () => q("select * from public.calendar_feeds"))).toHaveLength(0);

    await as(users.ben, () => q("select public.rotate_feed_token($1)", [benMember]));
    const live = await q(
      "select 1 from public.calendar_feeds where member_id = $1 and revoked_at is null",
      [benMember],
    );
    expect(live).toHaveLength(1);
  });

  it("painting and homework lock once the team leaves collecting, and reopen after", async () => {
    // The approval above left the team approved.
    const paint = (state: string) =>
      as(users.ben, () =>
        q(
          `insert into public.availability (member_id, date, state) values ($1, '2027-04-01', $2)
           on conflict (member_id, date) do update set state = excluded.state`,
          [benMember, state],
        ),
      );
    const homework = (at: string | null) =>
      as(users.ben, () =>
        q("update public.members set submitted_at = $2 where id = $1", [benMember, at]),
      );
    await expect(paint("PN")).rejects.toThrow(/team_locked/);
    await expect(
      as(users.ben, () => q("delete from public.availability where member_id = $1", [benMember])),
    ).rejects.toThrow(/team_locked/);
    await expect(homework(new Date().toISOString())).rejects.toThrow(/team_locked/);
    // Renaming still works: only the homework tick is locked on members.
    await as(users.anna, () =>
      q("update public.members set name = 'Benjamin' where id = $1", [benMember]),
    );

    // A change request sends the team back to collecting: both reopen.
    await as(users.anna, () =>
      q("update public.teams set status = 'collecting' where id = $1", [teamId]),
    );
    await paint("PN");
    await homework(new Date().toISOString());
    expect(
      (
        await one<{ submitted_at: string | null }>(
          "select submitted_at from public.members where id = $1",
          [benMember],
        )
      ).submitted_at,
    ).not.toBeNull();

    // The service role (seed script) is never locked.
    await db.exec(`update public.teams set status = 'review' where id = '${teamId}'`);
    await q(
      "insert into public.availability (member_id, date, state) values ($1, '2027-04-02', 'U')",
      [benMember],
    );
  });
});
