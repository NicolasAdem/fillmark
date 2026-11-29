import { defineConfig, devices } from "@playwright/test";

/**
 * The real-backend journey (tests/e2e-real): a production build talking to the real
 * Supabase project and sending real email through Resend, to Resend's test inboxes
 * (delivered+…@resend.dev) only. Needs the Supabase and Resend env vars (see
 * docs/DEPLOY.md) and a build made WITH them (`pnpm build`), then `pnpm e2e:real`.
 *
 * The mailer appends what it really sent (with Resend's message id) to E2E_MAIL_LOG on
 * non-production runs, so the journey reads the same codes and links a person would get.
 */
const PORT = Number(process.env.E2E_REAL_PORT ?? 3200);
export const MAIL_LOG = process.env.E2E_MAIL_LOG ?? "test-results/real-mail.log";

export default defineConfig({
  testDir: "tests/e2e-real",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 300_000,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { APP_URL: `http://localhost:${PORT}`, E2E_MAIL_LOG: MAIL_LOG },
  },
});
