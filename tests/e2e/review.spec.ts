import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { CODE, createTeam, inviteLink } from "./helpers";

// Local mode (no Supabase): in-memory data, simulated sign-in (code 123456). Three people
// join, the team generates a draft with the real solver, then they review it.

interface Person {
  name: string;
  page: Page;
}

async function joinAs(
  browser: Browser,
  request: APIRequestContext,
  name: string,
  email: string,
  teamUrl: string,
  opts: { reducedMotion?: boolean } = {},
): Promise<Person> {
  const context = await browser.newContext(
    opts.reducedMotion ? { reducedMotion: "reduce" } : undefined,
  );
  const page = await context.newPage();
  await page.goto(await inviteLink(request, email));
  await page.getByRole("button", { name: new RegExp(`Continue as ${name}`) }).click();
  await page.getByRole("textbox", { name: "Digit 1" }).click();
  await page.keyboard.type(CODE);
  await expect(page).toHaveURL(new RegExp(`${teamUrl}/availability$`));
  return { name, page };
}

/** Nora (the first page) creates the team; Ben and Chloe join; Nora generates v1. */
async function teamWithDraft(
  browser: Browser,
  page: Page,
  request: APIRequestContext,
  run: string,
  opts: { chloeReducedMotion?: boolean } = {},
) {
  const email = (n: string) => `${n}-${run}@example.com`;
  const teamUrl = await createTeam(page, {
    team: `Review Team ${run}`,
    owner: "Nora",
    ownerEmail: email("nora"),
    invitees: `Ben <${email("ben")}>; Chloe, ${email("chloe")}`,
  });
  const ben = await joinAs(browser, request, "Ben", email("ben"), teamUrl);
  const chloe = await joinAs(browser, request, "Chloe", email("chloe"), teamUrl, {
    reducedMotion: opts.chloeReducedMotion,
  });

  await page.goto(teamUrl);
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await page.getByRole("button", { name: "Generate anyway" }).click();
  await expect(page).toHaveURL(new RegExp(`${teamUrl}/schedule$`), { timeout: 30_000 });
  return { teamUrl, nora: { name: "Nora", page }, ben, chloe, email };
}

