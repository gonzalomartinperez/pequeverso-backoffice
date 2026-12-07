import { expect, test as setup } from "@playwright/test";
import { OWNER_STATE, signIn } from "../browser/support.ts";
import { BASELINES_COMMITTED } from "./matrix.ts";
import { generating } from "./mode.ts";

// Owner session for the matrix, signed in through the real callback against the fake IdP.
setup("owner signs in", async ({ page }) => {
  setup.skip(!BASELINES_COMMITTED && !generating(), "matrix off until its baselines are committed");
  await signIn(page, "owner@example.test", "owner");
  await expect(page).toHaveURL(/\/panel$/);
  await page.context().storageState({ path: OWNER_STATE });
});
