import { expect, type Page, test } from "@playwright/test";
import { axe, OWNER_STATE, prepare, SHOTS, variant } from "./support.ts";

// M5.4 Catalogo: expiry marker, stale and error as distinct states, ficha and timeline.
test.use({ storageState: OWNER_STATE });

const ORIGIN = "http://localhost:3241";

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

async function open(page: Page, name = "full", theme = "light") {
  await variant(name);
  await page.context().addCookies([{ name: "pv_theme", value: theme, url: ORIGIN }]);
  await page.goto("/panel/catalogo");
  await expect(page.getByRole("heading", { level: 1, name: "Catálogo" })).toBeVisible();
  // The shell sets this once its listeners are attached: nothing below runs before hydration.
  await expect(page.locator("html")).toHaveAttribute("data-shortcuts-ready", "true");
}

test("states when prices expire, with the single gold marker and the synthetic badge", async ({
  page,
}) => {
  await open(page, "catalog-aged");
  const line = page.getByTestId("key-line");
  await expect(line).toContainText(/Los precios caducan en 5 d [45] h/);
  await expect(page.locator("[data-marker]")).toHaveCount(1);
  await expect(line.locator("[data-marker]")).toHaveText(/5 d [45] h/);
  await expect(line).toContainText("Datos de prueba");
  await expect(page.locator('main [role="status"]')).toHaveCount(0);
  // The shell owns the only polite announcer: the page adds no live region.
  await expect(page.locator("main [aria-live]")).toHaveCount(0);
  await expect(page.getByTestId("notice-stale")).toHaveCount(0);
  await expect(page.getByTestId("notice-syncFailed")).toHaveCount(0);
});

test("the ficha lists the ten rows, shortens the hash and names the missing error", async ({
  page,
}) => {
  await open(page);
  const ficha = page.getByTestId("ficha");
  // No pattern building: the ten terms, in order, compared as plain text.
  await expect(ficha.getByRole("term")).toHaveText([
    "Estado",
    "Origen",
    "Revisión",
    "Huella (sha256)",
    "Verificado",
    "Activado",
    "Último intento",
    "Último error",
    "Productos",
    "Documentos",
  ]);
  await expect(
    ficha.getByRole("definition").filter({ hasText: "Ninguno registrado" }),
  ).toBeVisible();
  await expect(ficha).toContainText("Solo el estado del catálogo");
  await expect(ficha.getByRole("button", { name: "Copiar Revisión" })).toBeVisible();
  await expect(ficha.getByRole("button", { name: "Copiar Huella (sha256)" })).toBeVisible();
});

/** Both copy buttons have attached their handlers: no click before this is lost. */
async function copyReady(page: Page) {
  await expect(page.getByTestId("ficha").locator("[data-ready=true]")).toHaveCount(2);
}

test("copy reports what the clipboard really answered", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard permissions are only grantable in chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
  await open(page);
  await copyReady(page);
  await page.getByTestId("ficha").getByRole("button", { name: "Copiar Revisión" }).click();
  await expect(page.getByTestId("ficha").getByText("Copiado")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("ae6d237877c2");
});

test("a second copy restarts the four second message", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard permissions are only grantable in chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
  // The fake clock is in place before the page loads; time only moves through runFor below.
  await page.clock.install();
  await open(page);
  await copyReady(page);
  const ficha = page.getByTestId("ficha");
  const root = ficha.locator("[data-ready=true]").first();
  const button = root.getByRole("button", { name: "Copiar Revisión" });
  const message = root.getByText("Copiado");
  await button.click();
  // `data-armed` is written by the effect that starts the 4 s timer: the clock may move after it.
  await expect(root).toHaveAttribute("data-armed", "1");
  await expect(message).toBeVisible();
  await page.clock.runFor(3000);
  await button.click();
  await expect(root).toHaveAttribute("data-armed", "2");
  await page.clock.runFor(3000);
  // Six seconds after the first click, three after the second: still shown.
  await expect(message).toBeVisible();
  await page.clock.runFor(1500);
  await expect(message).toBeHidden();
});

