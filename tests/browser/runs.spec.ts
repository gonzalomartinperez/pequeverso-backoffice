import { expect, type Page, test } from "@playwright/test";
import { axe, newPage, OWNER_STATE, prepare, VIEWER_STATE, variant } from "./support.ts";

// Ejecuciones (design playbook 10.2): list, filters and sort in the URL, peek sheet and detail,
// all on SYNTHETIC data from the mock ops API ("runs-rich" adds a slow run, a repeated code, an
// unknown code and a run without a first-text measurement).
test.use({ storageState: OWNER_STATE });

const LIST = "/panel/ejecuciones";
const DETAIL = "/panel/ejecuciones/";
const COMPLETED = "269e0d37f2a74de4";
const REFUSED = "8d116ece1738f7d9";
const NO_FIRST = "a1b2c3d4e5f60719";
const SLOW = "a1b2c3d4e5f60718";

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

const rows = (page: Page) => page.getByTestId("run-row");
/** The table registers its key listener on hydration; acting before that would race it. */
const ready = (page: Page) =>
  expect(page.getByTestId("runs-box")).toHaveAttribute("data-ready", "true");

test("filters and sort live in the URL and unknown values are ignored", async ({ page }) => {
  await page.goto(`${LIST}?resultado=failed&orden=-total`);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("runs-count")).toHaveText("1 de 12 ejecuciones");
  await expect(page.getByRole("link", { name: "Fallida", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page.getByRole("link", { name: "Fallida", exact: true }).click();
  await expect(page).toHaveURL(/\/panel\/ejecuciones\?orden=-total$/);
  await expect(rows(page)).toHaveCount(12);

  // The URL already sorts by total, longest first: the header link flips it.
  await page.getByRole("link", { name: "Ordenar por Total" }).click();
  await expect(page).toHaveURL(/orden=total$/);
  await expect(rows(page).first()).toContainText("0 ms");
  await page.getByRole("link", { name: "Ordenar por Total" }).click();
  await expect(page).toHaveURL(/orden=-total$/);
  await expect(rows(page).first()).toContainText("10 s");

  await page.goto(`${LIST}?resultado=zzz&orden=bad&codigo=nope&idioma=fr&lentas=yes`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ejecuciones");
  await expect(rows(page)).toHaveCount(12);
  await expect(page.getByText("Solo las lentas")).toBeVisible();
});

test("slow, code and language chips combine and the filtered-empty state clears them", async ({
  page,
}) => {
  await variant("runs-rich");
  await page.goto(LIST);
  await expect(rows(page)).toHaveCount(17);
  await page.getByRole("link", { name: /Solo las lentas/ }).click();
  await expect(page).toHaveURL(/lentas=1$/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toHaveAttribute("data-run-id", SLOW);
  await page.goto(`${LIST}?codigo=budget_exhausted`);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Se alcanzó el presupuesto");
  await page.goto(`${LIST}?codigo=new_unmapped_code`);
  await expect(rows(page).first()).toContainText("Código sin descripción");
  await page.goto(`${LIST}?idioma=en&resultado=failed`);
  await expect(page.getByTestId("runs-empty-filtered")).toContainText("Ninguna ejecución coincide");
  await page.getByRole("link", { name: "Quitar filtros" }).click();
  await expect(page).toHaveURL(/\/panel\/ejecuciones$/);
  await expect(rows(page)).toHaveCount(17);
});

test("timestamps never wrap and the list shows the Argentina time with UTC in the title", async ({
  page,
}) => {
  await page.goto(LIST);
  const first = rows(page).first().locator("time");
  await expect(first).toHaveText("5 oct, 08:58");
  await expect(first).toHaveAttribute("title", /11:58:00 UTC$/);
  for (const time of await page.locator("[data-testid=run-row] time").all()) {
    const metrics = await time.evaluate((node) => ({
      white: getComputedStyle(node).whiteSpace,
      height: node.getBoundingClientRect().height,
      line: Number.parseFloat(getComputedStyle(node).lineHeight),
    }));
    expect(metrics.white).toBe("nowrap");
    expect(metrics.height).toBeLessThanOrEqual(metrics.line * 1.5);
  }
});

test("Enter opens the peek sheet, J and K move rows and Esc returns focus to the row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(LIST);
  await ready(page);
  const all = rows(page);
  await all.nth(0).focus();
  await page.keyboard.press("j");
  await expect(all.nth(1)).toBeFocused();
  await page.keyboard.press("k");
  await expect(all.nth(0)).toBeFocused();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(`Ejecución ${COMPLETED}`);
  await expect.poll(async () => Math.round((await sheet.boundingBox())?.width ?? 0)).toBe(480);
  await page.keyboard.press("j");
  await expect(sheet).toContainText("Ejecución 128b2f330c5c7fd0");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(all.nth(1)).toBeFocused();
  // The row action opens the same sheet and the route link leaves the list.
  const quick = all.nth(2).getByRole("button", { name: "Vista rápida" });
  await quick.click();
  await expect(sheet).toContainText("Código");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(quick).toBeFocused();
  await quick.click();
  await sheet.getByRole("link", { name: "Abrir el detalle" }).click();
  await expect(page).toHaveURL(/\/panel\/ejecuciones\/9531985d5d9dc9f8$/);
});

test("journey: from Resumen to the reason of a failed run in at most 3 interactions and 15 s @mobile", async ({
  page,
}) => {
  await page.goto("/panel");
  await expect(page.getByRole("heading", { level: 1, name: "Resumen" })).toBeVisible();
  const started = Date.now();
  let interactions = 0;
  const act = async (action: () => Promise<void>) => {
    interactions += 1;
    await action();
  };
  await act(() => page.getByRole("link", { name: "Ver ejecuciones fallidas" }).click());
  await expect(page).toHaveURL(/resultado=failed/);
  const failed = rows(page).first();
  await expect(failed).toContainText("Fallida");
  await ready(page);
  const quick = failed.getByRole("button", { name: "Vista rápida" });
  if (await quick.isVisible()) {
    await act(() => quick.click());
    await act(() =>
      page.getByRole("dialog").getByRole("link", { name: "Abrir el detalle" }).click(),
    );
  } else {
    // On a phone the row is the link to the route: the reason is one tap away.
    await act(() => failed.locator("time").click());
  }
  await expect(page).toHaveURL(/\/panel\/ejecuciones\/[0-9a-f]{16}$/);
  await expect(page.getByTestId("run-header")).toContainText("Fallida");
  await expect(page.locator("main dt", { hasText: "Código" })).toBeVisible();
  expect(interactions).toBeLessThanOrEqual(3);
  expect(Date.now() - started).toBeLessThanOrEqual(15_000);
});

test("copy reports the real clipboard result", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __fail: boolean; __copied: string[] };
    w.__copied = [];
    w.__fail = false;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (text: string) => {
          if (w.__fail) return Promise.reject(new Error("denied"));
          w.__copied.push(text);
          return Promise.resolve();
        },
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(LIST);
  await ready(page);
  const button = rows(page)
    .first()
    .getByRole("button", { name: /Copiar identificador/ });
  await button.click();
  await expect(rows(page).first().getByRole("status")).toHaveText("Copiado");
  expect(await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual(
    [COMPLETED],
  );
  await page.evaluate(() => {
    (window as unknown as { __fail: boolean }).__fail = true;
  });
  await button.click();
  await expect(rows(page).first().getByRole("status")).toContainText("No se pudo copiar");
  // The failure text wraps inside its cell: the page still does not scroll sideways at 320 px.
  const m = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(m.scrollWidth).toBeLessThanOrEqual(m.clientWidth);
});

test("detail of a completed run shows header, ruler with twin, facts and the privacy line", async ({
  page,
}) => {
  await page.goto(`${DETAIL}${COMPLETED}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ejecución");
  const header = page.getByTestId("run-header");
  await expect(header).toContainText("Completada");
  await expect(header.getByTestId("run-id")).toHaveText(COMPLETED);
  await expect(header).toContainText("5 oct, 08:58");
  await expect(header).toContainText("7,5 s");
  await expect(page.getByTestId("run-line").getByRole("img")).toHaveAccessibleName(
    /Primer texto a 2,2 s\. Fin a 7,5 s\./,
  );
  await expect(page.getByTestId("run-line-twin")).toContainText("Primer texto: 2,2 s");
  await expect(page.getByTestId("related")).toContainText("no tiene código");
  await expect(page.getByTestId("privacy-line")).toHaveText(
    "Sin contenido de conversaciones: solo medidas operativas.",
  );
  // Allowlist: only operational labels are rendered; any other field would show up here.
  await expect(page.locator("main dt")).toHaveText([
    "Resultado",
    "Código",
    "Modelo configurado (lectura actual)",
    "Idioma",
    "Reemplazada por reglas",
    "Primer texto",
    "Duración total",
  ]);
  await page.goto(LIST);
  await expect(page.getByTestId("runs-table").locator("th[scope=col]")).toHaveText([
    "Hora (Argentina)",
    "Resultado",
    "Código",
    "Con modelo",
    "Idioma",
    "Primer texto",
    "Total",
    "Id",
    "Acciones",
  ]);
});

test("detail of a refused run has one mark, and related runs share the code", async ({ page }) => {
  await variant("runs-rich");
  await page.goto(`${DETAIL}${REFUSED}`);
  await expect(page.getByTestId("run-line-twin")).toHaveText("Rechazada antes de responder");
  await expect(page.getByTestId("run-line").locator("line")).toHaveCount(1);
  await expect(page.getByTestId("related").getByRole("link")).toHaveText(["a1b2c3d4e5f6071a"]);
});

test("a missing first-text measurement is shown as No disponible, never as zero", async ({
  page,
}) => {
  await variant("runs-rich");
  await page.goto(`${DETAIL}${NO_FIRST}`);
  await expect(page.getByTestId("run-line-twin")).toContainText("Primer texto: No disponible");
  await expect(page.getByTestId("run-line").getByRole("img")).toHaveAccessibleName(/no disponible/);
});

test("an id outside the recent window shows the not-found variant", async ({ page }) => {
  await page.goto(`${DETAIL}ffffffffffffffff`);
  await expect(page.getByTestId("run-not-found")).toContainText(
    "Esa ejecución ya no está en la lectura reciente",
  );
  await page
    .getByTestId("run-not-found")
    .getByRole("link", { name: "Volver a Ejecuciones" })
    .click();
  await expect(page).toHaveURL(/\/panel\/ejecuciones$/);
});

test("on a phone the row opens the route @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(LIST);
  await ready(page);
  const quick = page.locator("button", { hasText: "Vista rápida" });
  await expect.poll(() => quick.count()).toBeGreaterThan(0);
  await expect(quick.first()).toBeHidden();
  await rows(page).nth(1).locator("time").click();
  await expect(page).toHaveURL(/\/panel\/ejecuciones\/128b2f330c5c7fd0$/);
});

for (const scheme of ["light", "dark"] as const)
  test(`axe finds nothing on the list, the peek and the detail in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await variant("runs-rich");
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(LIST);
      await expect(rows(page).first()).toBeVisible();
      await axe(page);
      await page.goto(`${DETAIL}${REFUSED}`);
      await expect(page.getByTestId("run-line")).toBeVisible();
      await axe(page);
      await page.goto(`${DETAIL}ffffffffffffffff`);
      await expect(page.getByTestId("run-not-found")).toBeVisible();
      await axe(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(LIST);
    // The table registers its key handler on hydration: Enter before that opens nothing.
    await ready(page);
    await rows(page).first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await axe(page);
  });

for (const width of [320, 390, 768, 1440])
  test(`list and detail do not overflow at ${width} px`, async ({ page }) => {
    await variant("runs-rich");
    await page.setViewportSize({ width, height: 900 });
    for (const path of [LIST, `${DETAIL}${SLOW}`]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(m.scrollWidth, `${path} ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.clientWidth);
    }
  });

test("a viewer reads a run detail and an anonymous visitor is sent to sign in", async ({
  browser,
}) => {
  const viewer = await browser.newContext({ storageState: VIEWER_STATE });
  const page = await viewer.newPage();
  await page.goto(`${DETAIL}${COMPLETED}`);
  await expect(page.getByTestId("run-header")).toContainText("Completada");
  await viewer.close();
  const anonymous = await newPage(browser);
  try {
    await anonymous.goto(`${DETAIL}${COMPLETED}`);
    await expect(anonymous).toHaveURL(/\/ingresar/);
  } finally {
    await anonymous.context().close();
  }
});
