import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import {
  ANALYTICS_ORIGIN,
  analyticsHits,
  analyticsReady,
  analyticsVariant,
  axe,
  OWNER_STATE,
  prepare,
} from "./support.ts";

// M5.6 Actividad del sitio. Port 3241 keeps the OFF default (no private read); port 3242 is the
// same build with reads ON against the SYNTHETIC aggregates of the mock (variants below).
test.use({ storageState: OWNER_STATE });

const enabled = process.env.PRODUCT_ANALYTICS_READ_ENABLED === "true";
const PATH = "/panel/analitica";
// A past ISO week: seven UTC days, so the mock's data and its hatched gaps never depend on today.
const WEEK =
  "period=week&offset=1&route=%2F&section_id=hero&viewport_bucket=all&locale=es&measure=page_views";
const ALL =
  "period=week&offset=1&route=all&section_id=all&viewport_bucket=all&locale=es&measure=page_views";
const liveReportPath =
  "/panel/analitica?period=day&offset=0&route=%2F&section_id=hero&viewport_bucket=all&locale=es";

test.beforeEach(async ({ page }, testInfo) => {
  // Against a leased real API the mock variants do not exist: only the live test applies.
  test.skip(
    Boolean(process.env.LIVE_OPS_URL) && !testInfo.title.startsWith("real fixture"),
    "Mock variants need the mock ops server.",
  );
  await prepare(page);
});

