import { expect, test } from "@playwright/test";

// Runs against `pnpm build && pnpm start` with no Supabase env: demo mode only.

test("landing page links to the sample team", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "See a sample team" }).click();
  await expect(page).toHaveURL(/\/t\/demo$/);
  await expect(page.getByText("Dream Team").first()).toBeVisible();
});

test("every team tab renders inside the shell", async ({ page }) => {
  for (const [path, title] of [
    ["", "Your shifts"],
    ["/availability", "Your year"],
    ["/rules", "Rules & holidays"],
    ["/schedule", "Schedule"],
    ["/stats", "Stats"],
    ["/review", "Approved"], // the demo's v2 is approved by all three
  ]) {
    await page.goto(`/t/demo${path}`);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("img", { name: "Anna" }).first()).toBeVisible();
  }
});

test("unknown teams 404 politely", async ({ page }) => {
  const res = await page.goto("/t/not-a-team");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("This page took a day off")).toBeVisible();
});

test("solve endpoint answers with a contract-shaped schedule", async ({ request }) => {
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = `2027-01-${String(i + 1).padStart(2, "0")}`;
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    return { date, required: 1, isWeekend: dow === 0 || dow === 6 };
  });
  const res = await request.post("/api/solve", {
    data: {
      year: 2027,
      days,
      members: [
        { id: "a", name: "Anna", fte: 1 },
        { id: "b", name: "Ben", fte: 1 },
      ],
      availability: { a: { "2027-01-03": "U" }, b: {} },
      rules: [{ id: "s1", templateId: "S1", params: { maxInARow: 1 }, hard: true }],
    },
  });
  expect(res.ok()).toBe(true);
  const body = await res.json();
  expect(Object.keys(body.assignments)).toHaveLength(14);
  expect(body.assignments["2027-01-03"]).toEqual(["b"]);

  const bad = await request.post("/api/solve", { data: { year: 1999 } });
  expect(bad.status()).toBe(400);
});

test("health check loads HiGHS and a solver thread inside the production server", async ({
  request,
}) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ ok: true, highs: "ok", thread: "ok" });
});

test("the demo tells one story: v1 sent back by Ben, v2 approved, exports live", async ({
  page,
  request,
}) => {
  await page.goto("/t/demo/review");
  const timeline = page.getByTestId("version-timeline");
  await expect(timeline).toContainText("Version 2");
  await expect(timeline).toContainText("Rejected by Ben");
  await expect(timeline).toContainText("sister's wedding");

  await page.goto("/t/demo/schedule?v=1");
  await expect(page.getByTestId("status-banner")).toHaveAttribute("data-kind", "rejected");

  const xlsx = await request.get("/api/feed/download/demo?format=xlsx");
  expect(xlsx.status()).toBe(200);
  expect(xlsx.headers()["content-disposition"]).toMatch(/\.xlsx"/);
  const print = await request.get("/api/feed/print/demo");
  expect(print.status()).toBe(200);
  expect((await print.text()).match(/<section class="month">/g)).toHaveLength(12);
});
