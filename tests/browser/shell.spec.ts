import { expect, type Page, test } from "@playwright/test";
import { axe, OWNER_STATE, openPanel, prepare, primaryNav, variant } from "./support.ts";

// M5.2 shell: landmarks, keyboard, drawer, preferences cookies (no flash), status strip.
// `POST /panel/preferences` is the only route that sets the cookies; its rows live in the matrix.
test.use({ storageState: OWNER_STATE });

const ORIGIN = "http://localhost:3241";
const TRIGGER = /Menú de usuario/;

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

const setCookie = (page: Page, name: string, value: string) =>
  page.context().addCookies([{ name, value, url: ORIGIN }]);

test("the first HTML response already carries the chosen theme and density (no flash)", async ({
  page,
}) => {
  await setCookie(page, "pv_theme", "dark");
  await setCookie(page, "pv_density", "compact");
  const html = await (await page.request.get("/panel")).text();
  expect(html).toMatch(/<html[^>]*data-theme="dark"/);
  expect(html).toMatch(/<html[^>]*data-density="compact"/);
  expect(html).not.toContain("matchMedia");
  // A tampered cookie falls back to the default instead of reaching the markup.
  await setCookie(page, "pv_theme", '"><script>x</script>');
  const fallback = await (await page.request.get("/panel")).text();
  expect(fallback).toMatch(/<html[^>]*data-theme="system"/);
  expect(fallback).not.toContain("<script>x</script>");
});

test("choosing theme and density in the user menu applies at once and persists in cookies", async ({
  page,
}) => {
  await openPanel(page);
  const choose = async (name: string) => {
    await page.getByRole("button", { name: TRIGGER }).click();
    await page.getByRole("menuitemradio", { name }).click();
  };
  await choose("Tema oscuro");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await choose("Densidad compacta");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const cookies = await page.context().cookies(ORIGIN);
  for (const name of ["pv_theme", "pv_density"]) {
    const cookie = cookies.find((item) => item.name === name);
    expect(cookie?.httpOnly, name).toBe(true);
    expect(cookie?.sameSite, name).toBe("Lax");
  }
  await page.getByRole("button", { name: TRIGGER }).click();
  const themes = page.getByRole("group", { name: "Tema" });
  await expect(themes.getByRole("menuitemradio", { name: "Tema oscuro" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByRole("group", { name: "Densidad" })).toBeVisible();
  // The identity header is plain text outside the menu role.
  await expect(page.getByRole("menu")).not.toContainText("owner@example.test");
  await expect(page.locator("[popover]:popover-open")).toContainText("owner@example.test");
});

test("a failed save rolls the optimistic theme back and says so", async ({ page }) => {
  await openPanel(page);
  await page.route("**/panel/preferences", (route) => route.fulfill({ status: 500 }));
  await page.getByRole("button", { name: TRIGGER }).click();
  await page.getByRole("menuitemradio", { name: "Tema oscuro" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No se pudo guardar" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
});

test("the preferences route accepts only same-origin, JSON, listed values", async ({ page }) => {
  const post = (data: unknown, headers: Record<string, string> = { origin: ORIGIN }) =>
    page.request.post("/panel/preferences", { data, headers, maxRedirects: 0 });
  const ok = await post({ name: "theme", value: "light" });
  expect(ok.status()).toBe(204);
  expect(ok.headers()["set-cookie"]).toMatch(/pv_theme=light;.*HttpOnly;.*SameSite=Lax/i);
  expect((await post({ name: "theme", value: "purple" })).status()).toBe(400);
  expect((await post({ name: "unknown", value: "x" })).status()).toBe(400);
  expect((await post({ name: "theme" })).status()).toBe(400);
  const broken = await page.request.post("/panel/preferences", {
    data: Buffer.from("{not json"),
    headers: { origin: ORIGIN, "content-type": "application/json" },
    maxRedirects: 0,
  });
  expect(broken.status()).toBe(400);
  expect((await post({ name: "theme", value: "dark" }, {})).status()).toBe(403);
  const foreign = await post({ name: "theme", value: "dark" }, { origin: "https://evil.example" });
  expect(foreign.status()).toBe(403);
  expect(foreign.headers()["set-cookie"]).toBeUndefined();
  const form = await page.request.post("/panel/preferences", {
    form: { name: "theme", value: "dark" },
    headers: { origin: ORIGIN },
    maxRedirects: 0,
  });
  expect(form.status()).toBe(415);
});

test("an anonymous request cannot set a preference", async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const response = await context.request.post("/panel/preferences", {
      data: { name: "theme", value: "dark" },
      headers: { origin: ORIGIN },
      maxRedirects: 0,
    });
    expect(response.status()).not.toBe(204);
    expect(response.headers()["set-cookie"]).toBeUndefined();
  } finally {
    await context.close();
  }
});

test("landmarks, skip link and scroll padding", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPanel(page);
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("main")).toHaveAttribute("id", "contenido");
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Ruta de navegación" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeFocused();
  const padding = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollPaddingTop,
  );
  expect(padding).toBe("80px");
  const current = page.getByRole("link", { name: "Resumen", exact: true }).first();
  await expect(current).toHaveAttribute("aria-current", "page");
});

