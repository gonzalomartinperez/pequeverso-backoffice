import { expect, type Page, test } from "@playwright/test";
import { axe, OWNER_STATE, prepare, VIEWER_STATE } from "./support.ts";

// M5.2 PR 2: command palette (native dialog + owned combobox) and the global shortcut model.
// The key sequence and matcher are covered by unit tests; this proves them in real browsers.
test.use({ storageState: OWNER_STATE });

const ORIGIN = "http://localhost:3241";
const trigger = (page: Page) => page.getByRole("button", { name: "Buscar", exact: true });
const palette = (page: Page) => page.getByRole("dialog", { name: "Buscar", exact: true });
const combobox = (page: Page) =>
  page.getByRole("combobox", { name: "Buscar una página o una acción" });
const help = (page: Page) => page.getByRole("dialog", { name: "Atajos de teclado" });

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

/** The shortcut hook sets this attribute once its listener is attached: no key is lost before it. */
async function hydrated(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("data-shortcuts-ready", "true");
}

/** Opens a /panel page and waits until the shortcut listener is attached. */
async function openReady(page: Page, path = "/panel") {
  await page.goto(path);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await hydrated(page);
}

/** Presses `key` (the page is ready: see `openReady`) and waits for `target`. */
async function pressUntil(page: Page, key: string, target: ReturnType<typeof palette>) {
  // Re-presses only while the target is not visible (a toggle key cannot close it again): the first
  // press after a close or a fresh load can land while focus is still settling (seen as a 7 s
  // timeout on chromium in CI), the same race `goKeys` retries.
  await expect(async () => {
    if (!(await target.isVisible())) await page.keyboard.press(key);
    await expect(target).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * The `g` then letter sequence, retried until the URL matches: a cold server renders the target
 * route slowly, and a press can land while a client island is still settling. Re-pressing only
 * happens while the URL is unchanged, and the destination is the same, so it cannot overshoot.
 */
async function goKeys(page: Page, letter: string, url: RegExp) {
  await expect(async () => {
    if (!url.test(page.url())) {
      await page.keyboard.press("g");
      await page.keyboard.press(letter);
    }
    await expect(page).toHaveURL(url, { timeout: 4000 });
  }).toPass({ timeout: 25_000 });
}

const setCookie = (page: Page, name: string, value: string) =>
  page.context().addCookies([{ name, value, url: ORIGIN }]);

type Clock = { keyAt: number | null; openAt: number | null };

/** Installs page-side clocks: the K keydown time and the first time a dialog is open in the DOM. */
async function installOpenClock(page: Page) {
  await page.evaluate(() => {
    const clock: Clock = { keyAt: null, openAt: null };
    (window as unknown as { __clock: Clock }).__clock = clock;
    addEventListener(
      "keydown",
      (event) => {
        if (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) {
          clock.keyAt = performance.now();
          clock.openAt = null;
        }
      },
      true,
    );
    new MutationObserver(() => {
      if (clock.keyAt !== null && clock.openAt === null && document.querySelector("dialog[open]"))
        clock.openAt = performance.now();
    }).observe(document.body, { subtree: true, attributes: true, childList: true });
  });
}

/** The app's own handling time (state, render, showModal) of the last shortcut; no paint wait. */
const openLatencyMs = (page: Page) =>
  page.evaluate(() => {
    const clock = (window as unknown as { __clock: Clock }).__clock;
    return clock.keyAt !== null && clock.openAt !== null ? clock.openAt - clock.keyAt : -1;
  });

test("the palette is open within 100 ms of the shortcut (best of three warm opens)", async ({
  page,
}) => {
  await openReady(page);
  await installOpenClock(page);
  const samples: number[] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await pressUntil(page, "ControlOrMeta+k", palette(page));
    samples.push(await openLatencyMs(page));
    await page.keyboard.press("Escape");
    await expect(palette(page)).toBeHidden();
  }
  // Best of three: the budget is the interface's own latency, not CPU contention on a shared runner.
  const message = `samples ms: ${samples.map(Math.round)}`;
  // Printed for every engine so the CI log is the evidence for the budget.
  console.log(`palette open latency (${test.info().project.name}) ${message}`);
  expect(Math.min(...samples), message).toBeGreaterThanOrEqual(0);
  expect(Math.min(...samples), message).toBeLessThanOrEqual(100);
});

test("Ctrl/Cmd+K opens the palette with focus in the combobox; filter, arrows and Enter navigate", async ({
  page,
}) => {
  await openReady(page);
  await pressUntil(page, "ControlOrMeta+k", palette(page));
  const input = combobox(page);
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("option")).toHaveCount(14);
  await input.fill("ejec");
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "1 resultado" })).toHaveCount(1);
  await input.fill("");
  const first = page.getByRole("option").nth(0);
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    (await first.getAttribute("id")) ?? "",
  );
  await page.keyboard.press("ArrowDown");
  const second = page.getByRole("option").nth(1);
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(second).toHaveText(/Ejecuciones/);
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    (await second.getAttribute("id")) ?? "",
  );
  await page.keyboard.press("ArrowUp");
  await expect(first).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/panel\/ejecuciones$/, { timeout: 20_000 });
  await expect(palette(page)).toBeHidden();
});

