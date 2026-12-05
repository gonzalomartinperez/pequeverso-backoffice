import { defineConfig, devices } from "@playwright/test";

const ci = Boolean(process.env.CI);

/**
 * Kit interaction suite (M5.9): the real keyboard, focus and ARIA behaviour of the owned kit on
 * the dev-only `/__kit` page. That route exists only outside production builds
 * (`page.dev.tsx`, next.config.ts), so this suite serves it with `next dev` instead of the
 * production stack: no PostgreSQL and no ops data, because `/__kit` reads neither. The
 * environment below only satisfies the startup validation (`src/instrumentation.ts`); every
 * value is a placeholder and the database is never contacted.
 */
export default defineConfig({
  testDir: "./tests/kit",
  timeout: 45_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  failOnFlakyTests: process.env.PW_FAIL_ON_FLAKY === "1",
  reporter: ci
    ? [["list"], ["json", { outputFile: "playwright-json/kit-results.json" }]]
    : [["list"]],
  use: {
    baseURL: "http://localhost:3243",
    locale: "es-ES",
    trace: "off",
    // No screenshots: the CI step uploads no artifacts and the page holds no state worth keeping.
    screenshot: "off",
  },
  // `npm run test:kit` runs chromium and webkit (the engines the pull request job installs).
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
  webServer: {
    command: "node node_modules/next/dist/bin/next dev --port 3243",
    // The first request compiles the route (tens of seconds on a cold runner), so probe it here.
    url: "http://localhost:3243/__kit",
    reuseExistingServer: false,
    timeout: 180_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    env: {
      BACKOFFICE_ENVIRONMENT: "test",
      BACKOFFICE_ORIGIN: "http://localhost:3243",
      BETTER_AUTH_SECRET: "e2e-secret-not-for-production-000000000000",
      DATABASE_URL: "postgres://kit:kit@127.0.0.1:1/backoffice_test",
      OWNER_EMAIL: "owner@example.test",
      AUTH_TEST_ISSUER: "http://127.0.0.1:1",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
