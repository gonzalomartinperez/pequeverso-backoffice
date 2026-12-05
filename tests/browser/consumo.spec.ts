import { expect, type Page, test } from "@playwright/test";
import { axe, OWNER_STATE, prepare, SHOTS, variant } from "./support.ts";

// M5.4 Consumo: key line with the single marker, la regla, el libro, window tabs, projection.
test.use({ storageState: OWNER_STATE });

const ORIGIN = "http://localhost:3241";

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

async function open(page: Page, name = "full", theme = "light") {
  await variant(name);
  await page.context().addCookies([{ name: "pv_theme", value: theme, url: ORIGIN }]);
  await page.goto("/panel/consumo");
  await expect(page.getByRole("heading", { level: 1, name: "Consumo" })).toBeVisible();
  // The shell sets this once its listeners are attached: nothing below runs before hydration.
  await expect(page.locator("html")).toHaveAttribute("data-shortcuts-ready", "true");
}

test("answers how much is left, with the single gold marker on the key line", async ({ page }) => {
  await open(page);
  const line = page.getByTestId("key-line");
  await expect(line).toContainText("Te quedan US$ 8,56 antes del corte de seguridad");
  await expect(page.locator("[data-marker]")).toHaveCount(1);
  await expect(line.locator("[data-marker]")).toHaveText("US$ 8,56");
  // The fixture budget is a past month: the line says which one instead of implying "this month".
  await expect(line).toContainText("(presupuesto de 2026-10)");
  // The shell owns the only polite announcer; the page adds none.
  await expect(page.locator('main [role="status"]')).toHaveCount(0);
});

test("la regla draws the three segments, the ticks and a text twin", async ({ page }) => {
  await open(page);
  const rule = page.getByTestId("rule");
  // The sentence is the twin; the SVG is decoration, so the percentage is announced once.
  await expect(rule.getByTestId("rule-percent")).toContainText(
    /Comprometido 4,4 % del límite mensual\. Con uso informado: US\$ 0,4123, Estimado: US\$ 0,0180, Pendiente: US\$ 0,0054/,
  );
  await expect(rule.getByRole("img")).toHaveCount(0);
  await expect(rule).toContainText("Marcas: 50 %, 80 %, Corte de seguridad (90 %), Límite (100 %)");
  await expect(rule.locator("svg[aria-hidden=true] rect")).not.toHaveCount(0);
});

test("el libro lists the six rows with the UTC day stated and the double-ruled total", async ({
  page,
}) => {
  await open(page);
  const ledger = page.getByTestId("ledger");
  await expect(ledger.getByRole("columnheader", { name: "Mes (2026-10)" })).toBeVisible();
  await expect(ledger.getByRole("columnheader", { name: "Día (UTC 2026-10-05)" })).toBeVisible();
  for (const [id, month, day] of [
    ["settled", "US$ 0,4123", "US$ 0,0612"],
    ["estimated", "US$ 0,0180", "US$ 0,0000"],
    ["pending", "US$ 0,0054", "US$ 0,0054"],
    ["limit", "US$ 10,00", "US$ 1,00"],
    ["cutoff", "US$ 9,00", /No informado por la API/],
    ["remaining", "US$ 8,56", /No informado por la API/],
  ] as const) {
    await expect(ledger.getByTestId(`ledger-${id}`).getByRole("cell")).toHaveText([month, day]);
  }
  await expect(ledger.getByRole("table")).toContainText(
    "Importes calculados con el uso informado y las tarifas versionadas, no la factura del proveedor.",
  );
  await expect(ledger).not.toContainText("Hoy (");
  // The pricing revision lives in a disclosure, closed until opened.
  const pricing = ledger.getByTestId("pricing");
  await expect(pricing).not.toHaveAttribute("open", "");
  await pricing.getByText("Tarifas y estados del gasto").click();
  await expect(pricing).toContainText("«fixture-rates»");
});

test("the window tabs switch between 24 h and 30 días with the facts of each", async ({ page }) => {
  await open(page);
  const tabs = page.getByTestId("windows").locator('[data-slot="tabs"]');
  await expect(tabs).toHaveAttribute("data-ready", "true");
  await expect(tabs.getByRole("tab", { name: "24 h" })).toHaveAttribute("aria-selected", "true");
  const day = page.getByTestId("window-24");
  await expect(day).toBeVisible();
  await expect(day.getByText("budget_exhausted")).toBeVisible();
  await expect(day.getByText("p50 1,8 s · p95 4,2 s")).toBeVisible();
  await tabs.getByRole("tab", { name: "24 h" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { name: "30 días" })).toHaveAttribute("aria-selected", "true");
  const month = page.getByTestId("window-720");
  await expect(month).toBeVisible();
  await expect(month.getByText("371").first()).toBeVisible();
  await expect(day).toBeHidden();
});

