/**
 * The whole product against REAL services: Supabase (database, auth, RLS, RPCs) and Resend
 * (every email really sent, to delivered+…@resend.dev test inboxes). Run with
 * `pnpm e2e:real` after a build made with the Supabase env vars. Cleans up after itself.
 */
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { MAIL_LOG } from "../../playwright.real.config";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
test.skip(!url || !secret || !process.env.RESEND_API_KEY, "needs real Supabase + Resend env");

const admin = () =>
  createClient(url!, secret!, { auth: { persistSession: false, autoRefreshToken: false } });

interface Sent {
  to: string;
  kind: string;
  subject: string;
  url: string;
  text: string;
  resendId: string | null;
}

function mails(): Sent[] {
  if (!existsSync(MAIL_LOG)) return [];
  return readFileSync(MAIL_LOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Sent);
}

/** Wait for the newest email of a kind to an address; it must have a Resend message id. */
async function mailTo(to: string, kind: string, after = 0): Promise<Sent> {
  let found: Sent | undefined;
  await expect
    .poll(
      () => {
        found = mails()
          .slice(after)
          .filter((m) => m.to === to && m.kind === kind)
          .pop();
        return !!found;
      },
      { timeout: 30_000, message: `a ${kind} email to ${to}` },
    )
    .toBe(true);
  expect(found!.resendId, "Resend accepted it").toMatch(/^[0-9a-f-]{20,}$/);
  return found!;
}

const codeIn = (m: Sent) => /\b(\d{6})\b/.exec(m.text)?.[1] ?? "";

async function typeCode(page: Page, code: string) {
  await page.getByRole("textbox", { name: "Digit 1" }).click();
  await page.keyboard.type(code);
}

/** Sign in on /auth/login with the real code from the real email. */
async function signIn(browser: Browser, email: string, next: string) {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  await context.addInitScript(() => localStorage.setItem("fillmark.painter.coach.v1", "done"));
  const page = await context.newPage();
  await page.goto(`/auth/login?next=${encodeURIComponent(next)}`);
  const before = mails().length;
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await typeCode(page, codeIn(await mailTo(email, "login", before)));
  return page;
}

async function approve(page: Page) {
  const done = page
    .getByRole("button", { name: "Approved" })
    .or(page.getByTestId("celebration"))
    .first();
  await expect(async () => {
    if (!(await done.isVisible())) {
      await page.getByRole("button", { name: "Approve", exact: true }).click({ timeout: 5_000 });
    }
    await expect(done).toBeVisible({ timeout: 20_000 });
  }).toPass({ timeout: 90_000 });
}

