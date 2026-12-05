import { expect, test } from "@playwright/test";
import { axe, OWNER_STATE, prepare, primaryNav, variant } from "./support.ts";

// /panel route states. Not found is a real address; loading is a real page load whose
// ops read is held back by the mock; the error state is covered on /__kit (tests/kit/route-states.spec.ts)
// because it needs a thrown render.
test.use({ storageState: OWNER_STATE });

const ORIGIN = "http://localhost:3241";

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const theme of ["light", "dark"]) {
  test(`an unknown /panel address shows not found inside the shell (${theme}) @mobile`, async ({
    page,
  }) => {
    await page.context().addCookies([{ name: "pv_theme", value: theme, url: ORIGIN }]);
    const response = await page.goto("/panel/no-existe");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: "No encontramos esa página" }),
    ).toBeVisible();
    // The shell stays: navigation is one click away.
    await expect(await primaryNav(page)).toBeVisible();
    // Below 1024 px the navigation is a modal drawer: close it before using the page.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await axe(page);
    await page.getByRole("link", { name: "Volver al resumen" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Resumen" })).toBeVisible();
  });
}

test("a slow read shows the loading state in the shell, then the page @mobile", async ({
  page,
}) => {
  // The mock holds the summary for 3 s: the guard has passed, so the page streams its fallback.
  await variant("slow");
  await page.goto("/panel/consumo", { waitUntil: "commit" });
  const loading = page.getByTestId("panel-loading");
  await expect(loading).toBeVisible();
  await expect(loading).toHaveAttribute("aria-busy", "true");
  await expect(loading.getByRole("status")).toHaveText("Cargando la página…");
  await expect(page.getByRole("heading", { level: 1, name: "Consumo" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(loading).toHaveCount(0);
  await variant("full");
  await axe(page);
});
