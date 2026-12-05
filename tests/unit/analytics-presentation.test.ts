import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import ts from "@typescript/typescript6";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseAnalyticsReport } from "../../src/features/analytics/adapters/validate.ts";
import { defaultSelection } from "../../src/features/analytics/domain/report.ts";

// Native Node does not parse JSX. Compile the real owned presentation modules, without a server;
// `#shared/*` subpath imports resolve natively through package.json `imports`.
const sourceRoot = new URL("../../src/", import.meta.url).href;
const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith(sourceRoot) && url.endsWith(".tsx"))
      return {
        format: "module",
        shortCircuit: true,
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
        }).outputText,
      };
    return nextLoad(url, context);
  },
});
const { AnalyticsReport } = await import("../../src/features/analytics/presentation/report.tsx");
hooks.deregister();
const fixture = JSON.parse(
  readFileSync(
    new URL("../../contracts/analytics/product-analytics.example.json", import.meta.url),
    "utf8",
  ),
).report;

test("real report markup distinguishes synthetic and production-class data with accessible tables", () => {
  for (const synthetic of [true, false]) {
    const report = parseAnalyticsReport({ ...fixture, synthetic }, fixture.selection);
    const html = renderToStaticMarkup(
      createElement(AnalyticsReport, {
        reading: { status: "available", report },
        view: { selection: report.selection, measure: "page_views" },
      }),
    );
    assert.ok(
      html.includes(
        synthetic ? "Datos sintéticos." : "Datos clasificados como producción por la API.",
      ),
    );
    assert.equal(html.includes("Datos sintéticos."), synthetic);
    assert.equal((html.match(/<table\b/g) ?? []).length, 3);
    assert.equal((html.match(/<caption\b/g) ?? []).length, 3);
    assert.ok(html.includes("Esta vista no activa la"));
    assert.ok(html.includes("Puede haber agregados históricos con país"));
  }
});
test("real production country markup retains merged withholding and discloses config uncertainty", () => {
  const report = parseAnalyticsReport(
    {
      ...fixture,
      synthetic: false,
      country_collection: "trusted_proxy_header",
      countries: [
        { code: "AR", count: 5 },
        { code: "withheld", count: 4 },
      ],
    },
    fixture.selection,
  );
  const html = renderToStaticMarkup(
    createElement(AnalyticsReport, {
      reading: { status: "available", report },
      view: { selection: report.selection, measure: "page_views" },
    }),
  );
  assert.ok(html.includes('<th scope="row"'));
  assert.ok(html.includes("AR"));
  assert.ok(html.includes("menos de 3 por país"));
  assert.ok(html.includes("Esta vista no verifica el proxy ni la procedencia de cada evento"));
});
test("disabled and unavailable markup do not invent a dataset classification or counts", () => {
  for (const reading of [
    { status: "disabled" },
    { status: "unavailable", reason: "invalid_or_unreachable" },
  ] as const) {
    const html = renderToStaticMarkup(
      createElement(AnalyticsReport, {
        reading,
        view: { selection: defaultSelection, measure: "page_views" },
      }),
    );
    assert.ok(html.includes("Sin clasificación de datos disponible."));
    // The shell owns the only polite announcer; the page adds none. Only an error is an alert.
    assert.equal(html.includes('role="status"'), false);
    assert.equal(html.includes('role="alert"'), reading.status === "unavailable");
    assert.equal(html.includes("data-marker"), false);
    assert.equal(html.includes("Seleccionado"), false);
    assert.equal(html.includes("<table"), false);
    assert.equal(html.includes("Datos sintéticos."), false);
    assert.equal(html.includes("Datos clasificados como producción"), false);
  }
});

const emptyGrid = {
  available: true,
  visible_clicks: 0,
  withheld_clicks: 0,
  unselected_clicks: 0,
  cells: [],
};

const none = {
  grid: emptyGrid,
  first_observed_at: null,
  last_observed_at: null,
  totals: { page_views: 0, section_views: 0, public_clicks: 0 },
  daily: [],
  countries: [],
};
function markup(patch: Record<string, unknown>, selection = fixture.selection): string {
  const report = parseAnalyticsReport({ ...fixture, selection, ...patch }, selection);
  return renderToStaticMarkup(
    createElement(AnalyticsReport, {
      reading: { status: "available", report },
      view: { selection: report.selection, measure: "page_views" },
    }),
  );
}

test("grid states say what is known and never count withheld clicks", () => {
  const select = markup(
    { grid: { ...emptyGrid, available: false, unselected_clicks: 4 } },
    { ...fixture.selection, section_id: "all" },
  );
  assert.ok(select.includes("Elige una página y una sección concretas"));
  assert.equal(select.includes('<svg role="img" aria-label="Cuadrícula'), false);
  const quiet = markup(none);
  assert.ok(quiet.includes("No se recibieron clics en esta sección"));
  const withheld = markup({
    totals: { page_views: 0, section_views: 0, public_clicks: 2 },
    daily: [{ day: "2026-10-18", page_views: 0, section_views: 0, public_clicks: 2 }],
    countries: [{ code: "withheld", count: 2 }],
    grid: { ...emptyGrid, withheld_clicks: 2 },
  });
  assert.ok(withheld.includes("Hay clics, pero ninguna celda llega a 3"));
  assert.ok(withheld.includes("Reservados: menos de 3 por celda"));
  assert.equal(withheld.includes("Reservados: 2"), false);
  const published = markup({});
  assert.ok(published.includes("menos de 3 por celda: no se muestran ni se cuentan aquí"));
});

test("an empty report is words: no chart, no countries table, no marker", () => {
  const html = markup(none);
  assert.equal(html.includes("data-marker"), false);
  assert.ok(html.includes("Sin eventos"));
  assert.ok(html.includes("No hay días con eventos para dibujar."));
  assert.ok(html.includes("El país está desactivado en la configuración actual"));
  assert.equal(html.includes("<table"), false);
  const proxy = markup({ ...none, country_collection: "trusted_proxy_header" });
  assert.equal(proxy.includes("El país está desactivado en la configuración actual"), false);
});

test("a day without a row is told as no received events, never as zero", () => {
  const html = markup(
    {
      generated_at: "2026-10-18T12:00:00Z",
      start: "2026-10-01T00:00:00.000Z",
      end: "2026-11-01T00:00:00.000Z",
      selection: { ...fixture.selection, period: "month", route: "all", section_id: "all" },
      totals: { page_views: 2, section_views: 0, public_clicks: 0 },
      daily: [{ day: "2026-10-18", page_views: 2, section_views: 0, public_clicks: 0 }],
      countries: [{ code: "withheld", count: 2 }],
      grid: { ...emptyGrid, available: false },
    },
    { ...fixture.selection, period: "month", route: "all", section_id: "all" },
  );
  assert.ok(html.includes("Sin eventos recibidos"));
  assert.equal(html.includes("No disponible"), false);
});