test("breadcrumbs: the last crumb is the page and not a link", async ({ page }) => {
  await page.goto("/panel/consumo");
  const trail = page.getByRole("navigation", { name: "Ruta de navegación" });
  await expect(trail.getByRole("link")).toHaveText(["Resumen"]);
  await expect(trail.locator('[aria-current="page"]')).toHaveText("Consumo");
});

test("status strip: synthetic data use the warning tone and stay at the top", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await openPanel(page);
  const strip = page.getByTestId("status-strip");
  await expect(strip).toHaveAttribute("data-kind", "synthetic");
  await expect(strip).toContainText("Datos sintéticos, no son telemetría de producción");
  await expect(strip).toBeVisible();
  // 2 rem at the default root size.
  await expect.poll(async () => (await strip.boundingBox())?.height).toBe(32);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(async () => (await strip.boundingBox())?.y).toBe(0);
});

test("status strip: the synthetic warning is never cut on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openPanel(page);
  const strip = page.getByTestId("status-strip");
  await expect(strip).toHaveAttribute("data-kind", "synthetic");
  const banner = page.getByTestId("synthetic-banner");
  await expect(banner).toContainText("Datos sintéticos");
  await expect(banner).toHaveAttribute(
    "title",
    "Datos sintéticos, no son telemetría de producción",
  );
  await expect(strip).toBeVisible();
  await expect.poll(async () => (await strip.boundingBox())?.height).toBe(32);
  const cut = await strip.evaluate((node) => node.scrollWidth > node.clientWidth);
  expect(cut).toBe(false);
});

test("status strip: an unavailable reading says so", async ({ page }) => {
  await variant("down");
  await openPanel(page);
  await expect(page.getByTestId("status-strip")).toHaveAttribute("data-kind", "unavailable");
  await expect(page.getByTestId("status-strip")).toContainText("Lectura no disponible");
});

test("user menu: keyboard opens it, arrows move, Escape closes and returns focus", async ({
  page,
}) => {
  await openPanel(page);
  const trigger = page.getByRole("button", { name: TRIGGER });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const first = page.getByRole("menuitemradio", { name: "Tema del sistema" });
  await expect(first).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitemradio", { name: "Tema claro" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("sidebar collapses to a rail with tooltips and remembers it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPanel(page);
  const nav = page.getByRole("navigation", { name: "Principal" });
  const width = async () => (await nav.boundingBox())?.width ?? 0;
  expect(await width()).toBeGreaterThan(150);
  await page.getByRole("button", { name: "Contraer menú lateral" }).click();
  await expect.poll(width).toBeLessThan(60);
  const link = nav.getByRole("link", { name: "Ejecuciones" });
  await expect(link).toBeVisible();
  // The accessible name is the label already: nothing repeats it as a description.
  await expect(link).not.toHaveAttribute("aria-describedby", /.+/);
  await link.hover();
  await expect(page.getByRole("tooltip", { name: "Ejecuciones" })).toBeVisible();
  await expect
    .poll(
      async () => (await page.context().cookies(ORIGIN)).find((c) => c.name === "pv_nav")?.value,
    )
    .toBe("rail");
  await page.reload();
  await expect.poll(width).toBeLessThan(60);
  await page.getByRole("button", { name: "Expandir menú lateral" }).click();
  await expect.poll(width).toBeGreaterThan(150);
});

