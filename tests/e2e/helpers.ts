import { expect, type APIRequestContext, type Page } from "@playwright/test";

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
