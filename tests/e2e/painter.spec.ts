import { expect, type Page, test } from "@playwright/test";

// The year painter in demo mode (no database): /t/demo/availability.
// `?as=chloe&blank=1` starts Chloe on an empty year so counts are exact.

const URL = "/t/demo/availability?as=chloe&blank=1";

test.beforeEach(async ({ page }) => {
  // Skip the first-visit tour; it has its own test.
  await page.addInitScript(() => localStorage.setItem("fillmark.painter.coach.v1", "done"));
});

const cell = (page: Page, date: string) => page.locator(`[data-date="${date}"]`);

async function centre(page: Page, date: string, scroll = true) {
  if (scroll) await cell(page, date).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = await cell(page, date).boundingBox();
  if (!box) throw new Error(`no cell for ${date}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const summary = (page: Page) => page.getByTestId("painter-summary");

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "pointer drag is the desktop gesture");

  test("drag paints across months, Cmd/Ctrl+Z undoes the whole stroke", async ({ page }) => {
    await page.goto(URL);
    await expect(page.getByTestId("empty-state")).toBeVisible();
    const a = await centre(page, "2027-07-14");
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    const b = await centre(page, "2027-08-02", false);
    await page.mouse.move(b.x, b.y, { steps: 8 });
    await page.mouse.up();

    for (const d of ["2027-07-14", "2027-07-31", "2027-08-01", "2027-08-02"]) {
      await expect(cell(page, d)).toHaveAttribute("data-state", "U");
    }
    await expect(cell(page, "2027-08-03")).toHaveAttribute("data-state", "A");
    await expect(summary(page)).toContainText("20 unavailable");
    await expect(page.getByText("Painted 20 days Unavailable")).toBeVisible();

    await page.keyboard.press("ControlOrMeta+z");
    await expect(summary(page)).toContainText("0 unavailable");
    await expect(cell(page, "2027-07-20")).toHaveAttribute("data-state", "A");

    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(summary(page)).toContainText("20 unavailable");
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  });

  test("click toggles, shift-click paints a range, the toast undoes", async ({ page }) => {
    await page.goto(URL);
    await page.keyboard.press("2"); // Prefer
    await cell(page, "2027-03-03").click();
    await expect(cell(page, "2027-03-03")).toHaveAttribute("data-state", "PW");
    await cell(page, "2027-03-03").click();
    await expect(cell(page, "2027-03-03")).toHaveAttribute("data-state", "A");

    await cell(page, "2027-03-03").click();
    await cell(page, "2027-03-09").click({ modifiers: ["Shift"] });
    await expect(summary(page)).toContainText("7 prefer");
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(summary(page)).toContainText("1 prefer");
  });

  test("keyboard: arrows move, space paints, shift+arrows extend", async ({ page }) => {
    await page.goto(URL);
    await cell(page, "2027-05-10").click();
    await page.keyboard.press("Space"); // clears the click
    await expect(cell(page, "2027-05-10")).toHaveAttribute("data-state", "A");
    await page.keyboard.press("ArrowRight");
    await expect(cell(page, "2027-05-11")).toBeFocused();
    await expect(cell(page, "2027-05-11")).toHaveAccessibleName(/May 11, Available$/);
    await page.keyboard.press("Space");
    await expect(cell(page, "2027-05-11")).toHaveAccessibleName(/Unavailable$/);
    await page.keyboard.down("Shift");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.up("Shift");
    await expect(summary(page)).toContainText("8 unavailable");
  });

  test("a typed range becomes a chip that removes as one unit", async ({ page }) => {
    await page.goto(URL);
    await page.getByRole("button", { name: "Patterns" }).click();
    await page.getByLabel("Dates").fill("Vacation: Jul 14 - Aug 2");
    await page.getByRole("button", { name: "Paint 20 days" }).click();
    await expect(summary(page)).toContainText("20 unavailable");
    await page.getByRole("button", { name: /Remove Vacation/ }).click();
    await expect(summary(page)).toContainText("0 unavailable");
  });

  test("first visit shows a dismissable tour", async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem("fillmark.painter.coach.v1"));
    await page.goto(URL);
    const coach = page.getByTestId("coach-mark");
    await expect(coach).toContainText("Pick a brush");
    await coach.getByRole("button", { name: "Next" }).click();
    await coach.getByRole("button", { name: "Next" }).click();
    await coach.getByRole("button", { name: "Got it" }).click();
    await expect(coach).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("fillmark.painter.coach.v1"))).toBe(
      "done",
    );
  });

  test("homework done names who is still painting; locked years are read-only", async ({
    page,
  }) => {
    await page.goto("/t/demo/availability?as=ben&blank=1");
    await page.getByTestId("homework-done").click();
    await expect(page.getByTestId("homework-line")).toHaveText("Nice. Chloe is still painting.");

    await page.goto("/t/demo/availability?locked=1");
    await expect(page.getByText("Your year is locked")).toBeVisible();
    await expect(page.getByTestId("homework-done")).toHaveCount(0);
    await cell(page, "2027-06-01").click();
    await expect(cell(page, "2027-06-01")).toHaveAttribute("data-state", "A");
  });
});

test.describe("mobile", () => {
  test.skip(({ isMobile }) => !isMobile, "touch gestures");

  test("long-press then drag paints; the dock undoes; the page doesn't scroll", async ({
    page,
    context,
  }) => {
    await page.goto(URL);
    await expect(page.getByText("January 2027").first()).toBeVisible();
    const cdp = await context.newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });

    const a = await centre(page, "2027-01-12");
    const b = await centre(page, "2027-01-21", false);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await touch("touchStart", a.x, a.y);
    await page.waitForTimeout(450); // long-press
    for (let i = 1; i <= 8; i++) {
      await touch("touchMove", a.x + ((b.x - a.x) * i) / 8, a.y + ((b.y - a.y) * i) / 8);
    }
    await touch("touchEnd", b.x, b.y);

    await expect(summary(page)).toContainText("10 unavailable");
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    // A quick touch that moves is a scroll, not paint.
    const c = await centre(page, "2027-01-26", false);
    await touch("touchStart", c.x, c.y);
    await touch("touchMove", c.x, c.y - 60);
    await touch("touchEnd", c.x, c.y - 60);
    await expect(cell(page, "2027-01-26")).toHaveAttribute("data-state", "A");

    await page.getByRole("toolbar").getByRole("button", { name: "Undo" }).click();
    await expect(summary(page)).toContainText("0 unavailable");
  });

  test("one month per screen; arrows and the brush sheet work", async ({ page }) => {
    await page.goto(URL);
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(page.getByText("February 2027").first()).toBeVisible();
    await page.getByRole("button", { name: /Brush: Unavailable/ }).click();
    await page.getByRole("button", { name: /Put me on this day/ }).click();
    await expect(page.getByRole("button", { name: /Brush: Prefer/ })).toBeVisible();
    const box = await cell(page, "2027-02-10").boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(40);
    await cell(page, "2027-02-10").tap();
    await expect(cell(page, "2027-02-10")).toHaveAttribute("data-state", "PW");
  });
});