test("tablet: the sidebar becomes a drawer that traps focus and returns it", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openPanel(page);
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeHidden();
  const opener = page.getByRole("button", { name: "Abrir menú" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Menú" });
  await expect(drawer).toBeVisible();
  // The page behind a modal dialog is inert: focus visits the dialog's controls and never an
  // element of the page (it may leave to the browser chrome, where the body is active).
  let inside = 0;
  for (let step = 0; step < 9; step++) {
    await page.keyboard.press("Tab");
    const where = await page.evaluate(() => {
      const active = document.activeElement;
      if (active === document.body) return "chrome";
      return active?.closest("dialog") ? "dialog" : "page";
    });
    expect(where).not.toBe("page");
    if (where === "dialog") inside++;
  }
  expect(inside).toBeGreaterThanOrEqual(3);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();
  const nav = await primaryNav(page);
  await nav.getByRole("link", { name: "Consumo" }).click();
  await expect(page).toHaveURL(/\/panel\/consumo$/);
  await expect(drawer).toBeHidden();
});

test("phone: 56 px header with menu button, brand and user menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openPanel(page);
  const header = page.getByRole("banner");
  await expect(header).toBeVisible();
  await expect.poll(async () => (await header.boundingBox())?.height).toBe(56);
  await expect(page.getByRole("button", { name: "Abrir menú" })).toBeVisible();
  await expect(page.getByRole("button", { name: TRIGGER })).toBeVisible();
  expect(
    await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingTop),
  ).toBe("88px");
});

for (const theme of ["light", "dark"] as const)
  for (const width of [1440, 390] as const)
    test(`axe: the shell has no violations at ${width} px, ${theme}`, async ({ page }) => {
      await setCookie(page, "pv_theme", theme);
      await page.setViewportSize({ width, height: 900 });
      await openPanel(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await axe(page);
      await page.getByRole("button", { name: TRIGGER }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      await axe(page);
    });

test("axe: the open drawer and the rail have no violations", async ({ page }) => {
  await setCookie(page, "pv_nav", "rail");
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPanel(page);
  await axe(page);
  await page.setViewportSize({ width: 800, height: 900 });
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await expect(page.getByRole("dialog", { name: "Menú" })).toBeVisible();
  await axe(page);
});

test("layout shift on /panel stays under 0.05", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "layout-shift entries are Chromium only");
  await page.addInitScript(() => {
    const store = { value: 0 };
    (window as unknown as { __cls: typeof store }).__cls = store;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as {
        value: number;
        hadRecentInput: boolean;
      }[])
        if (!entry.hadRecentInput) store.value += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await openPanel(page);
  await expect(page.getByTestId("status-strip")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const value = await page.evaluate(
    () => (window as unknown as { __cls: { value: number } }).__cls.value,
  );
  expect(value).toBeLessThan(0.05);
});

test("a failed sign-out keeps the session, the menu open and says so inline and to screen readers", async ({
  page,
}) => {
  await page.route("**/api/auth/sign-out", (route) => route.abort());
  await openPanel(page);
  await page.getByRole("button", { name: TRIGGER }).click();
  await page.getByRole("menuitem", { name: "Salir" }).click();
  await expect(page.getByTestId("sign-out-error")).toHaveText(/No se pudo cerrar la sesión/);
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Salir" })).toBeFocused();
  await expect(page.locator("p[aria-live=polite]")).toHaveText(/No se pudo cerrar la sesión/);
  expect(new URL(page.url()).pathname).toBe("/panel");
});

for (const width of [320, 390]) {
  test(`the top bar shows the whole brand name at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await openPanel(page);
    const brand = page.locator("header").getByText("Pequeverso", { exact: true });
    await expect(brand).toBeVisible();
    const fit = await brand.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return {
        clipped: node.scrollWidth > node.clientWidth,
        inside: box.left >= 0 && box.right <= window.innerWidth,
        ellipsis: getComputedStyle(node).textOverflow === "ellipsis",
      };
    });
    expect(fit).toEqual({ clipped: false, inside: true, ellipsis: false });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
}