test("the palette ignores accents and says so when nothing matches", async ({ page }) => {
  await openReady(page);
  await pressUntil(page, "ControlOrMeta+k", palette(page));
  await combobox(page).fill("catalogo");
  await expect(page.getByRole("option").first()).toHaveText(/Catálogo/);
  await combobox(page).fill("zzzzz");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(combobox(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("status").filter({ hasText: "Sin resultados" })).toBeVisible();
});

test("/ opens it; Escape closes and returns focus to the trigger; Ctrl+K toggles", async ({
  page,
}) => {
  await openReady(page);
  await pressUntil(page, "/", palette(page));
  await expect(combobox(page)).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await expect(palette(page)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(palette(page)).toBeHidden();
  await expect(trigger(page)).toBeFocused();
});

test("an action runs from the palette: dark theme applies at once", async ({ page }) => {
  await openReady(page);
  await pressUntil(page, "/", palette(page));
  await combobox(page).fill("oscuro");
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(palette(page)).toBeHidden();
});

test("single keys: g then e navigates; t, d and [ change theme, density and the rail", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openReady(page);
  const nav = page.getByRole("navigation", { name: "Principal" });
  await hydrated(page);
  await page.keyboard.press("t");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.keyboard.press("d");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
  const width = async () => (await nav.boundingBox())?.width ?? 0;
  await expect.poll(width).toBeGreaterThan(150);
  await page.keyboard.press("[");
  await expect.poll(width).toBeLessThan(60);
  await goKeys(page, "e", /\/panel\/ejecuciones$/);
  await goKeys(page, "r", /\/panel$/);
  await page.keyboard.press("r");
  await expect(page.getByText("Datos actualizados", { exact: true })).toHaveCount(1);
});

test("shortcuts stay quiet while typing in the palette and while a menu is open", async ({
  page,
}) => {
  await openReady(page);
  await pressUntil(page, "/", palette(page));
  await combobox(page).pressSequentially("tdr?[g");
  await expect(combobox(page)).toHaveValue("tdr?[g");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  await expect(page.locator("html")).toHaveAttribute("data-density", "comfortable");
  await expect(help(page)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
  // Positive marker: the listener is live, so the silence above was the rule and not a miss.
  await page.getByRole("button", { name: /Menú de usuario/ }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("t");
  await page.keyboard.press("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  await expect(palette(page)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await page.keyboard.press("t");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("? opens the single help dialog with every shortcut; Escape closes it", async ({ page }) => {
  await openReady(page);
  await pressUntil(page, "?", help(page));
  const list = help(page).getByRole("list", { name: "Atajos" });
  await expect(list.getByRole("listitem")).toHaveCount(13);
  await expect(list).toContainText("Ir a Accesos");
  await page.keyboard.press("t");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  await page.keyboard.press("Escape");
  await expect(help(page)).toBeHidden();
  await page.keyboard.press("t");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("single-key shortcuts can be turned off from the user menu and back on in the help", async ({
  page,
}) => {
  await openReady(page);
  await hydrated(page);
  await page.getByRole("button", { name: /Menú de usuario/ }).click();
  const group = page.getByRole("group", { name: "Atajos de una tecla" });
  await group.getByRole("menuitemradio", { name: "Desactivados" }).click();
  await expect
    .poll(
      async () => (await page.context().cookies(ORIGIN)).find((c) => c.name === "pv_keys")?.value,
    )
    .toBe("off");
  await page.keyboard.press("t");
  await page.keyboard.press("?");
  await expect(help(page)).toBeHidden();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  // Ctrl/Cmd+K is not a single key: it keeps working and reaches the help through the palette.
  await pressUntil(page, "ControlOrMeta+k", palette(page));
  await combobox(page).fill("atajos");
  await page.keyboard.press("Enter");
  const toggle = help(page).getByRole("switch", { name: "Atajos de una tecla" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(help(page)).toBeHidden();
  await page.keyboard.press("t");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("the help is also reachable from the palette", async ({ page }) => {
  await openReady(page);
  await pressUntil(page, "/", palette(page));
  await combobox(page).fill("atajos");
  await page.keyboard.press("Enter");
  await expect(help(page)).toBeVisible();
  await expect(palette(page)).toBeHidden();
});

for (const theme of ["light", "dark"] as const)
  test(`axe: the open palette and the help have no violations, ${theme}`, async ({ page }) => {
    await setCookie(page, "pv_theme", theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openReady(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await pressUntil(page, "/", palette(page));
    await axe(page);
    await combobox(page).fill("zzzzz");
    await axe(page);
    await page.keyboard.press("Escape");
    await pressUntil(page, "?", help(page));
    await axe(page);
  });

test.describe("viewer", () => {
  test.use({ storageState: VIEWER_STATE });

  test("never sees Accesos in the palette, the help or as a shortcut", async ({ page }) => {
    await openReady(page, "/panel/consumo");
    // The page's own client island (the window tabs) is hydrated before any key is pressed.
    await expect(page.locator('[data-slot="tabs"]')).toHaveAttribute("data-ready", "true");
    await pressUntil(page, "/", palette(page));
    await expect(page.getByRole("option")).toHaveCount(13);
    await expect(page.getByRole("option", { name: /Accesos/ })).toHaveCount(0);
    await combobox(page).fill("acce");
    await expect(page.getByRole("option")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(palette(page)).toBeHidden();
    await page.keyboard.press("g");
    await page.keyboard.press("s");
    await expect(page).toHaveURL(/\/panel\/consumo$/);
    // Positive marker: the same sequence with an allowed destination does navigate.
    await goKeys(page, "e", /\/panel\/ejecuciones$/);
    await pressUntil(page, "?", help(page));
    await expect(help(page)).not.toContainText("Accesos");
    await expect(help(page).getByRole("listitem")).toHaveCount(12);
  });
});

test("@mobile the palette opens from its trigger button and navigates", async ({ page }) => {
  await openReady(page);
  await expect(trigger(page)).toBeVisible();
  await expect(async () => {
    await trigger(page).click();
    await expect(palette(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(combobox(page)).toBeFocused();
  await combobox(page).fill("consumo");
  await page.getByRole("option", { name: /Consumo/ }).click();
  await expect(page).toHaveURL(/\/panel\/consumo$/);
  await expect(palette(page)).toBeHidden();
});
