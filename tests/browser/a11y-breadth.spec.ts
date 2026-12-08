import { expect, type Page, test } from "@playwright/test";
import { axe, OWNER_STATE, prepare } from "./support.ts";

// A-P3 accessibility breadth: WCAG 1.4.4 (resize text), 1.4.10 (reflow at 400% zoom) and Windows
// high-contrast (forced colours) on every private route, signed in as the owner (auth.setup.ts).
// Playwright cannot drive the browser's own page zoom, so zoom is modelled the way WCAG 1.4.10
// defines it: a 1280 x 1024 px window at 200% / 400% is a 640 x 512 / 320 x 256 CSS px viewport.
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

const ZOOMS = [
  { label: "200%", width: 640, height: 512 },
  { label: "400%", width: 320, height: 256 },
] as const;

async function overflow(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

for (const route of ROUTES)
  for (const zoom of ZOOMS)
    test(`${route} reflows and passes axe at ${zoom.label} zoom`, async ({ page }) => {
      await page.setViewportSize({ width: zoom.width, height: zoom.height });
      await prepare(page);
      await page.goto(route);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const metrics = await overflow(page);
      expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);
      // The way to the rest of the app survives the zoom: the menu button below 1024 px.
      await expect(page.getByRole("button", { name: "Abrir menú" })).toBeVisible();
      await axe(page);
    });

for (const route of ROUTES)
  test(`${route} keeps its layout with text enlarged to 200%`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1024 });
    await prepare(page);
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // WCAG 1.4.4: only the text size changes (the browser's default font size, doubled).
    // Set through the CSSOM: the strict CSP forbids injecting a <style> element.
    await page.evaluate(() =>
      document.documentElement.style.setProperty("font-size", "200%", "important"),
    );
    const metrics = await overflow(page);
    expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  });

for (const route of ROUTES)
  test(`${route} stays usable in forced colours`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await prepare(page);
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const active = await page.evaluate(() => matchMedia("(forced-colors: active)").matches);
    expect(active, "the engine must report forced colours").toBe(true);
    const metrics = await overflow(page);
    expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);

    // Keyboard focus never depends on a colour or shadow the system palette would drop: the
    // focus ring is an outline of at least 2 px (WCAG 2.4.11 / 1.4.11).
    await page.keyboard.press("Tab");
    for (let stop = 0; stop < 6; stop++) {
      const ring = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const style = getComputedStyle(el);
        return {
          name: el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30) ?? el.tagName,
          style: style.outlineStyle,
          width: Number.parseFloat(style.outlineWidth),
        };
      });
      expect(ring, `tab stop ${stop + 1} must hold focus`).not.toBeNull();
      expect(ring?.style, JSON.stringify(ring)).not.toBe("none");
      expect(ring?.width, JSON.stringify(ring)).toBeGreaterThanOrEqual(2);
      await page.keyboard.press("Tab");
    }
  });
