import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { CODE, createTeam, inviteLink } from "./helpers";

// The whole team journey against the production build in local mode: create a team, three
// people paint their year and press "Homework done", then the REAL solver (HiGHS in a worker
// thread) builds the schedule with the DEFAULT rules and a reviewable draft is saved.

const cell = (page: Page, date: string) => page.locator(`[data-date="${date}"]`);

/** Skip the painter's first-visit tour in every page of this context. */
async function skipTour(context: BrowserContext) {
  await context.addInitScript(() => localStorage.setItem("fillmark.painter.coach.v1", "done"));
}

/** Paint a few January days Unavailable (the default brush) and press "Homework done". */
async function paintAndSubmit(page: Page, dates: string[], isMobile: boolean) {
  await expect(cell(page, dates[0]!)).toBeVisible();
  for (const date of dates) {
    if (isMobile) await cell(page, date).tap();
    else await cell(page, date).click();
    await expect(cell(page, date)).toHaveAttribute("data-state", "U");
  }
  await expect(page.getByTestId("painter-summary")).toContainText(`${dates.length} unavailable`);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", {
    timeout: 15_000,
  });
  // Saved through lib/data, not just kept in the tab.
  await page.reload();
  for (const date of dates) await expect(cell(page, date)).toHaveAttribute("data-state", "U");
  await page.getByTestId("homework-done").click();
  await expect(page.getByTestId("homework-line")).toBeVisible();
}

test("three people paint, finish their homework, and the real solver drafts the year", async ({
  browser,
  page,
  request,
  isMobile,
}, testInfo) => {
  test.setTimeout(120_000);
  const run = `${testInfo.project.name}-${Date.now().toString(36)}-full`;
  const nora = `nora-${run}@example.com`;
  const ben = `ben-${run}@example.com`;
  const chloe = `chloe-${run}@example.com`;
  await skipTour(page.context());

  // 1. Create the team (default rules, 1 person a day) and invite Ben and Chloe.
  const teamUrl = await createTeam(page, {
    team: `Full Year ${run}`,
    owner: "Nora",
    ownerEmail: nora,
    invitees: `Ben <${ben}>; Chloe <${chloe}>`,
  });
  await expect(page.getByText("0 of 3 done").first()).toBeVisible();

  // 2. Ben and Chloe join from their invites, paint, and finish.
  const plans: Array<[string, string, string[]]> = [
    ["Ben", ben, ["2027-01-12", "2027-01-13"]],
    ["Chloe", chloe, ["2027-01-19", "2027-01-26"]],
  ];
  for (const [name, email, dates] of plans) {
    const context = await browser.newContext();
    await skipTour(context);
    const p = await context.newPage();
    await p.goto(await inviteLink(request, email));
    await p.getByRole("button", { name: new RegExp(`Continue as ${name}`) }).click();
    await p.getByRole("textbox", { name: "Digit 1" }).click();
    await p.keyboard.type(CODE);
    await expect(p).toHaveURL(new RegExp(`${teamUrl}/availability$`));
    await paintAndSubmit(p, dates, isMobile);
    await context.close();
  }

  // 3. Nora paints hers and finishes too.
  await page.goto(`${teamUrl}/availability`);
  await paintAndSubmit(page, ["2027-01-05", "2027-01-21"], isMobile);
  await expect(page.getByTestId("homework-line")).toHaveText(/everyone/i);

  // 4. The tracker shows everyone done; painting moved "last active".
  await page.goto(teamUrl);
  await expect(page.getByText("3 of 3 done").first()).toBeVisible();
  await expect(page.getByTestId("status-Ben")).not.toHaveText(/Hasn't opened/);

  // 5. Generate: no "anyway?" dialog when everyone is done. Real HiGHS, default rules.
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await expect(page.getByText("Placing holidays")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${teamUrl}/schedule$`), { timeout: 60_000 });
  await expect(page.getByText("Version 1 is ready.")).toBeVisible();

  // 6. A reviewable draft is saved: the home page switches to "my shifts".
  await page.goto(teamUrl);
  await expect(page.getByText("Everything you're on, in one calm list.")).toBeVisible();
  await expect(page.getByRole("button", { name: /new version/i })).toBeVisible();
});
