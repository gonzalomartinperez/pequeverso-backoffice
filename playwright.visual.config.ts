import { defineConfig, devices } from "@playwright/test";

/**
 * Visual regression (M2.7). Run only through `scripts/visual.sh`, which starts the production
 * stack on the host and runs this config inside the pinned Playwright image: baselines are valid
 * only when rendered there (fonts and rasterisation), never on a developer machine.
 * The sign-in baselines are THROWAWAY infrastructure proof (pinned image, frozen clock,
 * determinism at 0.002); the `matrix` project (tests/visual/matrix.ts) replaces them. The stack
 * runs with a frozen clock (tests/visual/frozen-clock.ts), the page with the same instant.
 */
export default defineConfig({
  testDir: "./tests/visual",
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"]],
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: "disabled", caret: "hide" },
  },
  use: {
    baseURL: "http://localhost:3241",
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    locale: "es-ES",
    timezoneId: "UTC",
    reducedMotion: "reduce",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    // Owner session for the matrix; skips itself while the matrix is off.
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    // Legacy sign-in proof (M2.7); replaced by the matrix when its baselines are committed.
    { name: "visual", testMatch: /sign-in\.spec\.ts/ },
    {
      // The M5.9 matrix (tests/visual/matrix.ts): baselines live in one flat folder that the
      // manifest unit test counts.
      name: "matrix",
      testMatch: /matrix\.spec\.ts/,
      dependencies: ["setup"],
      snapshotPathTemplate: "{testDir}/baselines/{arg}{ext}",
      use: { storageState: "tests/browser/.auth/owner.json" },
    },
  ],
});
