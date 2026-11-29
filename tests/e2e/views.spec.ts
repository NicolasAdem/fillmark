import { expect, test, type Page, type TestInfo } from "@playwright/test";

// Visual checks of every schedule view with the demo team (no database), on the desktop and
// mobile projects. The Dream Team's two versions are solved once, in memory, on first visit
// (lib/data/demo.ts): v1 sent back by Ben, v2 approved by everyone.
// Screenshots are attached to the report for a human to look at; assertions are structural
// (layout order, no sideways page scroll, what is on screen) so they survive font changes.

const DEMO = "/t/demo";

async function noPageOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(1);
}

async function shot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
}

test.describe("schedule page", () => {
  test("opens on the fairness receipt, then status, changes and the ribbon", async ({
    page,
  }, testInfo) => {
    await page.goto(`${DEMO}/schedule`);
    await expect(page.getByRole("heading", { level: 1, name: "Schedule" })).toBeVisible();

    const receipt = page.getByTestId("fairness-receipt");
    await expect(receipt).toBeVisible();
    // One row per active fairness rule, each with a verdict, plus the preferences line.
    const rows = receipt.getByTestId("receipt-row");
    expect(await rows.count()).toBeGreaterThanOrEqual(3);
    await expect(rows.first()).toContainText(/target .* each/);
    await expect(rows.first()).toContainText("Anna");
    await expect(receipt.getByTestId("receipt-preferences")).toContainText(
      /We honored \d+% of Prefer and \d+% of Prefer-not marks/,
    );
    await expect(receipt).toContainText(
      "Built by a constraint solver. Same inputs, same schedule. No AI.",
    );

    // Order: the banner, the receipt, then the day-by-day views.
    const banner = await page.getByTestId("status-banner").boundingBox();
    const rec = await receipt.boundingBox();
    const ribbon = await page.getByTestId("team-ribbon").boundingBox();
    expect(banner!.y).toBeLessThan(rec!.y);
    expect(rec!.y).toBeLessThan(ribbon!.y);

    // The demo story: v1 was sent back by Ben, v2 is approved, so the export menu is live.
    await expect(page.getByTestId("status-banner")).toHaveAttribute("data-kind", "approved");
    await expect(page.getByTestId("status-banner")).toContainText("Version 2");
    await expect(
      page.getByTestId("status-banner").getByRole("button", { name: /export/i }),
    ).toBeEnabled();
    await noPageOverflow(page);
    await shot(page, testInfo, "schedule");
  });

  test("shows what changed since the previous version, and hides it on v1", async ({ page }) => {
    await page.goto(`${DEMO}/schedule`);
    const changed = page.getByTestId("what-changed");
    await expect(changed).toContainText("What changed since v1");
    await expect(changed.getByTestId("change-chips")).toBeVisible();
    await expect(changed).toContainText(/\d+ days? changed across the team/);

    // Highlight switch outlines the changed days in the ribbon (and flips back off).
    const changedDays = page.getByTestId("ribbon-changed");
    await expect.poll(() => changedDays.count()).toBeGreaterThan(0);
    await changed.getByRole("switch").click();
    await expect(changedDays).toHaveCount(0);

    // v1 is the first version: nothing to compare with, and the page says it is older.
    await page.getByTestId("version-1").click();
    await expect(page).toHaveURL(/\?v=1/);
    await expect(page.getByTestId("what-changed")).toHaveCount(0);
    await expect(page.getByTestId("status-banner")).toContainText("older version");
    await expect(page.getByTestId("version-1")).toHaveAttribute("aria-current", "page");
  });

  test("ribbon: zoom levels, lenses and jump to today", async ({ page }, testInfo) => {
    await page.goto(`${DEMO}/schedule`);
    const ribbon = page.getByTestId("team-ribbon");
    await expect(ribbon.getByTestId("ribbon-row-Anna")).toBeVisible();
    await expect(ribbon.getByTestId("ribbon-row-Ben")).toBeVisible();
    await expect(ribbon.getByTestId("ribbon-row-Chloe")).toBeVisible();

    // Year zoom is colour blocks only: no names inside the blocks.
    const anna = ribbon.getByTestId("ribbon-row-Anna");
    await expect(anna.locator('[data-on="true"]').first()).toHaveText("");

    // Month zoom prints first names inside the blocks.
    await ribbon.getByTestId("ribbon-zoom-month").click();
    await expect(ribbon.getByTestId("ribbon-zoom-month")).toHaveAttribute("aria-pressed", "true");
    await expect(anna.locator('[data-on="true"]').first()).toHaveText("Anna");
    await shot(page, testInfo, "ribbon-month");

    await ribbon.getByTestId("ribbon-zoom-quarter").click();
    await expect(anna.locator('[data-on="true"]').first()).toHaveText("A");

    // A lens dims everything else; toggling it off restores the ribbon.
    const dimmed = ribbon.locator("[data-date].opacity-15");
    await expect(dimmed).toHaveCount(0);
    await ribbon.getByTestId("ribbon-lens-holidays").click();
    await expect(ribbon.getByTestId("ribbon-lens-holidays")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await dimmed.count()).toBeGreaterThan(100);
    await ribbon.getByTestId("ribbon-lens-holidays").click();
    await expect(dimmed).toHaveCount(0);

    await ribbon.getByTestId("ribbon-lens-me").click();
    expect(await dimmed.count()).toBeGreaterThan(100);
    await ribbon.getByTestId("ribbon-lens-me").click();

    await ribbon.getByTestId("ribbon-today").click();
    await noPageOverflow(page);
  });

  test("ribbon: Ctrl + scroll steps through the zoom levels", async ({ page, isMobile }) => {
    test.skip(isMobile, "wheel zoom is a desktop gesture; mobile uses pinch and the buttons");
    await page.goto(`${DEMO}/schedule`);
    const ribbon = page.getByTestId("team-ribbon");
    await expect(ribbon.getByTestId("ribbon-zoom-year")).toHaveAttribute("aria-pressed", "true");
    // Playwright's mouse.wheel carries no modifier keys, so send the Ctrl + wheel event itself.
    await ribbon.getByTestId("ribbon-row-Anna").evaluate((el) => {
      const scroller = el.closest(".overflow-x-auto")!;
      scroller.dispatchEvent(
        new WheelEvent("wheel", { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true }),
      );
    });
    await expect(ribbon.getByTestId("ribbon-zoom-quarter")).toHaveAttribute("aria-pressed", "true");
  });

  test("list: virtualised, pinned month, filter by person", async ({ page }, testInfo) => {
    await page.goto(`${DEMO}/schedule`);
    await page.getByTestId("view-tab-list").click();
    const list = page.getByTestId("schedule-list");
    await expect(list.getByRole("list", { name: /Every day of 2027/ })).toBeVisible();
    await expect(list.getByTestId("list-pinned-month")).toContainText("January 2027");

    // 365 days, but only the ones on screen exist in the DOM.
    await expect(list).toContainText("365 days");
    const rendered = await list.getByRole("listitem").count();
    expect(rendered).toBeGreaterThan(5);
    expect(rendered).toBeLessThan(60);

    // Scroll to the end of the year: December is pinned, still a small DOM.
    await list
      .getByRole("list", { name: /Every day of 2027/ })
      .evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(list.getByTestId("list-pinned-month")).toContainText("December 2027");
    await expect(list.locator('[data-date="2027-12-31"]')).toBeVisible();
    expect(await list.getByRole("listitem").count()).toBeLessThan(60);

    // Filter by person: only their days, and the count says so.
    await list.getByTestId("list-filter-Anna").click();
    await expect(list.getByTestId("list-filter-Anna")).toHaveAttribute("aria-pressed", "true");
    await expect(list).not.toContainText("365 days");
    await list
      .getByRole("list", { name: /Every day of 2027/ })
      .evaluate((el) => (el.scrollTop = 0));
    const first = list.getByRole("listitem").first();
    await expect(first).toContainText("Anna");
    await shot(page, testInfo, "list");

    // Rows say when a preference was honored or missed.
    await list.getByTestId("list-filter-all").click();
    await expect(list.locator("[data-pref]").first()).toBeVisible();
    await noPageOverflow(page);
  });
});

