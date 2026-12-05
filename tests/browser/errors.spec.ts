import { expect, test } from "@playwright/test";
import { axe, OWNER_STATE, openPanel, prepare, SHOTS, variant } from "./support.ts";

// Signed in once by auth.setup.ts through the fake IdP; no per-test OAuth round trip.
test.use({ storageState: OWNER_STATE });

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

test("missing data is shown as not available, never as zero", async ({ page }, info) => {
  await variant("missing");
  await openPanel(page);
  // Resumen: the verdict says so in words and no figure is shown as zero.
  await expect(page.getByTestId("stamp")).toHaveAttribute("data-status", "critical");
  await expect(page.getByTestId("sentence")).toContainText("no puede responder ahora");
  await expect(page.getByTestId("sentence")).toContainText("No disponible");
  await expect(page.getByTestId("kpi-budget")).toContainText("No disponible");
  await expect(page.getByTestId("review")).toContainText("El catálogo no está disponible");
  await expect(page.getByTestId("week")).toContainText("Todavía no hay días con registros");
  // The detail routes keep their own honest empty states.
  await page.goto("/panel/catalogo");
  await expect(page.getByText("Sin catálogo válido")).toBeVisible();
  await page.goto("/panel/consumo");
  await expect(
    page.getByText(/No disponible: la API no informó el estado del presupuesto/),
  ).toBeVisible();
  await expect(page.getByText(/No disponible: todavía no hay días con registros/)).toBeVisible();
  await axe(page);
  if (info.project.name === "chromium")
    await page.screenshot({ path: `${SHOTS}/desktop-missing-data.png`, fullPage: true });
});

test("an unreachable or rejecting API is reported without numbers", async ({ page }, info) => {
  await variant("down");
  await openPanel(page);
  const alert = page.getByRole("alert").filter({ hasText: "Métricas no disponibles" });
  await expect(alert).toContainText("rechazó la lectura");
  await expect(page.getByTestId("synthetic-banner")).toHaveCount(0);
  if (info.project.name === "chromium")
    await page.screenshot({ path: `${SHOTS}/desktop-unavailable.png`, fullPage: true });
});
