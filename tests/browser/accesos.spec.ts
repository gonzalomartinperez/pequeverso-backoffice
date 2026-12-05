import { expect, type Page, test } from "@playwright/test";
import { axe, OWNER_STATE, prepare, primaryNav } from "./support.ts";

// /panel/accesos as the owner (stored session). Members: the owner (oneself, protected) and the
// viewer invited by auth.setup.ts, who the stored viewer session depends on: never removed here.
test.use({ storageState: OWNER_STATE });

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

const attemptOf = (info: { project: { name: string }; repeatEachIndex: number; retry: number }) =>
  `${info.project.name}-${info.repeatEachIndex}-${info.retry}`;

async function open(page: Page) {
  await page.goto("/panel/accesos");
  await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function invite(page: Page, email: string) {
  await page.getByLabel("E-mail verificado de la persona").fill(email);
  await page.getByRole("button", { name: "Crear invitación" }).click();
  await expect(page.getByTestId("invitation-link")).toBeVisible();
}

const invitationRow = (page: Page, email: string) =>
  page
    .getByRole("group", { name: "Invitaciones" })
    .getByRole("listitem")
    .filter({ hasText: email });

for (const scheme of ["light", "dark"] as const)
  for (const width of [1440, 390] as const)
    test(`accesos and its confirm dialog have no axe violations, ${scheme} ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);
      await axe(page);
      const members = page.getByRole("group", { name: "Cuentas con acceso" });
      const remove = members.getByRole("button", { name: /^Quitar acceso viewer-setup/ });
      await expect(remove).toBeEnabled();
      await remove.click();
      await expect(page.getByRole("dialog", { name: "¿Quitar el acceso?" })).toBeVisible();
      await axe(page);
    });

test("journey: from Resumen to a copied invitation link in at most 5 interactions and 30 s", async ({
  context,
  page,
  browserName,
}, info) => {
  if (browserName === "chromium")
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const email = `journey-${attemptOf(info)}@example.test`;
  await page.goto("/panel");
  await expect(page.getByRole("heading", { level: 1, name: "Resumen" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-shortcuts-ready", "true");
  const started = Date.now();
  let interactions = 0;
  const act = async (action: () => Promise<void>) => {
    interactions += 1;
    await action();
  };
  await act(async () =>
    (await primaryNav(page)).getByRole("link", { name: "Accesos", exact: true }).click(),
  );
  await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
  await act(() => page.getByLabel("E-mail verificado de la persona").fill(email));
  await act(() => page.getByRole("button", { name: "Crear invitación" }).click());
  await expect(page.getByTestId("invitation-link")).toBeVisible();
  await act(() => page.getByRole("button", { name: "Copiar enlace" }).click());
  await expect(
    page.getByRole("status").filter({ hasText: /Copiado|No se pudo copiar/ }),
  ).toBeVisible();
  expect(interactions).toBeLessThanOrEqual(5);
  expect(Date.now() - started).toBeLessThanOrEqual(30_000);
});

test("oneself is protected with an inline reason and no removal control @mobile", async ({
  page,
}) => {
  await open(page);
  const own = page
    .getByRole("group", { name: "Cuentas con acceso" })
    .getByRole("listitem")
    .filter({ hasText: "owner@example.test" });
  await expect(own).toContainText("No puedes quitar tu propio acceso.");
  await expect(own.getByRole("button")).toHaveCount(0);
});

test("an invitation shows its expiry, the secret warning and the real clipboard result, then is revoked", async ({
  context,
  page,
  browserName,
}, info) => {
  if (browserName === "chromium")
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const email = `revoke-${attemptOf(info)}@example.test`;
  await open(page);
  await invite(page, email);
  await expect(page.getByText("Este enlace es un secreto")).toBeVisible();
  const link = (await page.getByTestId("invitation-link").textContent())?.trim() ?? "";
  await page.getByRole("button", { name: "Copiar enlace" }).click();
  const status = page.getByRole("status").filter({ hasText: /Copiado|No se pudo copiar/ });
  await expect(status).toBeVisible();
  // The announcement reports what the clipboard answered, never an assumed success.
  if (browserName === "chromium") {
    await expect(status).toHaveText("Copiado");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  }
  const row = invitationRow(page, email);
  await expect(row).toContainText("Pendiente");
  await expect(row).toContainText(/Caduca en 4[78] h/);
  const trigger = row.getByRole("button", { name: `Revocar ${email}` });
  await expect(trigger).toBeEnabled();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "¿Revocar la invitación?" });
  // Revoking is reversible by inviting again, so it asks for a click, not for typing.
  await expect(dialog.getByTestId("confirm-input")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Revocar invitación", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(invitationRow(page, email)).toContainText("Revocada");
  await expect(invitationRow(page, email).getByRole("button")).toHaveCount(0);
  await expect(page.locator("#invitations-title")).toBeFocused();
  // One open invitation per e-mail still holds; a new one after revoking works.
  await invite(page, email);
  await expect(invitationRow(page, email).filter({ hasText: "Pendiente" })).toHaveCount(1);
});

test("rows stack in a narrow container and sit side by side in a wide one @mobile", async ({
  page,
}) => {
  const remove = (p: Page) =>
    p
      .getByRole("group", { name: "Cuentas con acceso" })
      .getByRole("button", { name: /^Quitar acceso viewer-setup/ });
  const email = (p: Page) =>
    p
      .getByRole("group", { name: "Cuentas con acceso" })
      .getByRole("listitem")
      .filter({ hasText: /viewer-setup/ })
      .locator("p")
      .first();
  for (const [width, stacked] of [
    [390, true],
    [1440, false],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await expect(remove(page)).toBeEnabled();
    await expect
      .poll(async () => {
        const [button, line] = [await remove(page).boundingBox(), await email(page).boundingBox()];
        return button && line ? button.y >= line.y + line.height - 1 : null;
      })
      .toBe(stacked);
  }
});

test("a very long e-mail wraps instead of overflowing at 320 px and at 200 percent text @mobile", async ({
  page,
}, info) => {
  const email = `${"a".repeat(44)}-${attemptOf(info)}@example.test`;
  await page.setViewportSize({ width: 320, height: 900 });
  await open(page);
  await invite(page, email);
  const row = invitationRow(page, email);
  await expect(row).toBeVisible();
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  await expect.poll(overflow).toBeLessThanOrEqual(0);
  await expect
    .poll(async () => ((await row.boundingBox())?.x ?? 0) + ((await row.boundingBox())?.width ?? 0))
    .toBeLessThanOrEqual(320);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expect.poll(overflow).toBeLessThanOrEqual(0);
});
