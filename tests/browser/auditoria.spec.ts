import { expect, type Page, request, test } from "@playwright/test";
import { axe, newPage, OWNER_STATE, prepare, signIn, VIEWER_STATE } from "./support.ts";

test.use({ storageState: OWNER_STATE });

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

const attemptOf = (info: { project: { name: string }; repeatEachIndex: number; retry: number }) =>
  `${info.project.name}-${info.repeatEachIndex}-${info.retry}`;
const BASE = "http://localhost:3241";
const AUDIT = "/panel/accesos/auditoria";
const EXPORT = "/panel/accesos/auditoria/export";

async function invite(page: Page, email: string) {
  await page.goto("/panel/accesos");
  await page.getByLabel("E-mail verificado de la persona").fill(email);
  await page.getByRole("button", { name: "Crear invitación" }).click();
  await expect(page.getByTestId("invitation-link")).toBeVisible();
}

async function openAudit(page: Page, query = "") {
  await page.goto(`${AUDIT}${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Auditoría" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const scheme of ["light", "dark"] as const)
  for (const width of [1440, 390] as const)
    test(`auditoria has no axe violations, ${scheme} ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await openAudit(page);
      await expect(
        page.getByRole("list", { name: "Eventos" }).getByRole("listitem").first(),
      ).toBeVisible();
      await axe(page);
      // The expanded row is part of the audited states.
      await page.locator("summary").first().click();
      await axe(page);
    });

test("the audit is append-only: a notice, relative time with absolute time on hover, nothing to edit @mobile", async ({
  page,
}, info) => {
  const email = `audit-${attemptOf(info)}@example.test`;
  await invite(page, email);
  await openAudit(page);
  await expect(page.getByText("Estos eventos solo se agregan, nunca se editan.")).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: `creó una invitación para ${email}` });
  await expect(row).toHaveCount(1);
  const time = row.locator("time");
  await expect(time).toHaveAttribute("title", /UTC$/);
  await expect(time).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
  await row.locator("summary").click();
  await expect(row).toContainText("Fecha (UTC)");
  await expect(row.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /editar|eliminar|borrar/i })).toHaveCount(0);
});

test("filters live in the URL and narrow the list; clearing them restores it @mobile", async ({
  page,
}, info) => {
  const email = `filter-${attemptOf(info)}@example.test`;
  await invite(page, email);
  await openAudit(page);
  await page.getByLabel("Acción").selectOption("invitation_revoked");
  await page.getByLabel("Quién (e-mail)").fill("owner@example.test");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page).toHaveURL(/accion=invitation_revoked/);
  await expect(page).toHaveURL(/quien=owner%40example\.test/);
  await expect(page.getByRole("heading", { level: 1, name: "Auditoría" })).toBeVisible();
  await expect(page.getByText(`creó una invitación para ${email}`)).toHaveCount(0);
  // An actor that does not exist, and a range with no events, say so and offer to clear.
  await openAudit(page, "?quien=nadie-existe&desde=2001-01-01&hasta=2001-01-02");
  await expect(page.getByText("Ningún evento coincide con los filtros.")).toBeVisible();
  await page.getByRole("link", { name: "Quitar filtros" }).click();
  await expect(page).toHaveURL((url) => url.pathname === AUDIT && url.search === "");
  await expect(page.getByText(`creó una invitación para ${email}`)).toBeVisible();
  // A tampered cursor is refused with an alert, not a crash.
  await openAudit(page, "?cursor=not-a-cursor");
  await expect(page.getByText("No se pudo completar")).toBeVisible();
});

