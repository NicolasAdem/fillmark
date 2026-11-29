/** The landing-page waitlist is server-only: clients get nothing, the service role can insert. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS = join(__dirname, "..", "migrations");

const SHIM = `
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
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

let db: PGlite;

async function as<T>(role: "anon" | "authenticated" | "service_role", fn: () => Promise<T>) {
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(SHIM);
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  await db.exec("grant all on all tables in schema public to service_role;");
}, 60_000);

describe("waitlist", () => {
  it("lets the server (service role) add an email", async () => {
    await as("service_role", () =>
      db.query("insert into public.waitlist (email) values ('Anna@Example.com')"),
    );
    const rows = await as("service_role", () => db.query("select email from public.waitlist"));
    expect(rows.rows).toEqual([{ email: "Anna@Example.com" }]);
  });

  it("keeps one row per address, ignoring capitalisation", async () => {
    await expect(
      as("service_role", () =>
        db.query("insert into public.waitlist (email) values ('anna@example.com')"),
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it("rejects things that are not email addresses", async () => {
    await expect(
      as("service_role", () => db.query("insert into public.waitlist (email) values ('nope')")),
    ).rejects.toThrow(/waitlist_email_format/);
  });

  it.each(["anon", "authenticated"] as const)("gives %s no access at all", async (role) => {
    await expect(as(role, () => db.query("select * from public.waitlist"))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      as(role, () => db.query("insert into public.waitlist (email) values ('x@y.zz')")),
    ).rejects.toThrow(/permission denied/);
  });
});
