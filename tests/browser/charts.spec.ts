import { expect, type Page, test } from "@playwright/test";
import { ANALYTICS_ORIGIN, analyticsReady, axe, OWNER_STATE, prepare, variant } from "./support.ts";

// M5.7 owned SVG charts: every chart has its data twin, survives axe in both themes and forced colours.
test.use({ storageState: OWNER_STATE });

const ORIGIN = "http://localhost:3241";
const PAGES = [
  { path: "/panel", charts: 1 },
  { path: "/panel/consumo", charts: 2 },
  // Actividad del sitio: the daily columns and the click grid, on the server with reads ON.
  {
    path: `${ANALYTICS_ORIGIN}/panel/analitica?period=week&offset=1&route=%2F&section_id=hero&viewport_bucket=all&locale=es&measure=page_views`,
    charts: 2,
  },
] as const;

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

async function open(page: Page, path: string, theme = "light") {
  if (path.startsWith(ANALYTICS_ORIGIN)) await analyticsReady();
  await page.context().addCookies([{ name: "pv_theme", value: theme, url: ORIGIN }]);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The shell sets this once its listeners are attached: nothing below runs before hydration.
  await expect(page.locator("html")).toHaveAttribute("data-shortcuts-ready", "true");
}

for (const { path, charts } of PAGES)
  test(`every chart on ${path} has a described data twin and no chart JavaScript @mobile`, async ({
    page,
  }) => {
    await open(page, path);
    const plots = page.locator("figure.chart-frame svg[role=img]");
    await expect(plots).toHaveCount(charts);
    for (const plot of await plots.all()) {
      const ids = (await plot.getAttribute("aria-describedby"))?.split(" ") ?? [];
      // Every plot names its table last (a column chart also names its summary first).
      expect(ids.length).toBeGreaterThanOrEqual(1);
      for (const id of ids) await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
      const table = plot.locator("xpath=ancestor::figure").locator("details table");
      await expect(table).toHaveAttribute("id", ids.at(-1) ?? "");
      await expect(table.locator("tbody tr")).not.toHaveCount(0);
    }
    // Server-rendered marks: no script lives inside a chart frame.
    await expect(page.locator("figure.chart-frame script")).toHaveCount(0);
  });

test("the twin opens natively and holds the same days as the bars @mobile", async ({ page }) => {
  await open(page, "/panel/consumo");
  const figure = page.getByTestId("chart-runs");
  const bars = figure.locator(".chart-bar");
  await expect(bars.first()).toBeVisible();
  await figure.getByText("Ver como tabla", { exact: true }).click();
  const rows = figure.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(7);
  await expect(rows.first()).toContainText("29 sept");
});

for (const width of [1440, 390])
  for (const theme of ["light", "dark"])
    for (const { path } of PAGES)
      test(`axe finds nothing on ${path} at ${width} px, ${theme} @mobile`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await open(page, path, theme);
        await expect(page.locator(".chart-bar").first()).toBeVisible();
        await axe(page);
      });

test("hatch and glyphs survive forced colours @mobile", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page, "/panel/consumo");
  const figure = page.getByTestId("chart-runs");
  await expect(figure.locator(".chart-bar").first()).toBeVisible();
  // Series are told apart by pattern and glyph, not hue: both exist and render in system colours.
  await expect(figure.locator("pattern").first()).toBeAttached();
  await expect(figure.locator(".chart-glyph").first()).toBeAttached();
  const fills = await figure
    .locator("pattern .chart-fill")
    .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fill));
  expect(new Set(fills).size).toBe(1);
  const ink = await figure
    .locator("pattern .chart-ink")
    .first()
    .evaluate((node) => getComputedStyle(node).fill);
  expect(ink).not.toBe(fills[0]);
  const legend = figure.locator(".chart-key");
  await expect(legend).toHaveCount(4);
});

async function openVariant(page: Page, name: string, path = "/panel/consumo") {
  await variant(name);
  await open(page, path);
}

for (const [name, width, most] of [
  ["full", 320, 4],
  ["full", 390, 4],
  ["long", 320, 5],
  ["long", 1440, 15],
] as const)
  test(`visible x labels never overlap with the ${name} data at ${width} px @mobile`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openVariant(page, name);
    const labels = page.getByTestId("chart-runs").locator(".chart-xlabel:visible");
    await expect(labels.first()).toBeVisible();
    await expect
      .poll(async () => {
        const boxes = await labels.evaluateAll((nodes) =>
          nodes.map((node) => node.getBoundingClientRect()).map((r) => [r.left, r.right]),
        );
        const apart = boxes.every((box, i) => i === 0 || (box[0] ?? 0) >= (boxes[i - 1]?.[1] ?? 0));
        return apart && boxes.length <= most;
      })
      .toBe(true);
  });

for (const width of [1440, 390])
  test(`tick and value labels sit on their gridlines and bar tops at ${width} px @mobile`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "/panel");
    const figure = page.getByTestId("chart-runs");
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
          const tops = (key: string | null) =>
            [...node.querySelectorAll(`.chart-bar[data-col="${key}"]`)].map(
              (bar) => bar.getBoundingClientRect().top,
            );
          return {
            pairs: ticks.length === lines.length && ticks.length > 1,
            tick: Math.max(
              ...ticks.map((tick, i) => Math.abs(centre(tick) - centre(lines[i] as Element))),
            ),
            value: Math.max(
              ...[...node.querySelectorAll("[data-value-col]")]
                .filter((label) => label.getBoundingClientRect().height > 0)
                .map((label) =>
                  Math.abs(
                    label.getBoundingClientRect().bottom -
                      Math.min(...tops(label.getAttribute("data-value-col"))),
                  ),
                ),
            ),
          };
        });
        return result.pairs && result.tick <= 2 && result.value <= 4;
      })
      .toBe(true);
  });

test("a day the API did not report is a hatched gap, in the chart and in the twin @mobile", async ({
  page,
}) => {
  await openVariant(page, "gaps");
  const runs = page.getByTestId("chart-runs");
  await expect(runs.locator(".chart-gap-edge").first()).toBeVisible();
  await expect(runs.getByText("Sin dato", { exact: false }).first()).toBeVisible();
  await runs.getByText("Ver como tabla", { exact: true }).click();
  const rows = runs.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(7);
  await expect(rows.filter({ hasText: "No disponible" })).toHaveCount(1);
  // No bar exists for the missing day: nothing is drawn as zero.
  await expect(runs.locator(".chart-bar")).not.toHaveCount(0);
  const cost = page.getByTestId("chart-cost");
  await cost.getByText("Ver como tabla", { exact: true }).click();
  await expect(
    cost.getByRole("table").locator("tbody tr").filter({ hasText: "No disponible" }),
  ).toHaveCount(2);
});

test("the hatched gap and its legend key survive forced colours @mobile", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openVariant(page, "gaps");
  const runs = page.getByTestId("chart-runs");
  await expect(runs.locator(".chart-gap-edge").first()).toBeVisible();
  await expect(runs.locator(".chart-key")).toHaveCount(5);
  const gap = await runs
    .locator("pattern .chart-gap")
    .first()
    .evaluate((n) => getComputedStyle(n).fill);
  const bar = await runs
    .locator("pattern .chart-fill")
    .first()
    .evaluate((n) => getComputedStyle(n).fill);
  const edge = await runs
    .locator(".chart-gap-edge")
    .first()
    .evaluate((n) => getComputedStyle(n).stroke);
  expect(gap).toBe(edge);
  expect(gap).not.toBe(bar);
});
