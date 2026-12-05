import { expect, test } from "@playwright/test";
import { axe, OWNER_STATE, openPanel, prepare, primaryNav } from "./support.ts";

// /panel route states. Not found is a real address; loading is a real client navigation whose
// server render is held back; the error state is covered on /__kit (tests/kit/route-states.spec.ts)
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
    await axe(page);
    await page.getByRole("link", { name: "Volver al resumen" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Resumen" })).toBeVisible();
  });
}

test("a slow page shows the loading state in the shell, then the page @mobile", async ({
  page,
}) => {
  await openPanel(page);
  await expect(page.locator("html")).toHaveAttribute("data-shortcuts-ready", "true");
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/panel/consumo**", async (route) => {
    if (route.request().headers().rsc) await held;
    await route.continue();
  });
  await (await primaryNav(page)).getByRole("link", { name: "Consumo" }).click();
  const loading = page.getByTestId("panel-loading");
  await expect(loading).toBeVisible();
  await expect(loading).toHaveAttribute("aria-busy", "true");
  await expect(loading.getByRole("status")).toHaveText("Cargando la página…");
  release();
  await expect(page.getByRole("heading", { level: 1, name: "Consumo" })).toBeVisible();
  await expect(loading).toHaveCount(0);
  await axe(page);
});
