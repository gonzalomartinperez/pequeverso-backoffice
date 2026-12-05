import { expect, type Page, test } from "@playwright/test";
import { axe, OWNER_STATE, prepare } from "./support.ts";

// M5.7 owned SVG charts: every chart has its data twin, survives axe in both themes and forced colours.
test.use({ storageState: OWNER_STATE });

const ORIGIN = "http://localhost:3241";
const PAGES = [
  { path: "/panel", charts: 1 },
  { path: "/panel/consumo", charts: 2 },
] as const;

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

async function open(page: Page, path: string, theme = "light") {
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
      expect(ids).toHaveLength(2);
      for (const id of ids) await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
      const table = plot.locator("xpath=ancestor::figure").locator("details table");
      await expect(table).toHaveAttribute("id", ids[1] ?? "");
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

for (const width of [320, 390])
  test(`visible x labels never overlap at ${width} px @mobile`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "/panel/consumo");
    const labels = page.getByTestId("chart-runs").locator(".chart-xlabel:visible");
    await expect(labels.first()).toBeVisible();
    await expect
      .poll(async () => {
        const boxes = await labels.evaluateAll((nodes) =>
          nodes.map((node) => node.getBoundingClientRect()).map((r) => [r.left, r.right]),
        );
        return boxes.every((box, i) => i === 0 || (box[0] ?? 0) >= (boxes[i - 1]?.[1] ?? 0));
      })
      .toBe(true);
  });
