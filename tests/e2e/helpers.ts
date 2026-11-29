import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

// Local mode (no Supabase): data lives in the server's memory, sign-in is simulated and
// every code is 123456. Invite links come from the dev outbox (/auth/dev-outbox).

export const CODE = "123456";

export async function inviteLink(request: APIRequestContext, to: string): Promise<string> {
  const res = await request.get(`/auth/dev-outbox?to=${encodeURIComponent(to)}`);
  expect(res.ok()).toBe(true);
  const entries = (await res.json()) as Array<{ kind: string; url: string }>;
  const invite = entries.find((e) => e.kind === "invite");
  expect(invite, `an invite for ${to}`).toBeTruthy();
  return new URL(invite!.url).pathname;
}

/** Wizard happy path: returns the team's URL path. Signed in as `ownerEmail` afterwards. */
export async function createTeam(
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

export interface OutboxEntry {
  kind: string;
  subject: string;
  text: string;
  url: string;
}

/** Everything the dev outbox (/auth/dev-outbox) holds for one address. */
export async function outbox(request: APIRequestContext, to: string): Promise<OutboxEntry[]> {
  const res = await request.get(`/auth/dev-outbox?to=${encodeURIComponent(to)}`);
  expect(res.ok()).toBe(true);
  return (await res.json()) as OutboxEntry[];
}

export const dayCell = (page: Page, date: string) => page.locator(`[data-date="${date}"]`);

/** Skip the painter's first-visit tour in every page of this context. */
export async function skipTour(context: BrowserContext) {
  await context.addInitScript(() => localStorage.setItem("fillmark.painter.coach.v1", "done"));
}

/** Paint days Unavailable (the default brush) and wait until the server has them. */
export async function paintUnavailable(page: Page, dates: string[], isMobile: boolean) {
  await expect(dayCell(page, dates[0]!)).toBeVisible();
  for (const date of dates) {
    if (isMobile) await dayCell(page, date).tap();
    else await dayCell(page, date).click();
    await expect(dayCell(page, date)).toHaveAttribute("data-state", "U");
  }
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", {
    timeout: 15_000,
  });
}

/** Paint a few days, check they survived a reload (saved through lib/data), "Homework done". */
export async function paintAndSubmit(page: Page, dates: string[], isMobile: boolean) {
  await paintUnavailable(page, dates, isMobile);
  await expect(page.getByTestId("painter-summary")).toContainText(`${dates.length} unavailable`);
  await page.reload();
  for (const date of dates) await expect(dayCell(page, date)).toHaveAttribute("data-state", "U");
  await page.getByTestId("homework-done").click();
  await expect(page.getByTestId("homework-line")).toBeVisible();
}

/** Open an invite in a fresh browser, "Continue as <name>", type the code: lands in the painter. */
export async function joinFromInvite(
  browser: Browser,
  request: APIRequestContext,
  who: { name: string; email: string; teamUrl: string; reducedMotion?: boolean },
): Promise<Page> {
  const context = await browser.newContext(
    who.reducedMotion ? { reducedMotion: "reduce" } : undefined,
  );
  await skipTour(context);
  const page = await context.newPage();
  await page.goto(await inviteLink(request, who.email));
  await page.getByRole("button", { name: new RegExp(`Continue as ${who.name}`) }).click();
  await page.getByRole("textbox", { name: "Digit 1" }).click();
  await page.keyboard.type(CODE);
  await expect(page).toHaveURL(new RegExp(`${who.teamUrl}/availability$`));
  return page;
}
