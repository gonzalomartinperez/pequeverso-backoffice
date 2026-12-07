import { expect, type Page, test } from "@playwright/test";
import { variant } from "../browser/support.ts";
import { BASELINES_COMMITTED, FROZEN_NOW, type Shot, shots } from "./matrix.ts";
import { generating } from "./mode.ts";

// M5.9 visual matrix: every screen, both themes, three widths, plus the data states. The page
// clock and the server clock (tests/visual/frozen-clock.ts) show the same instant, animations are
// off and fonts are settled before each capture.

const MAX_HEIGHT = 6000;

async function settle(page: Page, shot: Shot) {
  await page.setViewportSize({ width: shot.viewport.width, height: shot.viewport.height });
  await page.emulateMedia({ colorScheme: shot.theme, reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date(FROZEN_NOW));
  await variant(shot.variant);
  await page.goto(shot.path);
  if (shot.state === "loading") {
    // The slow variant holds the summary back: capture the loading state, not the page after it.
    await expect(page.getByTestId("panel-loading")).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("panel-loading")).toHaveCount(0);
  }
  await page.evaluate(() => document.fonts.ready);
}

/**
 * One capture of the whole page. A full-page screenshot stitches viewport-high tiles, which
 * repeats sticky chrome and shifts viewport-height sections; instead the viewport itself grows to
 * the document height (capped) and a single plain screenshot is taken.
 */
async function capture(page: Page, shot: Shot) {
  const height = await page.evaluate(() =>
    Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
  );
  await page.setViewportSize({
    width: shot.viewport.width,
    height: Math.min(Math.max(height, shot.viewport.height), MAX_HEIGHT),
  });
  await page.evaluate(() => document.fonts.ready);
  // Wait for layout to settle at the new height: two animation frames with a stable document.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await expect(page).toHaveScreenshot(`${shot.name}.png`);
}

test.skip(!BASELINES_COMMITTED && !generating(), "matrix off until its baselines are committed");

for (const shot of shots()) {
  test(shot.name, async ({ browser, page }) => {
    // The sign-in routes are anonymous: a signed-in session is redirected away from them.
    const context = shot.owner
      ? undefined
      : await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const target = context ? await context.newPage() : page;
    try {
      await settle(target, shot);
      await capture(target, shot);
    } finally {
      await context?.close();
    }
  });
}
