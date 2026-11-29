/** The landing-page waitlist is server-only: clients get nothing, the service role can insert. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openTestDb, type TestDb, type TestUser } from "./harness";

let t: TestDb;
let someone: TestUser;
let address: string;

beforeAll(async () => {
  t = await openTestDb();
  someone = t.user("waitlister");
  await t.addUsers([someone]);
  address = t.remote ? `${t.tag}-Anna@Example.com` : "Anna@Example.com";
}, 120_000);

afterAll(async () => {
  await t?.cleanup();
}, 60_000);

describe("waitlist", () => {
  it("lets the server (service role) add an email", async () => {
    await t.as("service_role", () =>
      t.q("insert into public.waitlist (email) values ($1)", [address]),
    );
    const rows = await t.as("service_role", () =>
      t.q("select email from public.waitlist where email = $1", [address]),
    );
    expect(rows).toEqual([{ email: address }]);
  });

  it("keeps one row per address, ignoring capitalisation", async () => {
    await expect(
      t.as("service_role", () =>
        t.q("insert into public.waitlist (email) values ($1)", [address.toLowerCase()]),
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it("rejects things that are not email addresses", async () => {
    await expect(
      t.as("service_role", () => t.q("insert into public.waitlist (email) values ('nope')")),
    ).rejects.toThrow(/waitlist_email_format/);
  });

  it.each(["anon", "authenticated"] as const)("gives %s no access at all", async (role) => {
    const actor = role === "anon" ? "anon" : someone;
    await expect(t.as(actor, () => t.q("select * from public.waitlist"))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      t.as(actor, () => t.q("insert into public.waitlist (email) values ('x@y.zz')")),
    ).rejects.toThrow(/permission denied/);
  });
});