async function open(page: Page, query = WEEK, theme = "light", origin = ANALYTICS_ORIGIN) {
  await analyticsReady();
  await page.context().addCookies([{ name: "pv_theme", value: theme, url: origin }]);
  await page.goto(`${origin}${PATH}?${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Actividad del sitio" })).toBeVisible();
  // The shell sets this once its listeners are attached: nothing below runs before hydration.
  await expect(page.locator("html")).toHaveAttribute("data-shortcuts-ready", "true");
}

test.describe("anonymous", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("analytics refuses an anonymous reader @mobile", async ({ page }) => {
    await page.goto(`${PATH}?${WEEK}`);
    await expect(page).toHaveURL(/\/ingresar/);
    await expect(page.getByRole("heading", { name: "Actividad del sitio" })).toHaveCount(0);
  });
});

test("analytics stays honestly disabled by default and makes no private read @mobile", async ({
  page,
}) => {
  test.skip(
    enabled,
    "Separate enabled fixture lease; this case verifies the default OFF configuration.",
  );
  const before = await analyticsHits();
  const response = await page.goto(`${PATH}?${WEEK}`);
  const note = page.getByTestId("analytics-disabled");
  await expect(note).toContainText("desactivada");
  await expect(note).toContainText("no se lee ningún dato privado");
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByTestId("filter-bar")).toHaveCount(0);
  await expect(page.locator("main [data-marker]")).toHaveCount(0);
  await expect(page.getByTestId("classification")).toHaveAttribute("data-kind", "unknown");
  expect(response?.headers()["cache-control"]).toContain("no-store");
  expect(await analyticsHits()).toBe(before);
});

test("a synthetic report shows the trio, one marker, the coverage note and every section @mobile", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Actividad del sitio · prueba local",
  );
  const badge = page.getByTestId("classification");
  await expect(badge).toHaveAttribute("data-kind", "synthetic");
  await expect(badge).toHaveText("Datos de prueba (sintéticos)");
  await expect(page.getByTestId("metric-page_views")).toContainText("Visitas de página");
  await expect(page.getByTestId("metric-page_views")).toContainText("26");
  await expect(page.getByTestId("metric-section_views")).toContainText("Vistas de sección");
  await expect(page.getByTestId("metric-section_views")).toContainText("52");
  await expect(page.getByTestId("metric-public_clicks")).toContainText("Clics públicos");
  await expect(page.getByTestId("metric-public_clicks")).toContainText("31");
  await expect(page.getByTestId("coverage-note")).toHaveText(
    "Solo eventos recibidos; no son personas, pedidos ni conversión",
  );
  // Exactly one gold marker, on the first figure; the shell owns the only polite announcer.
  await expect(page.locator("[data-marker]")).toHaveCount(1);
  await expect(page.getByTestId("metric-page_views").locator("[data-marker]")).toHaveText("26");
  await expect(page.locator('main [role="status"]')).toHaveCount(0);
  // Countries: a table with an inline bar and a share; the disabled collection is stated.
  const countries = page.getByTestId("countries");
  await expect(countries.locator("tbody tr")).toHaveCount(4);
  await expect(countries.locator("tbody tr").first()).toContainText("Argentina (AR)");
  await expect(countries.locator("tbody tr").last()).toContainText("Grupos reservados");
  await expect(countries.locator("svg[aria-hidden=true]")).toHaveCount(4);
  await expect(page.getByText("país desactivado", { exact: false })).toBeVisible();
});

test("the daily chart hatches the days without a row and its twin says so @mobile", async ({
  page,
}) => {
  await open(page);
  const chart = page.getByTestId("chart-daily");
  await expect(chart.locator(".chart-bar")).toHaveCount(5);
  await expect(chart.locator("svg.chart-plot .chart-gap-edge")).toHaveCount(2);
  await expect(chart.getByText("Sin eventos recibidos", { exact: true }).first()).toBeVisible();
  await chart.getByText("Ver como tabla", { exact: true }).click();
  const rows = chart.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(7);
  await expect(rows.filter({ hasText: "Sin eventos recibidos" })).toHaveCount(2);
  // Choosing another measure is a link: the chart title and the twin follow it.
  await page
    .getByRole("navigation", { name: "Medida" })
    .getByRole("link", { name: "Clics públicos" })
    .click();
  await expect(page).toHaveURL((url) => url.searchParams.get("measure") === "public_clicks");
  await expect(page.getByTestId("chart-daily")).toContainText("Clics públicos por día");
});

test("the grid numbers only published cells and never draws withheld ones as values @mobile", async ({
  page,
}) => {
  await open(page);
  const grid = page.getByRole("region", { name: "Cuadrícula agregada de clics" });
  await expect(grid.locator("figure.chart-frame")).toBeVisible();
  await expect(grid.locator(".chart-heat-text")).toHaveCount(2);
  await expect(grid.getByText("Reservado: valor no publicado")).toBeVisible();
  await expect(grid).toContainText("menos de 3 por celda: no se muestran ni se cuentan aquí");
  await expect(grid).toContainText("Clics visibles: 29 · Reservados: menos de 3 por celda");
  await expect(grid).not.toContainText("Reservados: 2");
  await grid.getByText("Ver como tabla", { exact: true }).click();
  await expect(grid.getByRole("table").locator("tbody tr")).toHaveCount(2);
});

test("a grid with only withheld clicks shows words, not cells @mobile", async ({ page }) => {
  await analyticsVariant("withheld");
  await open(page);
  const grid = page.getByRole("region", { name: "Cuadrícula agregada de clics" });
  await expect(grid).toContainText("Hay clics, pero ninguna celda llega a 3");
  await expect(grid.locator("figure")).toHaveCount(0);
  await expect(grid.locator(".chart-heat-text")).toHaveCount(0);
});

test("a selection without a section asks for one instead of inventing a grid @mobile", async ({
  page,
}) => {
  await open(page, ALL);
  await expect(page.getByRole("region", { name: "Cuadrícula agregada de clics" })).toContainText(
    "Elige una página y una sección",
  );
  await expect(
    page.getByRole("region", { name: "Cuadrícula agregada de clics" }).locator("figure"),
  ).toHaveCount(0);
  await expect(page.getByTestId("chart-daily")).toBeVisible();
});

test("an empty report is words, not zeros @mobile", async ({ page }) => {
  await analyticsVariant("empty");
  await open(page);
  for (const id of ["page_views", "section_views", "public_clicks"])
    await expect(page.getByTestId(`metric-${id}`)).toContainText("Sin eventos");
  await expect(page.locator("[data-marker]")).toHaveCount(0);
  await expect(page.getByText("No hay eventos recibidos para esta selección")).toBeVisible();
  await expect(page.getByTestId("chart-daily")).toHaveCount(0);
  await expect(page.getByTestId("countries-empty")).toBeVisible();
  await expect(page.getByRole("region", { name: "Cuadrícula agregada de clics" })).toContainText(
    "No se recibieron clics",
  );
  await expect(page.getByRole("table")).toHaveCount(0);
});

for (const name of ["down", "invalid"])
  test(`a failed or invalid read is an alert with the filters kept (${name}) @mobile`, async ({
    page,
  }) => {
    await analyticsVariant(name);
    await open(page);
    const alert = page.getByTestId("analytics-unavailable");
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(alert).toContainText("No se pudo leer la actividad");
    await expect(alert).toContainText("no se muestran ceros");
    await expect(page.getByTestId("classification")).toHaveAttribute("data-kind", "unknown");
    await expect(page.getByTestId("filter-bar")).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.locator("[data-marker]")).toHaveCount(0);
  });

test("production-class data is labelled as the API classifies it @mobile", async ({ page }) => {
  await analyticsVariant("production");
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Actividad del sitio · producción",
  );
  const badge = page.getByTestId("classification");
  await expect(badge).toHaveAttribute("data-kind", "production");
  await expect(badge).toHaveText("Clasificados como producción por la API");
  await expect(page.getByText("cabecera de proxy confiable", { exact: false })).toBeVisible();
});

test("unknown address values are ignored and the defaults are chosen @mobile", async ({ page }) => {
  await open(page, "period=year&offset=9&route=%2Fnope&section_id=zzz&measure=x&other=1");
  const period = page.getByRole("navigation", { name: "Período (UTC)" });
  await expect(period.getByRole("link", { name: "Mes", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
  const interval = page.getByRole("navigation", { name: "Intervalo" });
  await expect(interval.getByRole("link", { name: "Actual, parcial" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page.getByTestId("classification")).toHaveAttribute("data-kind", "synthetic");
});

test("choosing a page resets a section it does not have @mobile", async ({ page }) => {
  await open(page, "period=week&offset=1&route=%2F&section_id=leer&viewport_bucket=all&locale=es");
  await page
    .getByRole("navigation", { name: "Página" })
    .getByRole("link", { name: "Grafismo Fonético" })
    .click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("route") === "/grafismo-fonetico/" &&
      url.searchParams.get("section_id") === "all",
  );
  await expect(
    page.getByRole("navigation", { name: "Sección" }).getByRole("link", { name: "Método" }),
  ).toBeVisible();
});

test("the range and the filters work from the keyboard @mobile", async ({ page }) => {
  await open(page);
  const period = page.getByRole("navigation", { name: "Período (UTC)" });
  await period.getByRole("link", { name: "Día", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(period.getByRole("link", { name: "Semana (lunes)" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL((url) => url.searchParams.get("period") === "week");
  await expect(
    page
      .getByRole("navigation", { name: "Período (UTC)" })
      .getByRole("link", { name: "Semana (lunes)" }),
  ).toHaveAttribute("aria-current", "true");
  // Tab order walks the interval group next, then the page filters; focus stays visible.
  await page
    .getByRole("navigation", { name: "Intervalo" })
    .getByRole("link", { name: "Actual, parcial" })
    .focus();
  await page.keyboard.press("Tab");
  const previous = page
    .getByRole("navigation", { name: "Intervalo" })
    .getByRole("link", { name: "Anterior", exact: true });
  await expect(previous).toBeFocused();
  expect(await previous.evaluate((node) => getComputedStyle(node).outlineStyle)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL((url) => url.searchParams.get("offset") === "1");
  await expect(page.getByText("Intervalo calendario anterior.")).toBeVisible();
});

for (const width of [1440, 390])
  test(`daily chart ticks sit on their gridlines at ${width} px @mobile`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const figure = page.getByTestId("chart-daily");
    await expect(figure.locator(".chart-bar").first()).toBeVisible();
    await expect
      .poll(async () => {
        const result = await figure.evaluate((node) => {
          const lines = [...node.querySelectorAll("svg line.chart-grid, svg line.chart-axis")];
          const ticks = [...node.querySelectorAll(".chart-tick")];
          const centre = (el: Element) => {
            const r = el.getBoundingClientRect();
            return r.top + r.height / 2;
          };
          return {
            pairs: ticks.length === lines.length && ticks.length > 1,
            tick: Math.max(
              ...ticks.map((tick, i) => Math.abs(centre(tick) - centre(lines[i] as Element))),
            ),
          };
        });
        return result.pairs && result.tick <= 2;
      })
      .toBe(true);
  });

for (const width of [320, 390, 768, 1440])
  test(`the report and its filter bar do not overflow at ${width} px @mobile`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await expect(page.getByTestId("chart-daily").locator(".chart-bar").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const bar = document.querySelector('[data-testid="filter-bar"]');
          return {
            page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
            bar: bar ? bar.scrollWidth <= bar.clientWidth : false,
          };
        }),
      )
      .toEqual({ page: true, bar: true });
  });

test("forced colours keep the chips, the hatch, the grid and the table twin readable @mobile", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page);
  const chart = page.getByTestId("chart-daily");
  await expect(chart.locator(".chart-bar").first()).toBeVisible();
  await expect(chart.locator(".chart-gap-edge").first()).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Cuadrícula agregada de clics" })
      .locator(".chart-heat")
      .first(),
  ).toBeVisible();
  // The current chip differs by a thicker border (and a check), not by hue alone.
  const widths = await page
    .getByRole("navigation", { name: "Período (UTC)" })
    .getByRole("link")
    .evaluateAll((links) =>
      links.map((link) => [
        link.getAttribute("aria-current") === "true",
        Number.parseFloat(getComputedStyle(link).borderTopWidth),
      ]),
    );
  const current = widths.find(([isCurrent]) => isCurrent)?.[1] ?? 0;
  const others = widths.filter(([isCurrent]) => !isCurrent).map(([, width]) => width as number);
  expect(current).toBeGreaterThan(Math.max(...others));
  // High contrast reads the table first: the twin shows without opening it.
  const supported = await page.evaluate(() => CSS.supports("selector(::details-content)"));
  test.skip(
    !supported,
    "This browser has no ::details-content; the native disclosure still works.",
  );
  await expect(chart.getByRole("table")).toBeVisible();
});

for (const width of [1440, 390])
  for (const theme of ["light", "dark"])
    test(`axe finds nothing on the report at ${width} px, ${theme} @mobile`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, WEEK, theme);
      await expect(page.getByTestId("chart-daily").locator(".chart-bar").first()).toBeVisible();
      await axe(page);
    });

for (const theme of ["light", "dark"]) {
  for (const state of ["empty", "withheld", "down", "production"])
    test(`axe finds nothing in the ${state} state at 390 px, ${theme} @mobile`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 900 });
      await analyticsVariant(state);
      await open(page, WEEK, theme);
      await axe(page);
    });
  test(`axe finds nothing in the disabled state at 390 px, ${theme} @mobile`, async ({ page }) => {
    test.skip(enabled, "Needs the default OFF configuration.");
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, WEEK, theme, "http://localhost:3241");
    await expect(page.getByTestId("analytics-disabled")).toBeVisible();
    await axe(page);
  });
}

test("real fixture API aggregates render accessible counts and filters @mobile", async ({
  page,
}) => {
  test.skip(
    !enabled || !process.env.LIVE_OPS_URL,
    "Requires an explicitly leased real fixture API/PG and opt-in harness dataset; mock ops is insufficient.",
  );
  await page.goto(liveReportPath);
  await expect(
    page.getByRole("heading", { name: "Actividad del sitio · prueba local" }),
  ).toBeVisible();
  await expect(page.getByText("Datos sintéticos.", { exact: false })).toBeVisible();
  await expect(page.locator("table")).toHaveCount(3);
  await expect(page.getByRole("region", { name: "Eventos por grupo de país" })).toContainText("9");
  await page
    .getByRole("navigation", { name: "Página" })
    .getByRole("link", { name: "Grafismo Fonético" })
    .click();
  await expect(page).toHaveURL((url) => url.searchParams.get("section_id") === "all");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((row) => row.id)).toEqual([]);
});
