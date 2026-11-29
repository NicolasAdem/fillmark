import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import ICAL from "ical.js";
import {
  createTeam,
  dayCell,
  joinFromInvite,
  outbox,
  paintAndSubmit,
  paintUnavailable,
  skipTour,
} from "./helpers";

// The whole product, end to end, on the in-memory backend (local mode) with the REAL solver:
// create a team, invite two people, everyone paints and finishes, v1 is generated, Ben asks
// for changes, the team is emailed, a rule is tweaked, v2 is generated and diffed, everyone
// approves, there is a celebration, and the approved year leaves as a calendar feed, an Excel
// file and a printable page.

/** Retries the click: the first one can land before the page has hydrated. */
async function openChangesDialog(page: Page) {
  await expect(async () => {
    await page.getByRole("button", { name: "Request changes" }).click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Retries the click for the same reason; done once the decision is recorded. The last
 * approval turns the page into the approved screen (celebration), so that counts as done too.
 */
async function approve(page: Page) {
  const done = page
    .getByRole("button", { name: "Approved" })
    .or(page.getByTestId("celebration"))
    .first();
  await expect(async () => {
    if (!(await done.isVisible())) {
      await page.getByRole("button", { name: "Approve", exact: true }).click({ timeout: 5_000 });
    }
    // Under a busy server the action can take a while to come back.
    await expect(done).toBeVisible({ timeout: 15_000 });
  }).toPass({ timeout: 60_000 });
}

async function openExportMenu(page: Page) {
  await expect(async () => {
    await page
      .getByTestId("status-banner")
      .getByRole("button", { name: "Export and share the schedule" })
      .click();
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

test("create, paint, generate, request changes, regenerate, approve, export", async ({
  browser,
  page,
  request,
  isMobile,
}, testInfo) => {
  test.setTimeout(240_000);
  const run = `${testInfo.project.name}-${Date.now().toString(36)}-int`;
  const email = (who: string) => `${who}-${run}@example.com`;
  await skipTour(page.context());

  /* 1. Nora creates the team and invites Ben and Chloe. -------------------------------- */
  const teamUrl = await createTeam(page, {
    team: `Integration ${run}`,
    owner: "Nora",
    ownerEmail: email("nora"),
    invitees: `Ben <${email("ben")}>; Chloe <${email("chloe")}>`,
  });
  const teamId = teamUrl.split("/").pop()!;
  await expect(page.getByText("0 of 3 done").first()).toBeVisible();

  /* 2. Both join through the invite interstitial, paint and press "Homework done". ----- */
  const ben = await joinFromInvite(browser, request, { name: "Ben", email: email("ben"), teamUrl });
  await paintAndSubmit(ben, ["2027-01-12", "2027-01-13"], isMobile);
  const chloe = await joinFromInvite(browser, request, {
    name: "Chloe",
    email: email("chloe"),
    teamUrl,
    reducedMotion: true, // the last approver: celebration without the confetti canvas
  });
  await paintAndSubmit(chloe, ["2027-01-19", "2027-01-26"], isMobile);

  /* 3. Nora finishes too: Homework done x3. ------------------------------------------ */
  await page.goto(`${teamUrl}/availability`);
  await paintAndSubmit(page, ["2027-01-05", "2027-01-21"], isMobile);
  await page.goto(teamUrl);
  await expect(page.getByText("3 of 3 done").first()).toBeVisible();

  /* 4. Generate v1 with the real solver; the fairness receipt leads the schedule. ----- */
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await expect(page).toHaveURL(new RegExp(`${teamUrl}/schedule$`), { timeout: 60_000 });
  await expect(page.getByText("Version 1 is ready.")).toBeVisible();
  const receipt = page.getByTestId("fairness-receipt");
  await expect(receipt).toBeVisible();
  expect(await receipt.getByTestId("receipt-row").count()).toBeGreaterThanOrEqual(3);
  await expect(receipt).toContainText("Nora");
  await expect(page.getByTestId("status-banner")).toHaveAttribute("data-kind", "draft");
  // Drafts never leave Fillmark: the export menu isn't offered yet.
  await expect(
    page.getByTestId("status-banner").getByRole("button", { name: /export/i }),
  ).toHaveCount(0);

  // Painting is closed while v1 is in review.
  await ben.goto(`${teamUrl}/availability`);
  await expect(ben.getByTestId("homework-done")).toHaveCount(0);
  await expect(ben.getByText("Your year is locked")).toBeVisible();

  /* 5. Ben asks for changes, with a comment. ----------------------------------------- */
  const comment = "I'm at a course the first week of February. Could someone cover it?";
  await ben.goto(`${teamUrl}/review`);
  await openChangesDialog(ben);
  await ben.getByRole("radio", { name: "Date conflict" }).check();
  await ben.getByLabel("What should change?").fill(comment);
  await ben.getByRole("button", { name: "Send request" }).click();
  await ben.goto(teamUrl);
  const banner = ben.getByTestId("changes-banner");
  await expect(banner).toContainText("Ben asked for changes");
  await expect(banner).toContainText(comment);

  /* 6. The whole team is emailed the reason (dev outbox). ---------------------------- */
  for (const who of ["nora", "ben", "chloe"]) {
    await expect
      .poll(
        async () =>
          (await outbox(request, email(who))).find((e) => e.kind === "changes-requested")?.text,
      )
      .toContain(comment);
  }

  // The request reopened painting: Ben marks his course week.
  const course = ["2027-02-01", "2027-02-02", "2027-02-03", "2027-02-04", "2027-02-05"];
  await ben.goto(`${teamUrl}/availability`);
  await expect(ben.getByText("Your year is locked")).toHaveCount(0);
  await paintUnavailable(ben, course, isMobile);
  await ben.reload();
  for (const date of course) await expect(dayCell(ben, date)).toHaveAttribute("data-state", "U");

  /* 7. Nora tweaks a rule: rest days become Strict. ---------------------------------- */
  await page.goto(`${teamUrl}/rules`);
  await page.getByTestId("rule-S2").getByRole("radio", { name: "Strict" }).click();
  await expect(page.getByTestId("save-state")).toContainText("All changes saved");

  /* 8. Generate v2: "what changed" shows the diff against v1. ------------------------ */
  await page.goto(teamUrl);
  await page.getByRole("button", { name: "Generate v2" }).click();
  await expect(page).toHaveURL(new RegExp(`${teamUrl}/schedule$`), { timeout: 60_000 });
  await expect(page.getByText("Version 2 is ready.")).toBeVisible();
  const changed = page.getByTestId("what-changed");
  await expect(changed).toContainText("What changed since v1");
  await expect(changed).toContainText(/\d+ days? changed across the team/);
  await expect(page.getByTestId("version-1")).toBeVisible();

  /* 9. Everyone approves v2; the last one gets the celebration. ---------------------- */
  await page.goto(`${teamUrl}/review`);
  await expect(page.getByTestId("what-changed")).toContainText("What changed since v1");
  await approve(page);
  await ben.goto(`${teamUrl}/review`);
  await approve(ben);
  await chloe.goto(`${teamUrl}/review`);
  await approve(chloe);
  const celebration = chloe.getByTestId("celebration");
  await expect(celebration).toBeVisible({ timeout: 15_000 });
  await expect(celebration.getByRole("heading", { name: /Your 2027 is set\. 🎉/ })).toBeVisible();
  await expect(chloe.locator("canvas")).toHaveCount(0);
  await expect
    .poll(async () => (await outbox(request, email("nora"))).map((e) => e.kind))
    .toContain("approved");

  /* 10. The .ics feed: make Nora's link, fetch it, parse it. ------------------------- */
  await page.goto(`${teamUrl}/schedule`);
  await expect(page.getByTestId("status-banner")).toHaveAttribute("data-kind", "approved");
  await openExportMenu(page);
  await page.getByRole("menuitem", { name: "Add to my calendar" }).click();
  await page.getByRole("button", { name: "Make my calendar link" }).click();
  const link = page.getByLabel("Your private link");
  await expect(link).toHaveValue(/\/api\/feed\/.+\.ics/);
  const feedUrl = new URL(await link.inputValue());
  const feed = await request.get(feedUrl.pathname + feedUrl.search);
  expect(feed.status()).toBe(200);
  expect(feed.headers()["content-type"]).toContain("text/calendar");
  const vcalendar = new ICAL.Component(ICAL.parse(await feed.text()));
  expect(vcalendar.name).toBe("vcalendar");
  const events = vcalendar.getAllSubcomponents("vevent").map((v) => new ICAL.Event(v));
  expect(events.length).toBeGreaterThan(80); // a third of 2027, give or take
  expect(new Set(events.map((e) => e.uid)).size).toBe(events.length);
  for (const e of events) {
    expect(e.startDate.isDate).toBe(true); // all-day shifts
    expect(e.startDate.year).toBe(2027);
  }
  await page.keyboard.press("Escape");

  /* 11. Excel downloads. --------------------------------------------------------- */
  await openExportMenu(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("menuitem", { name: "Download Excel" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(await download.path());
  expect(workbook.worksheets.length).toBeGreaterThan(0);

  /* 12. The print page renders the year. ----------------------------------------- */
  const print = await page.goto(`/api/feed/print/${teamId}`);
  expect(print?.status()).toBe(200);
  await expect(page.locator("section.month")).toHaveCount(12);
  await expect(page.getByText(`Integration ${run}`).first()).toBeVisible();
});
