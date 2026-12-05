import { expect, test } from "@playwright/test";
import { axe, cspViolations, OWNER_STATE, openPanel, prepare, SHOTS, variant } from "./support.ts";

// Signed in once by auth.setup.ts through the fake IdP; no per-test OAuth round trip.
test.use({ storageState: OWNER_STATE });

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

test("operations routes show their own heading and section", async ({ page }) => {
  for (const { path, title, section } of [
    { path: "/panel/ejecuciones", title: "Ejecuciones", section: "#recent-title" },
    { path: "/panel/consumo", title: "Consumo", section: "#daily-title" },
    { path: "/panel/catalogo", title: "Catálogo", section: "#catalog-title" },
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator(section)).toBeVisible();
  }
});

test("Consumo and Ejecuciones keep the budget, daily and run detail", async ({ page }) => {
  await page.goto("/panel/consumo");
  await expect(page.getByRole("heading", { name: "Presupuesto de 2026-10" })).toBeVisible();
  // The fixture deliberately reports a historical budget day: never imply it is today's spend.
  const budgetTable = page.getByRole("region", { name: "Gasto del mes y del día" });
  await expect(budgetTable.getByRole("columnheader", { name: /Día \(2026-10-05\)/ })).toBeVisible();
  await expect(budgetTable).not.toContainText("Hoy (");
  for (const [label, month, day] of [
    ["Con uso informado", "US$ 0,4123", "US$ 0,0612"],
    ["Estimado", "US$ 0,0180", "US$ 0,0000"],
    ["Pendiente", "US$ 0,0054", "US$ 0,0054"],
    ["Límite", "US$ 10,00", "US$ 1,00"],
  ] as const) {
    const row = budgetTable
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: label, exact: true }) });
    await expect(row.getByRole("cell")).toHaveText([month, day]);
  }
  await expect(
    page.getByRole("region", { name: "Presupuesto de 2026-10", exact: true }),
  ).toContainText("no la factura del proveedor");
  await expect(
    page.getByTestId("chart-runs").locator(".recharts-bar-rectangle").first(),
  ).toBeVisible();
  await expect(
    page.getByTestId("chart-cost").locator(".recharts-bar-rectangle").first(),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Actividad diaria en tabla" }).getByRole("row"),
  ).toHaveCount(8);
  await axe(page);
  await page.goto("/panel/ejecuciones");
  await expect(page.getByRole("heading", { name: "Solicitudes · Últimas 24 horas" })).toBeVisible();
  await expect(page.getByText("Rechazadas antes de responder").first()).toBeVisible();
});

test("technical observation stays honest, accessible and separate from provider availability @mobile", async ({
  page,
}, info) => {
  await openPanel(page);
  await page.getByText("Diagnóstico técnico y configuración", { exact: true }).click();
  const technical = page.getByRole("region", { name: "Estado técnico" });
  const fixtureNotice = technical.getByTestId("telemetry-fixture-banner");
  await expect(fixtureNotice).toContainText("Proveedor de prueba (fixture)");
  await expect(fixtureNotice).toContainText("La muestra informa HTTP y recursos del proceso");
  await expect(fixtureNotice).toContainText(
    "no acredita disponibilidad de OpenAI ni calidad del modelo",
  );
  await expect(technical).toContainText("API preparada");
  await expect(technical).toContainText("Proveedor: sin comprobar");
  await expect(technical).toContainText("0 / 4 ejecuciones activas");
  await technical.locator("summary").click();
  await expect(technical.getByText("Memoria RSS del proceso").locator("..")).toContainText(
    "No disponible",
  );
  await expect(technical).toContainText("no incluyen fallos SSE enviados dentro de HTTP 200");
  await axe(page);
  expect(await cspViolations(page)).toEqual([]);
  const html = await page.content();
  expect(html).not.toContain("test-observability-token-separate");
  expect(html).not.toContain("test-ops-read-token");
  if (info.project.name === "chromium")
    await page.screenshot({ path: `${SHOTS}/desktop-telemetry-detail.png`, fullPage: true });
});

test("disabled or invalid optional telemetry preserves valid legacy spend and runs", async ({
  page,
}) => {
  await openPanel(page);
  for (const name of ["telemetry-off", "telemetry-invalid"]) {
    await variant(name);
    await page.goto("/panel");
    await page.getByText("Diagnóstico técnico y configuración", { exact: true }).click();
    const technical = page.getByRole("region", { name: "Estado técnico" });
    await expect(technical).toContainText("No disponible");
    // The legacy reading still drives the answers when only telemetry is missing.
    await expect(page.getByTestId("kpi-budget")).toContainText("US$ 8,56");
    await expect(page.getByTestId("kpi-completed")).toContainText("52");
  }
});

test("private machine metrics require a separate bearer and expose no credentials", async ({
  request,
}) => {
  const path = "/internal/v1/ops/metrics";
  expect((await request.get(path)).status()).toBe(401);
  expect((await request.get(path, { headers: { Authorization: "Bearer wrong" } })).status()).toBe(
    401,
  );
  const response = await request.get(path, {
    headers: { Authorization: "Bearer test-observability-token-separate-000000000000" },
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  const metrics = await response.text();
  expect(metrics).toContain("pequeverso_backoffice_operation_total");
  expect(metrics).toContain("pequeverso_backoffice_process_resident_memory_bytes");
  expect(metrics).not.toMatch(
    /owner@example|test-ops-read-token|test-observability-token|invitacion|8237/,
  );
});
