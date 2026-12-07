import { expect, test } from "@playwright/test";
import { axe, newPage, OWNER_STATE, prepare, SHOTS } from "./support.ts";

// M2.6 and M3.1 (A-P1-1): no route may scroll sideways at the five reference widths (WCAG 1.4.10 reflow).
// Signed in as the owner (auth.setup.ts), who can open every route including /panel/accesos.
test.use({ storageState: OWNER_STATE });

const ROUTES = [
  "/panel",
  "/panel/ejecuciones",
  "/panel/consumo",
  "/panel/analitica",
  "/panel/catalogo",
  "/panel/accesos",
  "/panel/accesos/auditoria",
  "/panel/cuenta",
] as const;
const WIDTHS = [320, 390, 768, 1440, 1920] as const;

for (const route of ROUTES)
  for (const width of WIDTHS)
    test(`no horizontal overflow on ${route} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await prepare(page);
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);
    });

test("no horizontal overflow on /ingresar at every reference width", async ({ browser }) => {
  // Anonymous page: the sign-in page redirects signed-in users away.
  const page = await newPage(browser);
  try {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/ingresar");
      await expect(page.locator("main")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);
    }
  } finally {
    await page.context().close();
  }
});

// Evidence for A-P1-1 (docs/verification/backoffice): the members list stacks at 390 px
// in both themes, and the page itself stays within the viewport.
for (const scheme of ["light", "dark"] as const)
  test(`members list reflows at 390 px, ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    await prepare(page);
    await page.goto("/panel/accesos");
    await expect(page.getByRole("group", { name: "Cuentas con acceso" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await axe(page);
    await page.screenshot({
      path: `${SHOTS}/mobile-access${scheme === "dark" ? "-dark" : ""}.png`,
      fullPage: true,
    });
  });
