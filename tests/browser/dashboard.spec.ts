import { expect, type Page, test } from "@playwright/test";
import { axe, cspViolations, OWNER_STATE, openPanel, prepare, SHOTS, variant } from "./support.ts";

// Signed in once by auth.setup.ts through the fake IdP; no per-test OAuth round trip.
test.use({ storageState: OWNER_STATE });

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

// Percentile jargon may live only inside a closed-by-default <details>.
const JARGON = /\bp50\b|\bp95\b|\bTTFT\b/i;

/** Rendered text of the main region with every <details> body removed (its <summary> stays). */
async function outsideDisclosures(page: Page): Promise<string> {
  return page.locator("main").evaluate((main) => {
    const clone = main.cloneNode(true) as HTMLElement;
    for (const details of clone.querySelectorAll("details"))
      for (const child of [...details.children]) if (child.tagName !== "SUMMARY") child.remove();
    return clone.textContent ?? "";
  });
}

test("Consumo keeps p50/p95/TTFT behind a disclosure that still holds the values @mobile", async ({
  page,
}) => {
  await variant("full");
  await page.goto("/panel/consumo");
  await expect(page.getByRole("heading", { level: 1, name: "Consumo" })).toBeVisible();
  const day = page.getByTestId("window-24");
  await expect(day).toBeVisible();
  await expect(day.getByText("1,8 s / 4,2 s")).toBeVisible();
  expect(await outsideDisclosures(page)).not.toMatch(JARGON);
  const technical = day.locator("details");
  await expect(technical).not.toHaveAttribute("open");
  // Closed: the jargon exists in the DOM but is not shown.
  await expect(technical.getByText("p50 1,8 s · p95 4,2 s")).toBeHidden();
  await technical.getByText("Detalle técnico (percentiles)").click();
  await expect(technical).toHaveAttribute("open", "");
  await expect(technical.getByText("Primer texto (TTFT)")).toBeVisible();
  await expect(technical.getByText("p50 1,8 s · p95 4,2 s")).toBeVisible();
});