test.describe("stats page", () => {
  test("charts, share of the year and totals for every person", async ({ page }, testInfo) => {
    await page.goto(`${DEMO}/stats`);
    await expect(page.getByRole("heading", { level: 1, name: "Stats" })).toBeVisible();
    await expect(page.getByText("Dream Team · 2027 · Version 2")).toBeVisible();

    for (const metric of ["total", "hours", "weekends", "holidays"]) {
      const card = page.getByTestId(`chart-${metric}`);
      await card.scrollIntoViewIfNeeded();
      // Recharts draws once the card is in view: one bar per person.
      await expect(card.locator(".recharts-bar-rectangle")).toHaveCount(3);
      await expect(card).toContainText("Team average");
    }
    const share = page.getByTestId("chart-share");
    await share.scrollIntoViewIfNeeded();
    await expect(share).toContainText("Share of the year");
    await expect(share.locator(".recharts-pie-sector")).toHaveCount(3);

    // Numbers count up, then land on the real total (the receipt says the same thing).
    const table = page.getByTestId("stats-table");
    await table.scrollIntoViewIfNeeded();
    for (const name of ["Anna", "Ben", "Chloe"]) {
      const total = table.getByTestId(`stats-row-${name}`).locator("[data-value]").first();
      await expect
        .poll(async () => (await total.textContent())?.replace(/\D/g, ""))
        .toBe(await total.getAttribute("data-value"));
    }
    await noPageOverflow(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, testInfo, "stats");
  });
});

test.describe("team home", () => {
  test("my shifts: next up, counts, year heatmap and month grid", async ({ page }, testInfo) => {
    await page.goto(DEMO);
    await expect(page.getByTestId("next-up")).toContainText("Next up");
    await expect(page.getByTestId("next-up")).toContainText(/in \d+ days|today|tomorrow/);

    const counts = page.getByTestId("counts-strip");
    await expect(counts).toContainText(/\d+\s*shifts/);
    await expect(counts).toContainText("Longest streak");
    await expect(counts).toContainText(/Team average/);

    // Heatmap: one cell per day of 2027; my shifts are marked, holidays are in the label.
    const heat = page.getByTestId("year-heatmap");
    await expect(heat.locator("button[data-date]")).toHaveCount(365);
    expect(await heat.locator("button[data-mine]").count()).toBeGreaterThan(100);
    await heat.locator('button[data-date="2027-01-01"]').hover();
    await expect(heat.getByTestId("heatmap-detail")).toContainText(/New Year.s Day/);
    await heat.locator('button[data-date="2027-01-03"]').click();
    await expect(heat.getByTestId("heatmap-detail")).toContainText("January 3, 2027");

    // Month grid: my pills are solid, teammates faint; next month works.
    const month = page.getByTestId("month-grid");
    await expect(month).toContainText("January 2027");
    expect(await month.locator("[data-mine]").count()).toBeGreaterThan(5);
    await month.getByRole("button", { name: "Next month" }).click();
    await expect(month).toContainText("February 2027");

    await noPageOverflow(page);
    await shot(page, testInfo, "my-shifts");
  });
});