test("copy failure is said out loud", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("no")) },
      configurable: true,
    });
  });
  await open(page);
  await copyReady(page);
  await page.getByTestId("ficha").getByRole("button", { name: "Copiar Revisión" }).click();
  await expect(page.getByTestId("ficha").getByText("No se pudo copiar")).toBeVisible();
});

test("the timeline has one lane per event and a text twin", async ({ page }) => {
  await open(page);
  const timeline = page.getByTestId("timeline");
  await expect(timeline.getByRole("img")).toHaveAttribute(
    "aria-label",
    /^Línea de tiempo del catálogo: Generado: .*Verificado: .*Activado: .*Último intento: /,
  );
  await expect(timeline.getByRole("listitem")).toHaveCount(4);
  await expect(timeline).toContainText("La línea de puntos marca el momento de esta lectura");
});

test("stale prices and a failed sync are two different states", async ({ page }) => {
  await open(page, "catalog-stale");
  await expect(page.getByTestId("notice-stale")).toContainText("Los precios están vencidos");
  await expect(page.getByTestId("notice-syncFailed")).toHaveCount(0);
  await expect(page.getByTestId("key-line")).toContainText(
    /Los precios están sin verificar|Los precios figuran sin verificar|caducaron hace/,
  );
  // The marker highlights a countdown; a past or unverified state has none.
  await expect(page.locator("[data-marker]")).toHaveCount(0);
  await open(page, "catalog-error");
  await expect(page.getByTestId("notice-syncFailed")).toContainText("HTTPStatusError");
  await expect(page.getByTestId("notice-stale")).toHaveCount(0);
  await expect(
    page.getByTestId("ficha").getByRole("definition").filter({ hasText: "HTTPStatusError" }),
  ).toBeVisible();
});

test("an elapsed price window is stale even when the API still says verified", async ({ page }) => {
  await open(page, "catalog-elapsed");
  await expect(page.getByTestId("notice-stale")).toContainText("Los precios están vencidos");
  await expect(page.getByTestId("key-line")).toContainText(/Los precios caducaron hace \d+ d/);
  await expect(page.locator("[data-marker]")).toHaveCount(0);
});

test("a missing catalogue is its own state and shows no marker", async ({ page }) => {
  await open(page, "missing");
  await expect(page.getByTestId("notice-missing")).toContainText("El catálogo no está disponible");
  await expect(page.getByTestId("notice-missing")).toContainText("HTTPStatusError");
  await expect(page.getByTestId("key-line")).toContainText("No disponible");
  await expect(page.getByTestId("key-line")).not.toContainText("caducan");
  await expect(page.locator("[data-marker]")).toHaveCount(0);
  await expect(
    page.getByTestId("ficha").getByRole("definition").filter({ hasText: "Sin catálogo válido" }),
  ).toBeVisible();
  await expect(page.getByTestId("timeline")).toContainText("Sin fecha");
});

test("an unreadable API shows the alert and no ficha", async ({ page }) => {
  await variant("down");
  await page.goto("/panel/catalogo");
  await expect(
    page.getByRole("alert").filter({ hasText: "Métricas no disponibles" }),
  ).toBeVisible();
  await expect(page.getByTestId("ficha")).toHaveCount(0);
  await axe(page);
});

test("screenshots for the design review", async ({ page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser is enough for the evidence");
  for (const [file, theme, width] of [
    ["desktop-catalogo", "light", 1440],
    ["desktop-catalogo-dark", "dark", 1440],
    ["mobile-catalogo", "light", 390],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "catalog-error", theme);
    await expect(page.getByTestId("timeline")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
  }
});

const STATES = ["full", "catalog-aged", "catalog-stale", "catalog-error", "missing"] as const;

for (const name of STATES)
  for (const [width, theme] of [
    [1440, "light"],
    [390, "dark"],
  ] as const)
    test(`axe finds nothing and nothing overflows: ${name}, ${theme}, ${width} px${width === 390 ? " @mobile" : ""}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, name, theme);
      await axe(page);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);
    });

for (const [width, theme] of [
  [1440, "dark"],
  [390, "light"],
] as const)
  test(`axe on the full state: ${theme}, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "full", theme);
    await axe(page);
  });

for (const width of [320, 768] as const)
  test(`no overflow with the busiest state at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "catalog-error");
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);
  });
