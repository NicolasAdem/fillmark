import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Runs in local mode (no Supabase): data lives in the server's memory, sign-in is simulated
// and every code is 123456. Invite links come from the dev outbox (/auth/dev-outbox).

const CODE = "123456";

async function inviteLink(request: APIRequestContext, to: string): Promise<string> {
  const res = await request.get(`/auth/dev-outbox?to=${encodeURIComponent(to)}`);
  expect(res.ok()).toBe(true);
  const entries = (await res.json()) as Array<{ kind: string; url: string }>;
  const invite = entries.find((e) => e.kind === "invite");
  expect(invite, `an invite for ${to}`).toBeTruthy();
  return new URL(invite!.url).pathname;
}

/** Wizard happy path: returns the team's URL path. Signed in as `ownerEmail` afterwards. */
async function createTeam(
  page: Page,
  opts: { team: string; owner: string; ownerEmail: string; invitees: string },
): Promise<string> {
  await page.goto("/new");
  await expect(page.getByRole("heading", { level: 1, name: "Start a team" })).toBeVisible();
  await page.getByLabel("Team name").fill(opts.team);
  await page.getByLabel("Your name").fill(opts.owner);
  await page.getByLabel("Your email").fill(opts.ownerEmail);
  await page.getByRole("button", { name: /^Next/ }).click();

  await expect(page.getByRole("heading", { name: /Which year/ })).toBeVisible();
  await page.getByRole("button", { name: /^Next/ }).click();

  await expect(page.getByRole("heading", { name: /Who's on the team/ })).toBeVisible();
  await page.getByLabel("Teammates", { exact: true }).fill(opts.invitees);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("invitee-chips").getByRole("listitem")).toHaveCount(2);

  await page.getByRole("button", { name: "Create team & send invites" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByRole("textbox", { name: "Digit 1" }).click();
  await page.keyboard.type(CODE);

  await expect(page).toHaveURL(/\/t\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname;
}

test("create a team, invite two people, join, set a rule and generate", async ({
  browser,
  page,
  request,
}, testInfo) => {
  const run = `${testInfo.project.name}-${Date.now().toString(36)}`;
  const nora = `nora-${run}@example.com`;
  const ben = `ben-${run}@example.com`;
  const chloe = `chloe-${run}@example.com`;

  // 1. The wizard: three steps, then a code, then the team home.
  const teamUrl = await createTeam(page, {
    team: `Dream Team ${run}`,
    owner: "Nora",
    ownerEmail: nora,
    invitees: `Ben <${ben}>; Chloe, ${chloe}`,
  });
  await expect(page.getByText(/is live/)).toBeVisible();
  await expect(page.getByText("0 of 3 done").first()).toBeVisible();
  await expect(page.getByTestId("status-Ben")).toHaveText(/Hasn't opened the invite yet/);

  // 2. Ben opens his invite. The link only shows the interstitial: reloading it changes nothing.
  const benLink = await inviteLink(request, ben);
  const benContext = await browser.newContext();
  const benPage = await benContext.newPage();
  await benPage.goto(benLink);
  await expect(benPage.getByRole("button", { name: /Continue as Ben/ })).toBeVisible();
  await benPage.reload();
  await expect(benPage.getByRole("button", { name: /Continue as Ben/ })).toBeVisible();
  await benPage.getByRole("button", { name: /Continue as Ben/ }).click();
  await benPage.getByRole("textbox", { name: "Digit 1" }).click();
  await benPage.keyboard.type(CODE);
  await expect(benPage).toHaveURL(new RegExp(`${teamUrl}/availability$`));
  await benContext.close();

  // 3. Nora changes a rule. It autosaves and shows up in the feed as a sentence.
  await page.goto(`${teamUrl}/rules`);
  const s1 = page.getByTestId("rule-S1");
  await expect(s1.getByRole("spinbutton", { name: "Days in a row" })).toHaveValue("1");
  await s1.getByRole("spinbutton", { name: "Days in a row" }).fill("2");
  await expect(page.getByTestId("save-state")).toContainText("All changes saved");
  await expect(page.getByTestId("activity-feed")).toContainText(
    "Nora changed max days in a row to 2",
  );
  await page.reload();
  await expect(
    page.getByTestId("rule-S1").getByRole("spinbutton", { name: "Days in a row" }),
  ).toHaveValue("2");

  // The stub solver is a greedy round-robin that can't promise hard fairness bands, so
  // switch those off to get a reviewable schedule.
  for (const id of ["F1", "F2", "F3"]) {
    await page.getByTestId(`rule-${id}`).getByRole("switch", { name: /^Turn/ }).click();
  }
  await expect(page.getByTestId("save-state")).toContainText("All changes saved");

  // 4. Generate early (nobody has pressed "Homework done"): confirm, wait, land on the schedule.
  await page.goto(teamUrl);
  await expect(page.getByTestId("status-Ben")).toHaveText(/Still painting/);
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await expect(page.getByRole("dialog")).toContainText("Generate anyway?");
  await page.getByRole("button", { name: "Generate anyway" }).click();
  await expect(page.getByText("Placing holidays")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${teamUrl}/schedule$`), { timeout: 30_000 });
});

test("too few people: conflict cards offer a one-click fix, then it generates", async ({
  page,
}, testInfo) => {
  const run = `${testInfo.project.name}-${Date.now().toString(36)}-fix`;
  const teamUrl = await createTeam(page, {
    team: `Short Staffed ${run}`,
    owner: "Ines",
    ownerEmail: `ines-${run}@example.com`,
    invitees: `Omar <omar-${run}@example.com>; Priya <priya-${run}@example.com>`,
  });

  // Ask for four people a day on a three-person team.
  await page.goto(`${teamUrl}/rules`);
  const people = page.getByTestId("rule-C1").getByRole("spinbutton", { name: /Weekdays|Number/ });
  await people.first().fill("4");
  await expect(page.getByTestId("save-state")).toContainText("All changes saved");
  await expect(page.getByTestId("rule-C1").getByRole("status")).toContainText("short of people");

  await page.goto(teamUrl);
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await page.getByRole("button", { name: "Generate anyway" }).click();

  const cards = page.getByTestId("conflict-cards");
  await expect(cards).toBeVisible();
  await expect(cards).toContainText("short of people");
  await page.getByRole("button", { name: /Need 3 people on all weekdays/ }).click();

  // Fix applied, re-checked, and the solver takes over.
  await expect(page.getByText("Placing holidays")).toBeVisible();
});
