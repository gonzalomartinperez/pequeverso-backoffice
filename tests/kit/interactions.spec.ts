import { expect, type Page, test } from "@playwright/test";
import { es } from "../../src/shared/i18n/es.ts";
import { axe } from "../browser/support.ts";

// Real kit interactions on the dev-only /__kit page (served by `next dev`, see
// playwright.kit.config.ts). Names come from the same dictionary the page renders.
const copy = es.kit.overlayLabels;

async function openKit(page: Page) {
  await page.goto("/__kit");
  await expect(page.getByTestId("kit-marker")).toBeVisible();
  // Hydrated: client handlers only work once React attached its props to each island.
  await page.waitForFunction(() => {
    const hydrated = (selector: string) => {
      const node = document.querySelector(selector);
      return node !== null && Object.keys(node).some((key) => key.startsWith("__reactProps"));
    };
    return [
      "[data-slot='switch']",
      "[data-slot='menu'] > button",
      "[role='tab']",
      "[data-slot='kit-button']",
      "[data-slot='toast'] button",
    ].every(hydrated);
  });
}

test.beforeEach(async ({ page }) => {
  await openKit(page);
});

for (const [name, open, side] of [
  ["dialog", copy.openDialog, "dialog"],
  ["sheet", copy.openSheet, "sheet"],
] as const)
  test(`${name}: opens, traps focus, Escape closes and returns focus`, async ({ page }) => {
    const trigger = page.getByRole("button", { name: open, exact: true });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const modal = page.locator(`dialog[data-slot='${side}']`);
    await expect(modal).toBeVisible();
    await expect(page.getByRole("dialog", { name: copy.dialogTitle })).toBeVisible();
    // The rest of the page is inert: Tab cycles through the dialog (or out to the browser UI,
    // where the document has no active element) and never lands on a page control behind it.
    const leaked = () =>
      page.evaluate(() => {
        const active = document.activeElement;
        return active !== document.body && active?.closest("dialog[open]") === null;
      });
    // Opening moves focus into the dialog (before any Tab).
    await expect(modal.getByRole("button", { name: copy.close, exact: true })).toBeFocused();
    const focusables = await modal
      .locator("button, a[href], input, select, [tabindex='0']")
      .count();
    for (let step = 0; step < focusables + 1; step += 1) {
      await page.keyboard.press("Tab");
      expect(await leaked()).toBe(false);
    }
    await page.keyboard.press("Shift+Tab");
    expect(await leaked()).toBe(false);
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();
  });

