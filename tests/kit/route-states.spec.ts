import { expect, test } from "@playwright/test";
import { es } from "../../src/shared/i18n/es.ts";
import { axe } from "../browser/support.ts";

// The /panel route states (loading, error, not found) on the dev-only /__kit page: the error
// boundary itself needs a thrown render, so its view is exercised here, in both colour schemes.
const copy = es.routeStates;

for (const scheme of ["light", "dark"] as const)
  test(`route states are accessible and the error state retries (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/__kit");
    const states = page.getByTestId("kit-states");
    await expect(states.getByTestId("panel-loading")).toHaveAttribute("aria-busy", "true");
    await expect(states.getByRole("heading", { name: copy.errorTitle })).toBeVisible();
    await expect(states).toContainText(copy.errorReference("kit-0001"));
    await expect(states.getByRole("heading", { name: copy.notFoundTitle })).toBeVisible();
    await expect(states.getByRole("link", { name: copy.backToSummary })).toHaveCount(2);
    await states.getByRole("button", { name: copy.retry }).click();
    await expect(page.getByTestId("kit-retries")).toHaveText(es.kit.retries(1));
    await axe(page);
  });
