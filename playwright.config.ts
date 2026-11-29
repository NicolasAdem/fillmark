import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

// Runs against a production build (`pnpm build` first): that is what Hostinger serves.
export default defineConfig({
  testDir: "tests/e2e",
  // tests/e2e-real (real Supabase + Resend) has its own config: playwright.real.config.ts.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // A production build counts as a real deployment unless APP_URL is localhost (fail
    // closed, lib/env.ts). Local mode (no Supabase) is what these journeys run against.
    env: {
      APP_URL: `http://localhost:${PORT}`,
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      RESEND_API_KEY: "",
      CRON_SECRET: "e2e-cron-secret",
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
