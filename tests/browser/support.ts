import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page } from "@playwright/test";

const IDP = "http://127.0.0.1:8238";
const OPS = "http://127.0.0.1:8237";
export const SHOTS = "docs/verification/backoffice";
/** Session cookies saved by auth.setup.ts (gitignored; disposable test sessions only). */
export const OWNER_STATE = "tests/browser/.auth/owner.json";
export const VIEWER_STATE = "tests/browser/.auth/viewer.json";

export async function identity(email: string, sub: string, verified = true) {
  await fetch(`${IDP}/__identity`, {
    method: "POST",
    body: JSON.stringify({ email, sub, email_verified: verified }),
  });
}

export async function variant(name: string) {
  await fetch(`${OPS}/__variant?name=${name}`);
}

/** The second server of the stack: the same build with product analytics reads ON. */
export const ANALYTICS_ORIGIN = "http://localhost:3242";

/** The second server starts next to the first one: wait until it answers. */
export async function analyticsReady() {
  await expect
    .poll(async () => (await fetch(`${ANALYTICS_ORIGIN}/healthz`).catch(() => null))?.ok ?? false)
    .toBe(true);
}

/** Variant of the SYNTHETIC product analytics aggregates served by the mock (default `ok`). */
export async function analyticsVariant(name: string) {
  await fetch(`${OPS}/__analytics?name=${name}`);
}

/** How many reads of the private analytics endpoint the mock has received. */
export async function analyticsHits(): Promise<number> {
  return Number(await (await fetch(`${OPS}/__analytics-hits`)).text());
}

/** Records CSP violations so every test can assert the strict policy breaks nothing. */
async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    const store: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = store;
    document.addEventListener("securitypolicyviolation", (event) => {
      store.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
}

export async function cspViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
}

export async function signIn(page: Page, email: string, sub: string) {
  await identity(email, sub);
  await page.goto("/ingresar");
  await continueWithTestProvider(page);
  // The OAuth round trip ends on the panel or back on the sign-in page with an error.
  await page.waitForURL(/\/panel$|\/ingresar\?error=/);
}

/** Opens the panel with the stored session of the project role; fails if it was not accepted. */
export async function openPanel(page: Page) {
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/panel$/);
}

export async function continueWithTestProvider(page: Page) {
  const button = page.getByRole("button", { name: "Continuar con Proveedor de prueba" });
  await expect(button).toBeEnabled();
  await button.click();
}

export async function axe(page: Page) {
  // Audit a settled page: right after a server action React may be mid-commit (Firefox has shown
  // a transient empty <title> then). A page whose title never appears still fails here.
  await page.waitForLoadState("load");
  await expect(page).toHaveTitle(/\S/);
  // A colour transition still running (a theme just switched) would be read half-way by axe.
  // Only finite animations are awaited (shimmer and spinners never end), for at most 2 s.
  await page.evaluate(async () => {
    const finite = () =>
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY)
        .map((a) => a.finished.catch(() => undefined));
    const settle = Promise.all(finite()).then(() => Promise.all(finite()));
    await Promise.race([settle, new Promise((done) => setTimeout(done, 2000))]);
  });
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`),
  ).toEqual([]);
}

export async function newPage(browser: Browser) {
  // Explicitly anonymous: manual contexts would otherwise inherit the stored role session.
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await watchCsp(page);
  return page;
}

/** Every backoffice test starts from the full synthetic ops variant with CSP monitoring. */
export async function prepare(page: Page) {
  await variant("full");
  await analyticsVariant("ok");
  await watchCsp(page);
}

/**
 * The primary navigation of the shell: the sidebar on desktop, the drawer (opened first) below
 * 1024 px. Returns the visible "Principal" navigation landmark.
 */
export async function primaryNav(page: Page) {
  const opener = page.getByRole("button", { name: "Abrir menú" });
  if (await opener.isVisible()) await opener.click();
  const nav = page.getByRole("navigation", { name: "Principal" });
  await expect(nav).toBeVisible();
  return nav;
}
