/**
 * One database for the access tests, two targets:
 *
 *   default            PGlite (Postgres in WASM) with a stand-in for Supabase's auth schema
 *                      and roles, every migration applied. Runs on every `pnpm test`.
 *   RLS_TARGET=remote  the real Supabase project, over the Management API
 *                      (scripts/lib/management.ts). Migrations must already be applied
 *                      (`pnpm db:migrate`). Each run uses fresh users and removes what it made.
 *
 * `as(actor, fn)` runs queries as a signed-in person (role authenticated + JWT claims), as
 * anon, or as the service role. Remote queries carry that context with `set local`, so every
 * call is its own transaction, exactly like PostgREST.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { inlineParams, managementSql, sqlLiteral } from "@/scripts/lib/management";

const MIGRATIONS = join(__dirname, "..", "migrations");

export const SUPABASE_SHIM = `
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

export interface TestUser {
  id: string;
  email: string;
}
export type Actor = TestUser | "anon" | "service_role" | "owner";

export interface TestDb {
  remote: boolean;
  /** Unique per run (remote) so names and emails never collide with real data. */
  tag: string;
  user(name: string): TestUser;
  as<T>(actor: Actor, fn: () => Promise<T>): Promise<T>;
  q<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<R[]>;
  one<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<R>;
  /** Register the auth users (call once, after `user()` calls). */
  addUsers(users: TestUser[]): Promise<void>;
  /** Remote: delete every team and user this run made. */
  cleanup(): Promise<void>;
}

export const isRemote = () => process.env.RLS_TARGET === "remote";

function claimsFor(actor: Actor): { role: string; sub: string; claims: string } {
  if (actor === "anon") return { role: "anon", sub: "", claims: "{}" };
  if (actor === "service_role") return { role: "service_role", sub: "", claims: "{}" };
  if (actor === "owner") return { role: "", sub: "", claims: "{}" };
  return {
    role: "authenticated",
    sub: actor.id,
    claims: JSON.stringify({ sub: actor.id, email: actor.email, role: "authenticated" }),
  };
}

export async function openTestDb(): Promise<TestDb> {
  const remote = isRemote();
  const tag = remote ? `rls${Date.now().toString(36)}` : "";
  const made: TestUser[] = [];
  let actor: Actor = "owner";

  const user = (name: string): TestUser => ({
    id: randomUUID(),
    email: remote ? `${tag}-${name}@example.com` : `${name}@example.com`,
  });

  if (!remote) {
    const db = await PGlite.create({ extensions: { pgcrypto } });
    await db.exec(SUPABASE_SHIM);
    for (const file of readdirSync(MIGRATIONS)
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
    }
    await db.exec(`grant all on all tables in schema public to service_role;`);

    const setActor = async (a: Actor) => {
      const c = claimsFor(a);
      await db.exec(
        `${c.role ? `set role ${c.role}` : "reset role"}; set request.jwt.claim.sub = '${c.sub}'; set request.jwt.claims = '${c.claims}';`,
      );
    };
    const q = async <R>(sql: string, params: unknown[] = []) =>
      (await db.query<R>(sql, params)).rows;
    const api: TestDb = {
      remote,
      tag,
      user,
      async as(a, fn) {
        await setActor(a);
        try {
          return await fn();
        } finally {
          await setActor("owner");
        }
      },
      q,
      async one<R>(sql: string, params?: unknown[]) {
        return (await q<R>(sql, params))[0]!;
      },
      async addUsers(users) {
        for (const u of users) {
          await db.query("insert into auth.users (id, email) values ($1, $2)", [u.id, u.email]);
        }
      },
      async cleanup() {
        await db.close();
      },
    };
    return api;
  }

  const q = async <R>(sql: string, params: unknown[] = []): Promise<R[]> => {
    const c = claimsFor(actor);
    const prefix = c.role
      ? // SET returns no rows, so the API answers with the last statement's rows.
        `set local role ${c.role}; set local request.jwt.claim.sub = ${sqlLiteral(c.sub)}; set local request.jwt.claims = ${sqlLiteral(c.claims)}; `
      : "";
    return managementSql<R>(`${prefix}${inlineParams(sql, params)}`);
  };
  const api: TestDb = {
    remote,
    tag,
    user,
    async as(a, fn) {
      const before = actor;
      actor = a;
      try {
        return await fn();
      } finally {
        actor = before;
      }
    },
    q,
    async one<R>(sql: string, params?: unknown[]) {
      return (await q<R>(sql, params))[0]!;
    },
    async addUsers(users) {
      made.push(...users);
      const values = users.map((u) => `(${sqlLiteral(u.id)}, ${sqlLiteral(u.email)})`).join(", ");
      await managementSql(`insert into auth.users (id, email) values ${values}`);
    },
    async cleanup() {
      if (!made.length) return;
      const ids = made.map((u) => sqlLiteral(u.id)).join(", ");
      const emails = made.map((u) => sqlLiteral(u.email)).join(", ");
      await managementSql(
        `delete from public.teams where created_by in (${ids})
            or id in (select team_id from public.members where email in (${emails}));
         delete from public.waitlist where email like ${sqlLiteral(`${tag}-%`)};
         delete from auth.users where id in (${ids});`,
      );
    },
  };
  return api;
}
