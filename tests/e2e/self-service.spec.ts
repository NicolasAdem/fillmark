import { expect, test, type Page } from "@playwright/test";
import { createTeam, joinFromInvite, outbox, skipTour } from "./helpers";

// Local mode (no Supabase). Contract 1.3: everything people can do without the founder.

async function approve(page: Page) {
  const done = page
    .getByRole("button", { name: "Approved" })
    .or(page.getByTestId("celebration"))
    .first();
  await expect(async () => {
    if (!(await done.isVisible())) {
      await page.getByRole("button", { name: "Approve", exact: true }).click({ timeout: 5_000 });
    }
    await expect(done).toBeVisible({ timeout: 15_000 });
  }).toPass({ timeout: 60_000 });
}

/** Click until the dialog opens (the first click can land before hydration). */
async function openDialog(page: Page, button: ReturnType<Page["getByRole"]>) {
  await expect(async () => {
    await button.click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

test("next year, remove, leave, delete with undo, my data, delete my account", async ({
  browser,
  page,
  request,
}, testInfo) => {
  test.setTimeout(240_000);
  const run = `${testInfo.project.name}-${Date.now().toString(36)}-self`;
  const email = (who: string) => `${who}-${run}@example.com`;
  const teamName = `Self Service ${run}`;
  await skipTour(page.context());

  /* 1. A team of three gets to an approved 2027. ---------------------------------------- */
  const teamUrl = await createTeam(page, {
    team: teamName,
    owner: "Nora",
    ownerEmail: email("nora"),
    invitees: `Ben <${email("ben")}>; Chloe <${email("chloe")}>`,
  });
  const ben = await joinFromInvite(browser, request, { name: "Ben", email: email("ben"), teamUrl });
  const chloe = await joinFromInvite(browser, request, {
    name: "Chloe",
    email: email("chloe"),
    teamUrl,
    reducedMotion: true,
  });
  await page.goto(teamUrl);
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await page.getByRole("button", { name: "Generate anyway" }).click();
  await expect(page).toHaveURL(new RegExp(`${teamUrl}/schedule$`), { timeout: 60_000 });
  for (const p of [page, ben, chloe]) {
    await p.goto(`${teamUrl}/review`);
    await approve(p);
  }

  /* 2. Plan 2028: same people, invites out, years linked both ways. --------------------- */
  await page.goto(teamUrl);
  await openDialog(page, page.getByTestId("plan-next-year"));
  await expect(page.getByRole("dialog")).toContainText("Ready for 2028?");
  await page.getByRole("dialog").getByRole("button", { name: "Plan 2028" }).click();
  await expect(page).not.toHaveURL(new RegExp(`${teamUrl}$`), { timeout: 30_000 });
  await expect(page).toHaveURL(/\/t\/[0-9a-f-]{36}$/);
  const nextUrl = new URL(page.url()).pathname;
  await expect(page.locator("header").first()).toContainText("2028");
  const years = page.getByTestId("year-switcher");
  await expect(years.getByRole("link", { name: "2027" })).toHaveAttribute("href", teamUrl);
  await expect(years.getByRole("link", { name: "2028" })).toHaveAttribute("aria-current", "page");
  await expect
    .poll(
      async () => (await outbox(request, email("ben"))).filter((e) => e.kind === "invite").length,
    )
    .toBe(2);
  // Last year's holiday counts come along for fairness.
  await page.goto(`${nextUrl}/rules`);
  await expect(page.getByTestId("history-note")).toContainText("2027");
  await expect(page.getByTestId("history-note")).toContainText("Ben");
  // 2027 no longer offers a second 2028.
  await page.goto(teamUrl);
  await expect(page.getByTestId("year-switcher")).toBeVisible();
  await expect(page.getByTestId("plan-next-year")).toHaveCount(0);

  /* 3. Equals: Nora removes Chloe from 2028, Ben leaves it. ----------------------------- */
  await page.goto(`${nextUrl}/settings`);
  await openDialog(page, page.getByRole("button", { name: "Remove Chloe" }));
  await page.getByRole("dialog").getByRole("button", { name: "Remove Chloe" }).click();
  await expect(page.getByTestId("member-list")).not.toContainText("Chloe");

  await ben.goto(`${nextUrl}/settings`);
  await openDialog(ben, ben.getByRole("button", { name: "Leave team" }));
  await ben
    .getByRole("dialog")
    .getByRole("button", { name: /^Leave / })
    .click();
  await expect(ben).toHaveURL(/\/me$/);
  await expect(ben.getByTestId("my-teams")).toContainText(teamName);
  await expect(ben.getByTestId("my-teams").getByText("2028")).toHaveCount(0);

  /* 4. Nora deletes 2028 (type the name), sees the Undo page, brings it back. ---------- */
  await page.goto(`${nextUrl}/settings`);
  await openDialog(page, page.getByRole("button", { name: "Delete team" }));
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Delete for everyone" });
  await expect(confirm).toBeDisabled();
  await page.getByTestId("delete-confirm-name").fill(teamName.toUpperCase());
  await confirm.click();
  await expect(page.getByTestId("team-deleted")).toContainText("Nora deleted this team");
  await expect
    .poll(async () => (await outbox(request, email("nora"))).map((e) => e.kind))
    .toContain("team-deleted");
  await page.goto("/me");
  await expect(page.getByTestId("my-teams")).toContainText(/Deleted, undo until/);
  await page.goto(nextUrl);
  await page.getByRole("button", { name: "Undo, bring it back" }).click();
  await expect(page.getByTestId("team-deleted")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("header").first()).toContainText("2028");

  /* 5. Download my data, then delete my account. --------------------------------------- */
  const data = await page.request.get("/api/me/export");
  expect(data.status()).toBe(200);
  expect(data.headers()["content-disposition"]).toMatch(/fillmark-my-data-\d{4}-\d{2}-\d{2}\.json/);
  const json = (await data.json()) as {
    account: { email: string };
    teams: Array<{ team: { year: number } }>;
  };
  expect(json.account.email).toBe(email("nora"));
  expect(json.teams.map((t) => t.team.year).sort()).toEqual([2027, 2028]);

  await page.goto("/me");
  await openDialog(page, page.getByRole("button", { name: "Delete my account" }));
  await page.getByTestId("delete-account-email").fill(email("nora"));
  await page.getByRole("dialog").getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await page.goto("/me");
  await expect(page).toHaveURL(/\/auth\/login/);
  // Ben is still on 2027, without Nora; her approval stays, anonymised.
  await ben.goto(`${teamUrl}/settings`);
  await expect(ben.getByTestId("member-list")).not.toContainText("Nora");
  await expect(ben.getByTestId("member-list")).toContainText("Chloe");
});

test("help, security headers, dev tools and the cron guard", async ({ page, request }) => {
  const home = await request.get("/");
  const headers = home.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["strict-transport-security"]).toContain("max-age=");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-content-type-options"]).toBe("nosniff");

  await page.goto("/help");
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
  await page.getByText("My sign-in code hasn't arrived").click();
  await expect(page.getByText(/Codes and links last 15 minutes/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Email hello@fillmark.ai" })).toHaveAttribute(
    "href",
    /^mailto:hello@fillmark\.ai/,
  );

  expect((await request.post("/api/cron/reminders")).status()).toBe(401);
  const cron = await request.post("/api/cron/reminders", {
    headers: { authorization: "Bearer e2e-cron-secret" },
  });
  expect(cron.status()).toBe(200);
  expect(await cron.json()).toMatchObject({ ok: true, mode: "local" });

  const health = await request.get("/api/health");
  expect(await health.json()).toMatchObject({ ok: true, mode: "local", db: "off" });
});