test("dialog: the close button closes it and returns focus", async ({ page }) => {
  const trigger = page.getByRole("button", { name: copy.openDialog, exact: true });
  await trigger.click();
  const modal = page.getByRole("dialog", { name: copy.dialogTitle });
  await expect(modal).toBeVisible();
  await modal.getByRole("button", { name: copy.close, exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(trigger).toBeFocused();
});

test.describe("menu", () => {
  const trigger = (page: Page) => page.getByRole("button", { name: copy.menuTrigger });
  const menu = (page: Page) => page.getByRole("menu", { name: copy.menuLabel });
  const items = (page: Page) => menu(page).getByRole("menuitem");

  test("opens by click and focuses the first item", async ({ page }) => {
    await trigger(page).click();
    await expect(menu(page)).toBeVisible();
    await expect(items(page).first()).toBeFocused();
  });

  for (const key of ["Enter", "Space", "ArrowDown"])
    test(`opens with ${key} from the trigger`, async ({ page }) => {
      await trigger(page).focus();
      await page.keyboard.press(key);
      await expect(menu(page)).toBeVisible();
      await expect(items(page).first()).toBeFocused();
    });

  test("roving focus: arrows wrap, Home and End jump", async ({ page }) => {
    await trigger(page).click();
    const [first, last] = [items(page).first(), items(page).last()];
    await expect(first).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(last).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(first).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(last).toBeFocused();
    await page.keyboard.press("Home");
    await expect(first).toBeFocused();
    await page.keyboard.press("End");
    await expect(last).toBeFocused();
    await expect(first).toHaveAttribute("tabindex", "-1");
  });

  test("Escape closes it and returns focus to the trigger", async ({ page }) => {
    await trigger(page).click();
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(trigger(page)).toBeFocused();
  });

  test("Tab closes it and moves on instead of trapping focus", async ({ page }) => {
    await trigger(page).click();
    await expect(items(page).first()).toBeFocused();
    const nextAfterTrigger = await trigger(page).evaluate((node) => {
      const all = [
        ...document.querySelectorAll<HTMLElement>("button, a[href], input, select, [tabindex='0']"),
      ].filter((el) => el.tabIndex >= 0 && !el.closest("[popover]"));
      return all.indexOf(node as HTMLElement) + 1;
    });
    await page.keyboard.press("Tab");
    await expect(menu(page)).toBeHidden();
    const where = await page.evaluate(() => {
      const active = document.activeElement;
      return {
        inPopover: active?.closest("[popover]") !== null,
        trigger: active?.getAttribute("aria-haspopup") === "menu",
        index: [
          ...document.querySelectorAll<HTMLElement>(
            "button, a[href], input, select, [tabindex='0']",
          ),
        ]
          .filter((el) => el.tabIndex >= 0 && !el.closest("[popover]"))
          .indexOf(active as HTMLElement),
      };
    });
    expect(where.inPopover).toBe(false);
    expect(where.trigger).toBe(false);
    // Focus moves on to the next control after the trigger, not back or out of the page.
    expect(where.index).toBe(nextAfterTrigger);
  });

  test("selecting an item closes the menu", async ({ page }) => {
    await trigger(page).click();
    await items(page).first().press("Enter");
    await expect(menu(page)).toBeHidden();
  });
});

test.describe("tooltip", () => {
  const trigger = (page: Page) =>
    page.getByRole("button", { name: copy.tooltipTrigger, exact: true });
  const bubble = (page: Page) => page.getByRole("tooltip");

  test("is linked to its control by aria-describedby", async ({ page }) => {
    const id = await bubble(page).getAttribute("id");
    await expect(trigger(page)).toHaveAttribute("aria-describedby", id ?? "");
  });

  test("shows on keyboard focus and Escape dismisses it without moving focus", async ({ page }) => {
    await expect(bubble(page)).toHaveCSS("opacity", "0");
    await trigger(page).focus();
    await expect(bubble(page)).toHaveCSS("opacity", "1");
    await expect(bubble(page)).toContainText(copy.tooltipText);
    await page.keyboard.press("Escape");
    await expect(bubble(page)).toBeHidden();
    await expect(trigger(page)).toBeFocused();
  });

  test("shows on hover and Escape dismisses it", async ({ page }) => {
    await trigger(page).hover();
    await expect(bubble(page)).toHaveCSS("opacity", "1");
    await page.keyboard.press("Escape");
    await expect(bubble(page)).toBeHidden();
    // Leaving the control re-arms it.
    await page.mouse.move(0, 0);
    await trigger(page).hover();
    await expect(bubble(page)).toBeVisible();
  });
});

test.describe("toasts", () => {
  const region = (page: Page) => page.locator("[data-slot='toast-region']");

  test("live region is polite, present before content and holds every tone", async ({ page }) => {
    await expect(region(page)).toHaveAttribute("role", "status");
    await expect(region(page)).toHaveAttribute("aria-live", "polite");
    await expect(region(page)).toHaveAttribute("aria-relevant", "additions");
    for (const tone of ["ok", "critical", "info"])
      await expect(region(page).locator(`[data-tone='${tone}']`)).toHaveCount(1);
  });

  test("a toast added later lands inside the live region", async ({ page }) => {
    const before = await region(page).locator("[data-slot='toast']").count();
    await page.getByRole("button", { name: copy.addToast, exact: true }).click();
    await expect(region(page).locator("[data-slot='toast']")).toHaveCount(before + 1);
    await expect(region(page).getByText(copy.addedToast)).toBeVisible();
  });

  test("toasts are dismissible by button", async ({ page }) => {
    const critical = region(page).locator("[data-tone='critical']");
    await expect(critical).toContainText(copy.toasts.critical);
    await critical.getByRole("button", { name: copy.dismiss }).click();
    await expect(critical).toHaveCount(0);
    await expect(region(page).locator("[data-tone='ok']")).toHaveCount(1);
  });
});

test.describe("switch", () => {
  const compact = (page: Page) => page.getByRole("switch", { name: es.kit.fieldLabels.compact });

  test("exposes role=switch and toggles with Space and Enter", async ({ page }) => {
    await expect(compact(page)).toHaveAttribute("aria-checked", "false");
    await compact(page).focus();
    await page.keyboard.press("Space");
    await expect(compact(page)).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Space");
    await expect(compact(page)).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Enter");
    await expect(compact(page)).toHaveAttribute("aria-checked", "true");
  });

  test("toggles on click", async ({ page }) => {
    await compact(page).click();
    await expect(compact(page)).toBeChecked();
  });
});

test("loading button: busy, same width, activates once", async ({ page }) => {
  const button = page.getByRole("button", { name: copy.saveDemo, exact: true });
  const count = page.getByTestId("save-count");
  const widthBefore = (await button.boundingBox())?.width ?? 0;
  expect(widthBefore).toBeGreaterThan(0);
  await expect(button).not.toHaveAttribute("aria-busy", "true");
  await button.click();
  await expect(count).toHaveText("1");
  await expect(button).toHaveAttribute("aria-busy", "true");
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(button.locator("[data-slot='spinner']")).toBeVisible();
  // The control stays focusable, yet keyboard and script activation do nothing while busy.
  await button.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await button.dispatchEvent("click");
  // Positive barrier: the later toast-add click is processed after the three attempts above, so
  // the unchanged count below cannot be a state read from before they were handled.
  await page.getByRole("button", { name: copy.addToast, exact: true }).click();
  await expect(page.getByText(copy.addedToast)).toBeVisible();
  await expect(count).toHaveText("1");
  expect(Math.abs(((await button.boundingBox())?.width ?? 0) - widthBefore)).toBeLessThan(0.5);
  await page.getByRole("button", { name: copy.saveFinish, exact: true }).click();
  await expect(button).not.toHaveAttribute("aria-busy", "true");
  expect(Math.abs(((await button.boundingBox())?.width ?? 0) - widthBefore)).toBeLessThan(0.5);
  await button.click();
  await expect(count).toHaveText("2");
});

test("tabs: roving arrows, Home and End move focus and selection", async ({ page }) => {
  const list = page.getByRole("tablist", { name: copy.tabsLabel });
  const runs = list.getByRole("tab", { name: copy.tabs.runs });
  const usage = list.getByRole("tab", { name: copy.tabs.usage });
  await expect(runs).toHaveAttribute("aria-selected", "true");
  await expect(usage).toHaveAttribute("aria-selected", "false");
  await expect(usage).toHaveAttribute("tabindex", "-1");
  await runs.focus();
  await page.keyboard.press("ArrowRight");
  await expect(usage).toBeFocused();
  await expect(usage).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toHaveText(copy.tabBody.usage);
  await page.keyboard.press("ArrowRight");
  await expect(runs).toBeFocused();
  await expect(runs).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(usage).toBeFocused();
  await page.keyboard.press("Home");
  await expect(runs).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(usage).toBeFocused();
  await expect(usage).toHaveAttribute("aria-selected", "true");
});

test("reduced motion: kit overlays and controls have no perceptible motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: copy.openSheet, exact: true }).click();
  await expect(page.locator("dialog[data-slot='sheet']")).toBeVisible();
  const longest = await page.evaluate(() => {
    const ms = (value: string) =>
      Math.max(
        0,
        ...value
          .split(",")
          .map((part) => Number.parseFloat(part) * (part.includes("ms") ? 1 : 1000)),
      );
    const selectors = [
      "dialog[data-slot='sheet']",
      "[data-slot='tooltip'] [role='tooltip']",
      "[data-slot='switch']",
      "[data-slot='switch'] > span",
      "[data-slot='kit-button']",
      "[data-slot='toast']",
      "[data-slot='menu'] [role='menu']",
    ];
    const found: Record<string, number> = {};
    for (const selector of selectors)
      for (const node of document.querySelectorAll(selector)) {
        const style = getComputedStyle(node);
        const motion = Math.max(
          ms(style.transitionDuration),
          style.animationName === "none" ? 0 : ms(style.animationDuration),
        );
        found[selector] = Math.max(found[selector] ?? 0, motion);
      }
    return found;
  });
  expect(Object.keys(longest)).toHaveLength(7);
  for (const [selector, duration] of Object.entries(longest))
    expect.soft(duration, selector).toBeLessThanOrEqual(0.01);
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe: /__kit has no WCAG 2.2 AA violations, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await axe(page);
  });

  test(`axe: open menu and dialog have no violations, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.getByRole("button", { name: copy.menuTrigger }).click();
    await expect(page.getByRole("menu", { name: copy.menuLabel })).toBeVisible();
    await axe(page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: copy.openDialog, exact: true }).click();
    await expect(page.getByRole("dialog", { name: copy.dialogTitle })).toBeVisible();
    await axe(page);
  });
}