test("the owner's CSV is private, never cached and neutralises formulas", async ({
  page,
}, info) => {
  const email = `=cmd-${attemptOf(info)}@example.test`;
  await invite(page, email);
  const response = await page.request.get(`${EXPORT}?quien=owner@example.test`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/csv");
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["content-disposition"]).toMatch(
    /^attachment; filename="auditoria-\d{4}-\d{2}-\d{2}\.csv"$/,
  );
  // UTF-8 byte order mark first (spreadsheets), then the header row.
  expect([...(await response.body()).subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const body = (await response.text()).replace(/^\ufeff/, "");
  expect(body.startsWith('"at_utc","action","actor","subject","actor_id","subject_id"\r\n')).toBe(
    true,
  );
  expect(body).toContain(`"'=cmd-${attemptOf(info)}@example.test"`);
  expect(body).not.toContain(`,"=cmd`);
});

test("the audit and its CSV are owner-only: viewers and anonymous callers are redirected", async ({
  browser,
}) => {
  const viewer = await request.newContext({ baseURL: BASE, storageState: VIEWER_STATE });
  for (const path of [AUDIT, EXPORT]) {
    const response = await viewer.get(path);
    expect(new URL(response.url()).pathname).toBe("/panel");
    expect(response.headers()["content-type"] ?? "").not.toContain("text/csv");
  }
  await viewer.dispose();
  const anonymous = await newPage(browser);
  try {
    for (const path of [AUDIT, EXPORT]) {
      const response = await anonymous.request.get(`${BASE}${path}`);
      expect(new URL(response.url()).pathname).toBe("/ingresar");
      expect(response.headers()["content-type"] ?? "").not.toContain("text/csv");
    }
  } finally {
    await anonymous.context().close();
  }
});

test("sessions list this device, show only a network prefix and end the others", async ({
  browser,
  page,
}) => {
  // A second owner session from another browser context.
  const other = await newPage(browser);
  try {
    await signIn(other, "owner@example.test", "owner");
    await page.goto("/panel/accesos");
    const sessions = page.getByRole("list", { name: "Lista de sesiones" });
    await expect(sessions.getByText("Esta sesión", { exact: true })).toHaveCount(1);
    // Behind a proxy the address is a /24 or /48 prefix; without one Better Auth stores none.
    await expect(sessions.getByText(/^Red (no disponible|.+\/(24|48))$/).first()).toBeVisible();
    expect(await sessions.textContent()).not.toMatch(
      /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b(?!\/)/,
    );
    const rows = sessions.getByRole("listitem");
    await expect.poll(() => rows.count()).toBeGreaterThan(1);
    const revokeAll = page.getByRole("button", { name: "Cerrar todas las demás" });
    await expect(revokeAll).toBeEnabled();
    await revokeAll.click();
    const dialog = page.getByRole("dialog", { name: "¿Cerrar las demás sesiones?" });
    await dialog.getByRole("button", { name: "Cerrar todas las demás", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(rows).toHaveCount(1);
    await expect(page.getByText("No hay otras sesiones abiertas.")).toBeVisible();
    await expect(page.locator("#sessions-title")).toBeFocused();
    // The other browser lost its session on its next request; this one is still signed in.
    await other.goto("/panel");
    await expect(other).toHaveURL(/\/ingresar/);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
  } finally {
    await other.context().close();
  }
});

test("a single other session can be ended from its row", async ({ browser, page }) => {
  // Start from this session alone (other specs also sign the owner in), then add exactly one.
  await page.goto("/panel/accesos");
  const leftovers = page.getByRole("button", { name: "Cerrar todas las demás" });
  if (!(await page.getByText("No hay otras sesiones abiertas.").isVisible())) {
    await leftovers.click();
    await page
      .getByRole("dialog", { name: "¿Cerrar las demás sesiones?" })
      .getByRole("button", { name: "Cerrar todas las demás", exact: true })
      .click();
    await expect(page.getByText("No hay otras sesiones abiertas.")).toBeVisible();
  }
  const other = await newPage(browser);
  try {
    await signIn(other, "owner@example.test", "owner");
    await page.goto("/panel/accesos");
    const sessions = page.getByRole("list", { name: "Lista de sesiones" });
    const row = sessions
      .getByRole("listitem")
      .filter({ hasNot: page.getByText("Esta sesión", { exact: true }) })
      .first();
    const trigger = row.getByRole("button", { name: /^Cerrar sesión/ });
    await expect(trigger).toBeEnabled();
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "¿Cerrar esta sesión?" });
    await dialog.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(
      sessions
        .getByRole("listitem")
        .filter({ hasNot: page.getByText("Esta sesión", { exact: true }) }),
    ).toHaveCount(0);
    await other.goto("/panel");
    await expect(other).toHaveURL(/\/ingresar/);
  } finally {
    await other.context().close();
  }
});

test("a keyboard-focused row is never hidden under the sticky filter bar", async ({
  page,
}, info) => {
  // Enough events to scroll, whatever ran before.
  for (const n of [1, 2, 3]) await invite(page, `focus-${n}-${attemptOf(info)}@example.test`);
  await page.setViewportSize({ width: 1440, height: 500 });
  await openAudit(page);
  const rows = page.locator("summary");
  await expect.poll(() => rows.count()).toBeGreaterThan(5);
  const bar = page.getByRole("form", { name: "Filtrar la auditoría" });
  for (const index of [3, -1]) {
    await rows.nth(index).focus();
    await expect
      .poll(async () => {
        const top = (await bar.boundingBox())?.y ?? 0;
        const barBottom = top + ((await bar.boundingBox())?.height ?? 0);
        const row = await rows.nth(index).boundingBox();
        return row ? row.y >= barBottom - 1 : false;
      })
      .toBe(true);
  }
});