test("the Consumo disclosure opens and closes from the keyboard", async ({ page }) => {
  await variant("full");
  await page.goto("/panel/consumo");
  await expect(page.getByTestId("window-24")).toBeVisible();
  const technical = page.getByTestId("window-24").locator("details");
  const summary = technical.locator("summary");
  await summary.focus();
  await expect(summary).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(technical).toHaveAttribute("open", "");
  await expect(technical.getByText("p50 1,8 s · p95 4,2 s")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(technical).not.toHaveAttribute("open");
  await expect(technical.getByText("p50 1,8 s · p95 4,2 s")).toBeHidden();
});

test("Resumen answers the three questions with labelled synthetic data @mobile", async ({
  page,
}, info) => {
  await openPanel(page);
  await expect(page.getByRole("heading", { level: 1, name: "Resumen" })).toBeVisible();
  await expect(page.getByTestId("synthetic-banner")).toContainText(
    "Datos sintéticos, no son telemetría de producción",
  );
  // Stamp and sentence come from one verdict and the stamp keeps the uptime caveat as its title.
  const stamp = page.getByTestId("stamp");
  await expect(stamp).toHaveAttribute("data-status", "ok");
  await expect(stamp).toHaveAttribute(
    "title",
    "Estado declarado por la API en esta lectura, no un historial de uptime",
  );
  await expect(stamp.getByRole("img", { name: "Sello de estado: Todo en orden" })).toBeVisible();
  await expect(page.getByTestId("sentence")).toContainText("Hoy el asistente puede responder.");
  await expect(page.getByTestId("sentence")).toContainText(
    "completó 52 de 58 respuestas y te quedan US$ 8,56 de US$ 10,00 este mes",
  );
  const kpis = page.getByRole("list", { name: "Indicadores de las últimas 24 horas" });
  await expect(kpis.getByRole("listitem")).toHaveCount(4);
  await expect(page.getByTestId("kpi-completed")).toContainText("52");
  await expect(page.getByTestId("kpi-budget")).toContainText("US$ 8,56");
  await expect(page.getByTestId("kpi-failures")).toContainText("2");
  await expect(page.getByTestId("kpi-firstText")).toContainText("Primer texto típico");
  expect(await outsideDisclosures(page)).not.toMatch(JARGON);
  // Exactly one gold marker per page, on the remaining budget.
  await expect(page.locator("[data-marker]")).toHaveCount(1);
  await expect(page.getByTestId("kpi-budget").locator("[data-marker]")).toHaveText("US$ 8,56");
  // p95 sits behind the disclosure.
  const meaning = page.getByTestId("kpi-firstText").locator("details");
  await expect(meaning).not.toHaveAttribute("open");
  await expect(meaning.getByText(/Casi siempre antes de/)).toBeHidden();
  await meaning.getByText("¿Qué significa?").click();
  await expect(meaning.getByText(/Casi siempre antes de/)).toBeVisible();
  // "Para revisar": deep link to the filtered runs and the synthetic notice.
  const review = page.getByTestId("review");
  await expect(review.getByRole("link", { name: "Ver ejecuciones fallidas" })).toHaveAttribute(
    "href",
    "/panel/ejecuciones?resultado=failed",
  );
  await expect(review).toContainText("Estás viendo datos de prueba");
  // Outcome bar: SVG with a text twin per slice.
  const outcomes = page.getByTestId("proportion");
  await expect(outcomes.getByRole("img")).toHaveAccessibleName(/Completada 52 \(86,7 %\)/);
  await expect(outcomes.locator('[data-slot="status-pill"]').first()).toBeVisible();
  // Week panel: chart plus table twin.
  await expect(page.getByTestId("chart-runs").locator(".chart-bar").first()).toBeVisible();
  await page.getByTestId("week").getByText("Ver como tabla", { exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Ejecuciones por resultado y día (UTC)" }).getByRole("row"),
  ).toHaveCount(8);
  // Technical data stays behind a real disclosure.
  const diagnostic = page.getByText("Diagnóstico técnico y configuración", { exact: true });
  await expect(diagnostic.locator("..")).not.toHaveAttribute("open");
  await diagnostic.focus();
  await page.keyboard.press("Enter");
  await expect(diagnostic.locator("..")).toHaveAttribute("open", "");
  await expect(page.getByRole("heading", { name: "Estado técnico", exact: true })).toBeVisible();
  await expect(diagnostic.locator("..")).toContainText("no un historial de uptime");
  await page.keyboard.press("Enter");
  await expect(diagnostic.locator("..")).not.toHaveAttribute("open");

  const mobile = info.project.name.startsWith("mobile");
  if (!mobile)
    await expect(page.getByTestId("actor")).toContainText("owner@example.test · propietario");
  else await expect(page.getByTestId("actor-role")).toHaveText("Propietario");
  await axe(page);
  expect(await cspViolations(page)).toEqual([]);
  if (info.project.name === "chromium")
    await page.screenshot({ path: `${SHOTS}/desktop-dashboard.png`, fullPage: true });
  if (mobile) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: `${SHOTS}/mobile-dashboard-top.png` });
  }
  // No secret or private configuration reaches the browser.
  const html = await page.content();
  expect(html).not.toContain("test-ops-read-token");
  expect(html).not.toContain("127.0.0.1:8237");
});

test("the three answers are above the fold at 1440 x 900", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPanel(page);
  for (const id of [
    "stamp",
    "sentence",
    "kpi-completed",
    "kpi-budget",
    "kpi-failures",
    "kpi-firstText",
  ]) {
    const target = page.getByTestId(id);
    await expect(target).toBeVisible();
    await expect
      .poll(
        async () => {
          const box = await target.boundingBox();
          return box ? box.y + box.height : Number.POSITIVE_INFINITY;
        },
        { message: id },
      )
      .toBeLessThanOrEqual(900);
  }
});

test("Resumen is accessible in light and dark at desktop and phone widths", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await openPanel(page);
      await expect(page.getByTestId("kpi-budget")).toBeVisible();
      await expect(page.getByTestId("charts-loading")).toHaveCount(0);
      await axe(page);
    }
  }
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
    "dark",
  );
});