test("the daily chart keeps its table twin and the projection stays out of an old budget month", async ({
  page,
}) => {
  await open(page);
  await expect(
    page.getByTestId("chart-cost").locator(".recharts-bar-rectangle").first(),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Actividad diaria en tabla" }).getByRole("row"),
  ).toHaveCount(8);
  // The fixture's budget month is historical: a projection would mix months, so none is shown.
  await expect(page.getByTestId("projection")).toHaveCount(0);
});

test("the projection is labelled as an estimate once seven daily points exist", async ({
  page,
}) => {
  await open(page, "current");
  const projection = page.getByTestId("projection");
  await expect(projection).toContainText("Estimación");
  await expect(projection).toContainText(
    /Al ritmo de los últimos 7 días llegarías a unos US\$ [\d.,]+ este mes/,
  );
  await expect(projection).toContainText("No es una factura ni un compromiso");
});

test("a budget of the current month is not qualified", async ({ page }) => {
  await open(page, "current");
  await expect(page.getByTestId("key-line")).toContainText(
    "Te quedan US$ 8,56 antes del corte de seguridad",
  );
  await expect(page.getByTestId("key-line")).not.toContainText("presupuesto de");
});

for (const width of [320, 390] as const)
  test(`tick labels of la regla never overlap at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const boxes = () =>
      page.evaluate(() => {
        const rects = [
          ...document.querySelectorAll('[data-testid="rule"] [aria-hidden="true"] > span'),
        ].map((node) => node.getBoundingClientRect());
        let overlaps = 0;
        for (let i = 0; i < rects.length; i++)
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            if (
              a &&
              b &&
              a.left < b.right &&
              b.left < a.right &&
              a.top < b.bottom &&
              b.top < a.bottom
            )
              overlaps++;
          }
        return { labels: rects.length, overlaps };
      });
    await expect.poll(boxes).toEqual({ labels: 4, overlaps: 0 });
  });

test("a single daily reading shows no projection and no trend", async ({ page }) => {
  await open(page, "single");
  await expect(page.getByTestId("projection")).toHaveCount(0);
  await expect(page.getByText("Hay una sola lectura diaria")).toBeVisible();
});

test("past the limit the key line says the cutoff was reached and the bar is full", async ({
  page,
}) => {
  await open(page, "budget-over");
  await expect(page.getByTestId("key-line")).toContainText("Se alcanzó el corte de seguridad");
  await expect(page.locator("[data-marker]")).toHaveCount(0);
  await expect(page.getByTestId("rule")).toContainText("supera el límite");
  await expect(page.getByTestId("rule-percent")).toContainText("107 %");
  // Nothing past the end of the bar is dropped from the words.
  await expect(page.getByTestId("rule-percent")).toContainText(
    "Estimado: US$ 0,1000, Pendiente: US$ 0,2000",
  );
  await expect(page.getByTestId("rule")).toContainText("Con uso informado: US$ 10,40");
  await expect(page.getByTestId("key-line")).toContainText("(presupuesto de 2026-10)");
});

test("screenshots for the design review", async ({ page }, info) => {
  test.skip(info.project.name !== "chromium", "one browser is enough for the evidence");
  for (const [file, theme, width] of [
    ["desktop-consumo", "light", 1440],
    ["desktop-consumo-dark", "dark", 1440],
    ["mobile-consumo", "light", 390],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "current", theme);
    await expect(
      page.getByTestId("chart-cost").locator(".recharts-bar-rectangle").first(),
    ).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
  }
});

test("a zero limit hides the percentage and says why", async ({ page }) => {
  await open(page, "budget-zero");
  const rule = page.getByTestId("rule");
  await expect(rule.getByTestId("rule-empty")).toContainText("límite mensual informado es cero");
  await expect(rule).not.toContainText("%");
  await expect(rule.locator("svg")).toHaveCount(0);
});

test("without a budget every part says not available instead of showing zero", async ({ page }) => {
  await open(page, "missing");
  await expect(page.getByTestId("key-line")).toContainText("No disponible");
  await expect(page.getByTestId("rule-empty")).toContainText("No disponible");
  await expect(page.getByTestId("ledger")).toContainText("No disponible");
  await expect(page.getByTestId("windows")).toContainText("No disponible");
  await expect(page.locator("[data-marker]")).toHaveCount(0);
  await expect(page.getByTestId("ledger").getByRole("table")).toHaveCount(0);
});

test("an unreadable API shows the alert and no figures", async ({ page }) => {
  await variant("down");
  await page.goto("/panel/consumo");
  await expect(
    page.getByRole("alert").filter({ hasText: "Métricas no disponibles" }),
  ).toBeVisible();
  await expect(page.getByTestId("ledger")).toHaveCount(0);
  await axe(page);
});

const STATES = ["full", "current", "single", "missing", "budget-over", "budget-zero"] as const;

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
    await open(page, "current");
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);
  });
