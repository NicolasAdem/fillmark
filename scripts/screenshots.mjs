#!/usr/bin/env node
/**
 * Screenshot every screen on desktop and phone, light and dark, into docs/screenshots.
 * Run against a local-mode production server (no Supabase; sign-in code 123456):
 *
 *   pnpm build && APP_URL=http://localhost:3400 pnpm start --port 3400 &
 *   node scripts/screenshots.mjs http://localhost:3400
 *
 * A fresh team is made through the real wizard for the signed-in screens; the demo team
 * covers the rest.
 */
import { mkdirSync } from "node:fs";
import { chromium, devices } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3400";
const OUT = "docs/screenshots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();

async function signedInSetup() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  const run = Date.now().toString(36);
  await page.goto(`${BASE}/new`);
  await page.getByLabel("Team name").fill("Night Shift");
  await page.getByLabel("Your name").fill("Anna");
  await page.getByLabel("Your email").fill(`anna-${run}@example.com`);
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: /^Next/ }).click();
  await page
    .getByLabel("Teammates", { exact: true })
    .fill(`Ben <ben-${run}@example.com>; Chloe <chloe-${run}@example.com>`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Create team & send invites" }).click();
  await page.getByRole("textbox", { name: "Digit 1" }).click();
  await page.keyboard.type("123456");
  await page.waitForURL(/\/t\/[0-9a-f-]{36}$/);
  const teamUrl = new URL(page.url()).pathname;
  // A second team, deleted, for the "Undo" screens.
  await page.goto(`${BASE}/new`);
  await page.getByLabel("Team name").fill("Old Rota");
  await page.getByLabel("Your name").fill("Anna");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: /Create team/ }).click();
  await page.waitForURL(/\/t\/[0-9a-f-]{36}$/);
  const deletedUrl = new URL(page.url()).pathname;
  await page.goto(`${BASE}${deletedUrl}/settings`);
  // The first click can land before hydration: retry until the dialog is open.
  for (let i = 0; i < 20; i++) {
    await page
      .getByRole("button", { name: "Delete team" })
      .click({ timeout: 2000 })
      .catch(() => {});
    if (
      await page
        .getByTestId("delete-confirm-name")
        .isVisible()
        .catch(() => false)
    )
      break;
    await page.waitForTimeout(500);
    if (
      await page
        .getByTestId("delete-confirm-name")
        .isVisible()
        .catch(() => false)
    )
      break;
  }
  await page.getByTestId("delete-confirm-name").fill("Old Rota");
  await page.getByRole("button", { name: "Delete for everyone" }).click();
  await page.getByTestId("team-deleted").waitFor();
  const state = await ctx.storageState();
  await ctx.close();
  return { teamUrl, deletedUrl, state };
}

const { teamUrl, deletedUrl, state } = await signedInSetup();

const SCREENS = [
  ["landing", "/", false],
  ["help", "/help", false],
  ["privacy", "/privacy", false],
  ["terms", "/terms", false],
  ["not-found", "/this-page-does-not-exist", false],
  ["login", "/auth/login", false],
  ["new-team", "/new", false],
  ["demo-home", "/t/demo", false],
  ["demo-availability", "/t/demo/availability", false],
  ["demo-rules", "/t/demo/rules", false],
  ["demo-schedule", "/t/demo/schedule", false],
  ["demo-stats", "/t/demo/stats", false],
  ["demo-review", "/t/demo/review", false],
  ["your-teams", "/me", true],
  ["team-home", teamUrl, true],
  ["team-settings", `${teamUrl}/settings`, true],
  ["team-deleted", deletedUrl, true],
];

const VIEWS = [
  ["desktop", { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 }],
  ["mobile", { ...devices["Pixel 7"], deviceScaleFactor: 1 }],
];

for (const [view, device] of VIEWS) {
  for (const scheme of ["light", "dark"]) {
    const anon = await browser.newContext({
      ...device,
      colorScheme: scheme,
      reducedMotion: "reduce",
    });
    const signed = await browser.newContext({
      ...device,
      colorScheme: scheme,
      reducedMotion: "reduce",
      storageState: state,
    });
    for (const ctx of [anon, signed]) {
      await ctx.addInitScript(() => localStorage.setItem("fillmark.painter.coach.v1", "done"));
    }
    for (const [name, path, needsSession] of SCREENS) {
      const page = await (needsSession ? signed : anon).newPage();
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      // Long marketing pages: the first two screens are what people judge.
      const full = !["landing"].includes(name);
      await page.screenshot({
        path: `${OUT}/${name}-${view}-${scheme}.png`,
        fullPage: full,
        ...(full
          ? {}
          : {
              clip: {
                x: 0,
                y: 0,
                width: page.viewportSize().width,
                height: page.viewportSize().height * 2,
              },
            }),
      });
      await page.close();
    }
    await anon.close();
    await signed.close();
  }
}
await browser.close();
console.log(`screenshots: ${SCREENS.length * 4} files in ${OUT}`);