test("a missing catalog stamps the page as needing action and unknown values are never zero", async ({
  page,
}) => {
  await variant("missing");
  await openPanel(page);
  await expect(page.getByTestId("stamp")).toHaveAttribute("data-status", "critical");
  await expect(page.getByTestId("sentence")).toContainText("no puede responder ahora");
  for (const id of ["kpi-completed", "kpi-budget", "kpi-failures", "kpi-firstText"])
    await expect(page.getByTestId(id)).toContainText("No disponible");
  await expect(page.locator("[data-marker]")).toHaveCount(0);
  await expect(page.getByTestId("review")).toContainText("El catálogo no está disponible");
  await axe(page);
});

test("an unreachable API shows the stamp without a reading and keeps the page usable", async ({
  page,
}) => {
  await variant("down");
  await openPanel(page);
  await expect(page.getByTestId("stamp")).toHaveAttribute("data-status", "unknown");
  await expect(
    page.getByRole("alert").filter({ hasText: "Métricas no disponibles" }),
  ).toBeVisible();
  await expect(page.locator("[data-marker]")).toHaveCount(0);
  await axe(page);
});

test("a single daily reading is a table without a trend chart", async ({ page }) => {
  await variant("single");
  await openPanel(page);
  await expect(page.getByText("Hay una sola lectura diaria")).toBeVisible();
  await expect(page.getByTestId("chart-runs")).toHaveCount(0);
});

test("analytics cards and disclosures reflow with 200 percent text @mobile", async ({ page }) => {
  await openPanel(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(
    await page.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
    ),
  ).toBe(32);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(page.getByTestId("sentence")).toBeVisible();
    const diagnostic = page.getByText("Diagnóstico técnico y configuración", { exact: true });
    await diagnostic.click();
    await expect(page.getByRole("heading", { name: "Estado técnico", exact: true })).toBeVisible();
    const reflow = await page.evaluate(() => {
      const root = document.documentElement;
      // Content-free structural diagnostics; deliberately omit text, URLs, ids and tokens.
      const structuralOverflow = [
        ...document.querySelectorAll("header, nav, main, section, div, span"),
      ]
        .filter((element) => {
          let ancestor: Element | null = element;
          while (ancestor) {
            if (["auto", "scroll"].includes(getComputedStyle(ancestor).overflowX)) return false;
            ancestor = ancestor.parentElement;
          }
          return element.getBoundingClientRect().right + window.scrollX > root.clientWidth + 1;
        })
        .slice(0, 12)
        .map((element) => ({
          tag: element.tagName,
          classes: element.className,
          right: Math.round(element.getBoundingClientRect().right + window.scrollX),
        }));
      return { clientWidth: root.clientWidth, scrollWidth: root.scrollWidth, structuralOverflow };
    });
    expect(reflow.scrollWidth, JSON.stringify(reflow)).toBeLessThanOrEqual(reflow.clientWidth + 1);
    await diagnostic.click();
  }
  expect(await cspViolations(page)).toEqual([]);
});

test("Resumen on a phone shows the verdict, the sentence and the first figure above the fold @mobile", async ({
  page,
}) => {
  const fold = 844;
  await page.setViewportSize({ width: 390, height: fold });
  await openPanel(page);
  await expect(page.getByTestId("sentence")).toBeVisible();
  const bottom = async (id: string) => {
    const box = await page.getByTestId(id).boundingBox();
    return box ? box.y + box.height : Number.POSITIVE_INFINITY;
  };
  await expect.poll(() => bottom("stamp")).toBeLessThanOrEqual(fold);
  await expect.poll(() => bottom("sentence")).toBeLessThanOrEqual(fold);
  // The first tile starts in view: its figure is readable without scrolling.
  await expect
    .poll(async () => (await page.getByTestId("kpi-completed").boundingBox())?.y ?? fold)
    .toBeLessThan(fold);
  await expect(page.getByTestId("kpi-completed")).toBeInViewport();
});
