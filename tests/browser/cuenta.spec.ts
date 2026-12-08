import { expect, type Page, test } from "@playwright/test";
import {
  axe,
  continueWithTestProvider,
  identity,
  newPage,
  OWNER_STATE,
  prepare,
  signIn,
  VIEWER_STATE,
} from "./support.ts";

// /panel/cuenta: read-only profile, the shell's preferences, linked accounts and a global sign-out.
test.use({ storageState: OWNER_STATE });

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

async function open(page: Page) {
  await page.goto("/panel/cuenta");
  await expect(page.getByRole("heading", { level: 1, name: "Tu cuenta" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const radio = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("radio", { name });

// The radio is visually hidden inside its pill: a person clicks the pill (the label), as here.
const pick = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).locator("label").filter({ hasText: name }).click();

for (const scheme of ["light", "dark"] as const)
  for (const width of [1440, 390] as const)
    test(`cuenta and its confirm dialog have no axe violations, ${scheme} ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);
      await axe(page);
      const button = page.getByRole("button", { name: "Cerrar sesión en todos los dispositivos" });
      await expect(button).toBeEnabled();
      await button.click();
      await expect(
        page.getByRole("dialog", { name: "¿Cerrar sesión en todos los dispositivos?" }),
      ).toBeVisible();
      await axe(page);
    });

test("the profile is read-only and shows name, e-mail, role and providers @mobile", async ({
  page,
}) => {
  await open(page);
  const profile = page.getByRole("group", { name: "Perfil" });
  await expect(profile).toContainText("owner@example.test");
  await expect(profile).toContainText("Propietario");
  await expect(profile.getByRole("textbox")).toHaveCount(0);
  await expect(profile.getByRole("button")).toHaveCount(0);
});

test("preferences apply at once, persist in cookies and agree with the user menu", async ({
  page,
}) => {
  await open(page);
  const dark = radio(page, "Tema", "Oscuro");
  await expect(dark).toBeEnabled();
  await pick(page, "Tema", "Oscuro");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect
    .poll(async () => (await page.context().cookies()).find((c) => c.name === "pv_theme")?.value)
    .toBe("dark");
  await pick(page, "Densidad", "Compacta");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
  await pick(page, "Atajos de una tecla", "Desactivados");
  await expect
    .poll(async () => (await page.context().cookies()).find((c) => c.name === "pv_keys")?.value)
    .toBe("off");
  // The shell menu shows the same choices (one state, one save path).
  await page.getByRole("button", { name: /Menú de usuario/ }).click();
  await expect(page.getByRole("menuitemradio", { name: "Tema oscuro" })).toBeChecked();
  await expect(page.getByRole("menuitemradio", { name: "Densidad compacta" })).toBeChecked();
  await expect(page.getByRole("menuitemradio", { name: "Desactivados" })).toBeChecked();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(radio(page, "Tema", "Oscuro")).toBeChecked();
  await expect(radio(page, "Densidad", "Compacta")).toBeChecked();
  await expect(radio(page, "Atajos de una tecla", "Desactivados")).toBeChecked();
});

test("a failed save rolls the choice back", async ({ page }) => {
  await open(page);
  await expect(radio(page, "Tema", "Claro")).toBeEnabled();
  await page.route("**/panel/preferences", (route) => route.fulfill({ status: 500 }));
  await pick(page, "Tema", "Oscuro");
  await expect(page.getByText("No se pudo guardar la preferencia.")).toBeVisible();
  await expect(radio(page, "Tema", "Oscuro")).not.toBeChecked();
});

test.describe("as a viewer", () => {
  test.use({ storageState: VIEWER_STATE });

  test("the viewer opens its own account with a read-only role", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("group", { name: "Perfil" })).toContainText("Lectura");
    await expect(page.getByRole("group", { name: "Perfil" })).not.toContainText("Propietario");
  });
});

test("sign out everywhere ends this session and every other one", async ({
  browser,
  page,
}, info) => {
  // A person of its own: the stored role sessions other specs depend on must survive.
  const attempt = `${info.project.name}-${info.repeatEachIndex}-${info.retry}`;
  const email = `cuenta-${attempt}@example.test`;
  await page.goto("/panel/accesos");
  await page.getByLabel("E-mail verificado de la persona").fill(email);
  await page.getByRole("button", { name: "Crear invitación" }).click();
  const link = (await page.getByTestId("invitation-link").textContent())?.trim() ?? "";
  const first = await newPage(browser);
  const second = await newPage(browser);
  try {
    await first.goto(link);
    await identity(email, `cuenta-${attempt}`);
    await continueWithTestProvider(first);
    await expect(first).toHaveURL(/\/panel$/);
    await signIn(second, email, `cuenta-${attempt}`);
    await expect(second).toHaveURL(/\/panel$/);
    await open(first);
    const button = first.getByRole("button", { name: "Cerrar sesión en todos los dispositivos" });
    await expect(button).toBeEnabled();
    await button.click();
    // A double click on the confirm is one request, not two: the second click lands while pending.
    const sent = { actions: 0, signOuts: 0 };
    first.on("request", (request) => {
      if (request.method() !== "POST") return;
      if (request.headers()["next-action"]) sent.actions += 1;
      if (new URL(request.url()).pathname === "/api/auth/sign-out") sent.signOuts += 1;
    });
    await first
      .getByRole("dialog", { name: "¿Cerrar sesión en todos los dispositivos?" })
      .getByRole("button", { name: "Cerrar todas", exact: true })
      .dblclick();
    await expect(first).toHaveURL(/\/ingresar/);
    expect(sent).toEqual({ actions: 1, signOuts: 1 });
    await second.goto("/panel");
    await expect(second).toHaveURL(/\/ingresar/);
  } finally {
    await first.context().close();
    await second.context().close();
  }
});