async function openDialog(page: Page, button: ReturnType<Page["getByRole"]>) {
  await expect(async () => {
    await button.click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}

const run = `fm${Date.now().toString(36)}`;
const email = (who: string) => `delivered+${run}-${who}@resend.dev`;

test.afterAll(async () => {
  const db = admin();
  const { data: members } = await db
    .from("members")
    .select("team_id")
    .like("email", `delivered+${run}-%`);
  const teamIds = [...new Set((members ?? []).map((m) => m.team_id))];
  if (teamIds.length) await db.from("teams").delete().in("id", teamIds);
  const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const u of users?.users ?? []) {
    if (u.email?.startsWith(`delivered+${run}-`)) await db.auth.admin.deleteUser(u.id);
  }
});

test("real Supabase + Resend: the whole journey", async ({ browser, page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one real run is enough (emails cost)");
  if (existsSync(MAIL_LOG)) rmSync(MAIL_LOG);
  await page
    .context()
    .addInitScript(() => localStorage.setItem("fillmark.painter.coach.v1", "done"));
  const teamName = `Real ${run}`;

  /* 1. Anna creates the team; the code comes from a real email. ---------------------- */
  await page.goto("/new");
  await page.getByLabel("Team name").fill(teamName);
  await page.getByLabel("Your name").fill("Anna");
  await page.getByLabel("Your email").fill(email("anna"));
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: /^Next/ }).click();
  await page
    .getByLabel("Teammates", { exact: true })
    .fill(`Ben <${email("ben")}>; Chloe <${email("chloe")}>`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Create team & send invites" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await typeCode(page, codeIn(await mailTo(email("anna"), "login")));
  await expect(page).toHaveURL(/\/t\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const teamUrl = new URL(page.url()).pathname;
  const teamId = teamUrl.split("/").pop()!;
  const benInvite = await mailTo(email("ben"), "invite");
  await mailTo(email("chloe"), "invite");

  // The real database has the team, three people, rules, holidays, RLS-protected.
  const db = admin();
  const { data: team } = await db.from("teams").select("*").eq("id", teamId).single();
  expect(team).toMatchObject({ name: teamName, status: "collecting", deleted_at: null });
  const { count: holidays } = await db
    .from("holidays")
    .select("*", { count: "exact", head: true })
    .eq("team_id", teamId);
  expect(holidays).toBeGreaterThan(5);
  const anon = await request.get(`${url}/rest/v1/teams?id=eq.${teamId}&select=id`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
  });
  // Strangers with the public key get nothing: no privilege at all on teams.
  expect(JSON.stringify(await anon.json())).not.toContain(teamId);

  /* 2. The daily cron: Ben was invited "4 days ago" -> one reminder, exactly once. ------ */
  await db
    .from("members")
    .update({ invited_at: new Date(Date.now() - 4 * 86_400_000).toISOString() })
    .eq("team_id", teamId)
    .eq("email", email("ben"));
  const cron = () =>
    request.post("/api/cron/reminders", {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
  expect((await request.post("/api/cron/reminders")).status()).toBe(401);
  const first = await (await cron()).json();
  expect(first).toMatchObject({ ok: true, sent: { homework: 1 } });
  await mailTo(email("ben"), "nudge");
  const again = await (await cron()).json();
  expect(again).toMatchObject({ ok: true, sent: { homework: 0, review: 0 } });
  const { data: reminders } = await db.from("reminders").select("kind, n").eq("team_id", teamId);
  expect(reminders).toEqual([{ kind: "homework", n: 1 }]);

  /* 3. Ben joins from his real invite link; Chloe just signs in (claim_invites). -------- */
  const benContext = await browser.newContext({ reducedMotion: "reduce" });
  await benContext.addInitScript(() => localStorage.setItem("fillmark.painter.coach.v1", "done"));
  const ben = await benContext.newPage();
  await ben.goto(new URL(benInvite.url).pathname);
  const beforeBen = mails().length;
  await ben.getByRole("button", { name: /Continue as Ben/ }).click();
  await typeCode(ben, codeIn(await mailTo(email("ben"), "login", beforeBen)));
  await expect(ben).toHaveURL(new RegExp(`${teamUrl}/availability$`), { timeout: 60_000 });
  const chloe = await signIn(browser, email("chloe"), teamUrl);
  await expect(chloe).toHaveURL(new RegExp(`${teamUrl}$`), { timeout: 60_000 });
  await expect(chloe.getByTestId("status-Chloe")).toBeVisible();

  /* 4. Homework, generate, everyone approves. --------------------------------------- */
  for (const p of [page, ben, chloe]) {
    await p.goto(`${teamUrl}/availability`);
    await expect(async () => {
      await p.getByTestId("homework-done").click({ timeout: 5_000 });
      await expect(p.getByTestId("homework-line")).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  }
  await page.goto(teamUrl);
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await expect(page).toHaveURL(new RegExp(`${teamUrl}/schedule$`), { timeout: 90_000 });
  await mailTo(email("chloe"), "draft-ready");
  for (const p of [page, ben, chloe]) {
    await p.goto(`${teamUrl}/review`);
    await approve(p);
  }
  await mailTo(email("anna"), "approved");
  await expect
    .poll(
      async () => (await db.from("teams").select("status").eq("id", teamId).single()).data?.status,
    )
    .toBe("approved");

  /* 5. Plan next year: real invites, real history. ------------------------------------ */
  await page.goto(teamUrl);
  await openDialog(page, page.getByTestId("plan-next-year"));
  const beforePlan = mails().length;
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Plan \d{4}$/ })
    .click();
  await expect(page).not.toHaveURL(new RegExp(`${teamUrl}$`), { timeout: 60_000 });
  const nextId = new URL(page.url()).pathname.split("/").pop()!;
  await mailTo(email("ben"), "invite", beforePlan);
  const { data: next } = await db.from("teams").select("*").eq("id", nextId).single();
  expect(next).toMatchObject({ year: team!.year + 1, previous_team_id: teamId });
  expect(Object.keys(next!.history.previous.byEmail).sort()).toEqual(
    [email("anna"), email("ben"), email("chloe")].sort(),
  );

  /* 6. Delete next year (type the name), everyone is emailed, undo. ------------------- */
  await page.goto(`/t/${nextId}/settings`);
  await openDialog(page, page.getByRole("button", { name: "Delete team" }));
  const beforeDelete = mails().length;
  await page.getByTestId("delete-confirm-name").fill(teamName);
  await page.getByRole("dialog").getByRole("button", { name: "Delete for everyone" }).click();
  await expect(page.getByTestId("team-deleted")).toBeVisible({ timeout: 30_000 });
  await mailTo(email("ben"), "team-deleted", beforeDelete);
  await page.getByRole("button", { name: "Undo, bring it back" }).click();
  await expect(page.getByTestId("team-deleted")).toHaveCount(0, { timeout: 30_000 });

  /* 7. Ben downloads his data; Chloe deletes her account. ----------------------------- */
  const data = await ben.request.get("/api/me/export");
  expect(data.status()).toBe(200);
  const json = (await data.json()) as { account: { email: string }; teams: unknown[] };
  expect(json.account.email).toBe(email("ben"));
  expect(json.teams.length).toBeGreaterThanOrEqual(1);

  await chloe.goto("/me");
  await openDialog(chloe, chloe.getByRole("button", { name: "Delete my account" }));
  await chloe.getByTestId("delete-account-email").fill(email("chloe"));
  await chloe.getByRole("dialog").getByRole("button", { name: "Delete my account" }).click();
  await expect(chloe).toHaveURL(/\/$/, { timeout: 30_000 });
  const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
  expect(users.users.some((u) => u.email === email("chloe"))).toBe(false);
  const { data: reviews } = await db
    .from("reviews")
    .select("member_id")
    .in(
      "schedule_id",
      (await db.from("schedules").select("id").eq("team_id", teamId)).data!.map((s) => s.id),
    );
  expect(reviews!.filter((r) => r.member_id === null)).toHaveLength(1); // anonymised, kept

  /* 8. Health sees the real database. ------------------------------------------------- */
  expect(await (await request.get("/api/health")).json()).toMatchObject({
    ok: true,
    mode: "supabase",
    db: "ok",
  });
});