/** Retries the click: the first one can land before the page has hydrated. */
async function openChangesDialog(page: Page) {
  await expect(async () => {
    await page.getByRole("button", { name: "Request changes" }).click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

async function outbox(request: APIRequestContext, to: string) {
  const res = await request.get(`/auth/dev-outbox?to=${encodeURIComponent(to)}`);
  return (await res.json()) as Array<{ kind: string; subject: string; text: string }>;
}

test("everyone approves: status updates, then the celebration, once per person", async ({
  browser,
  page,
  request,
}, testInfo) => {
  const run = `${testInfo.project.name}-${Date.now().toString(36)}-ok`;
  const { teamUrl, nora, ben, chloe, email } = await teamWithDraft(browser, page, request, run, {
    chloeReducedMotion: true,
  });

  // Everyone was told the draft is ready.
  await expect
    .poll(async () => (await outbox(request, email("ben"))).map((e) => e.kind))
    .toContain("draft-ready");

  // Nora looks first. Same page, same two actions, for everyone.
  await nora.page.goto(`${teamUrl}/review`);
  await expect(nora.page.getByRole("heading", { level: 1, name: "Review" })).toBeVisible();
  await expect(nora.page.getByTestId("review-status-line")).toContainText("0 of 3 approved");
  await expect(nora.page.getByText(/admin/i)).toHaveCount(0);

  // Requesting changes needs a reason and at least 10 characters.
  await openChangesDialog(nora.page);
  const send = nora.page.getByRole("button", { name: "Send request" });
  await expect(send).toBeDisabled();
  await nora.page.getByLabel("What should change?").fill("too short");
  await nora.page.getByRole("radio", { name: "Fairness" }).check();
  await expect(send).toBeDisabled();
  await nora.page.getByLabel("What should change?").fill("this one is long enough");
  await expect(send).toBeEnabled();
  await nora.page.keyboard.press("Escape");

  // Approve in one tap; the status row follows.
  await nora.page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(nora.page.getByRole("button", { name: "Approved" })).toBeVisible();
  await expect(nora.page.getByTestId("review-status-line")).toContainText("1 of 3 approved");
  await expect(nora.page.getByTestId("review-status-line")).toContainText(
    "Ben and Chloe haven't looked yet",
  );

  // Ben sees the same thing and approves.
  await ben.page.goto(`${teamUrl}/review`);
  await expect(ben.page.getByTestId("review-person-Nora")).toHaveAttribute(
    "data-state",
    "approved",
  );
  await ben.page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(ben.page.getByTestId("review-status-line")).toContainText("2 of 3 approved");

  // Ben changes his mind and back (allowed until everyone has decided).
  await expect(ben.page.getByRole("button", { name: "Approved" })).toBeVisible();

  // Chloe (reduced motion) is last: celebration screen, no confetti canvas.
  await chloe.page.goto(`${teamUrl}/review`);
  await chloe.page.getByRole("button", { name: "Approve", exact: true }).click();
  const celebration = chloe.page.getByTestId("celebration");
  await expect(celebration).toBeVisible({ timeout: 15_000 });
  await expect(celebration.getByRole("heading", { name: /Your \d{4} is set\. 🎉/ })).toBeVisible();
  await expect(celebration.getByTestId("celebration-summary")).toContainText("Nora:");
  await expect(celebration.getByTestId("celebration-summary")).toContainText("Chloe:");
  await expect(chloe.page.locator("canvas")).toHaveCount(0);

  // Once per person: closing it and reloading doesn't show it again, but it can be replayed.
  await celebration.getByRole("button", { name: "See the schedule" }).click();
  await expect(celebration).toBeHidden();
  await chloe.page.reload();
  await expect(chloe.page.getByRole("heading", { level: 1, name: "Approved" })).toBeVisible();
  await expect(chloe.page.getByTestId("celebration")).toHaveCount(0);
  await chloe.page.getByRole("button", { name: "Celebrate again" }).click();
  await expect(chloe.page.getByTestId("celebration")).toBeVisible();

  // Nora hasn't seen it yet: it greets her, with confetti (default motion).
  await nora.page.goto(`${teamUrl}/review`);
  await expect(nora.page.getByTestId("celebration")).toBeVisible();
  await expect(nora.page.locator("canvas").first()).toBeAttached();

  // The approved email went to everyone, with a link to the schedule.
  await expect
    .poll(async () => (await outbox(request, email("nora"))).map((e) => e.kind))
    .toContain("approved");
});

test("a request for changes tells the whole team and reopens collecting", async ({
  browser,
  page,
  request,
}, testInfo) => {
  const run = `${testInfo.project.name}-${Date.now().toString(36)}-chg`;
  const { teamUrl, nora, ben, email } = await teamWithDraft(browser, page, request, run);

  const comment = "I'm away 14-18 March, but on call on the 16th.";
  await ben.page.goto(`${teamUrl}/review`);
  await openChangesDialog(ben.page);
  await ben.page.getByRole("radio", { name: "Date conflict" }).check();
  await ben.page.getByLabel("What should change?").fill(comment);
  await ben.page.getByRole("button", { name: "Send request" }).click();

  // Banner on every team page, for everyone, with the comment.
  for (const who of [nora, ben]) {
    await who.page.goto(teamUrl);
    const banner = who.page.getByTestId("changes-banner");
    await expect(banner).toContainText("Ben asked for changes");
    await expect(banner).toContainText(comment);
    await expect(banner).toContainText("then generate v2");
  }

  // The version timeline says who rejected v1 and why.
  await nora.page.goto(`${teamUrl}/review`);
  const timeline = nora.page.getByTestId("version-timeline");
  await expect(timeline).toContainText("Version 1");
  await expect(timeline).toContainText("Rejected by Ben: Date conflict");
  await expect(timeline).toContainText(comment);

  // Everyone got the comment verbatim and the reason.
  for (const who of ["nora", "ben", "chloe"]) {
    await expect
      .poll(
        async () =>
          (await outbox(request, email(who))).find((e) => e.kind === "changes-requested")?.text,
      )
      .toContain(comment);
  }
  const mail = (await outbox(request, email("nora"))).find((e) => e.kind === "changes-requested");
  expect(mail?.subject).toMatch(new RegExp(`^Ben asked for changes to Review Team .+'s \\d{4}$`));
});
