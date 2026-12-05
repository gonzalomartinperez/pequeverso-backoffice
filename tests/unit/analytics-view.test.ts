import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseAnalyticsReport } from "../../src/features/analytics/adapters/validate.ts";
import {
  changed,
  readView,
  sectionsOf,
  viewHref,
} from "../../src/features/analytics/domain/filters.ts";
import { defaultSelection, type Report } from "../../src/features/analytics/domain/report.ts";
import {
  classify,
  countryRows,
  dailyRows,
  gridView,
  tiles,
  total,
} from "../../src/features/analytics/presentation/view-model.ts";

const fixture = JSON.parse(
  readFileSync(
    new URL("../../contracts/analytics/product-analytics.example.json", import.meta.url),
    "utf8",
  ),
).report;

function report(patch: Record<string, unknown> = {}, selection = fixture.selection): Report {
  return parseAnalyticsReport({ ...fixture, selection, ...patch }, selection);
}
const empty = {
  first_observed_at: null,
  last_observed_at: null,
  totals: { page_views: 0, section_views: 0, public_clicks: 0 },
  daily: [],
  countries: [],
  grid: {
    available: true,
    visible_clicks: 0,
    withheld_clicks: 0,
    unselected_clicks: 0,
    cells: [],
  },
};

test("readView ignores unknown parameters and falls back per field", () => {
  assert.deepEqual(readView({}), { selection: defaultSelection, measure: "page_views" });
  const view = readView({
    period: "year",
    offset: "7",
    route: "/nope/",
    section_id: "hero",
    viewport_bucket: ["mobile", "tablet"],
    locale: "en",
    measure: "bogus",
    extra: "x",
  });
  assert.deepEqual(view.selection, {
    ...defaultSelection,
    section_id: "hero",
    viewport_bucket: "mobile",
  });
  assert.equal(view.measure, "page_views");
});

test("readView keeps a valid address and drops a section the page does not have", () => {
  const view = readView({
    period: "week",
    offset: "2",
    route: "/grafismo-fonetico/",
    section_id: "metodo",
    viewport_bucket: "desktop",
    measure: "public_clicks",
  });
  assert.deepEqual(view.selection, {
    period: "week",
    offset: 2,
    route: "/grafismo-fonetico/",
    section_id: "metodo",
    viewport_bucket: "desktop",
    locale: "es",
  });
  assert.equal(view.measure, "public_clicks");
  assert.equal(readView({ route: "/", section_id: "metodo" }).selection.section_id, "all");
  assert.equal(readView({ route: "all", section_id: "metodo" }).selection.section_id, "metodo");
});

test("changed resets a section the new page lacks and viewHref round-trips", () => {
  const base = readView({ route: "/", section_id: "leer" });
  const next = changed(base, { route: "/grafismo-fonetico/" });
  assert.equal(next.selection.section_id, "all");
  assert.equal(changed(base, { route: "all" }).selection.section_id, "leer");
  assert.equal(changed(base, { section_id: "hero" }).selection.section_id, "hero");
  assert.equal(changed(base, { measure: "section_views" }).measure, "section_views");
  assert.equal(changed(base, {}).measure, "page_views");
  const href = viewHref(changed(base, { period: "day", offset: 1 }));
  const params = Object.fromEntries(new URL(href, "http://x").searchParams);
  assert.deepEqual(readView(params), changed(base, { period: "day", offset: 1 }));
  assert.ok(href.startsWith("/panel/analitica?"));
  assert.ok(href.includes("locale=es"));
  assert.deepEqual(sectionsOf("/"), ["hero", "leer", "bebe", "preguntas"]);
  assert.equal(sectionsOf("all").length, 6);
});

test("classification comes only from the report", () => {
  assert.equal(classify(null).kind, "unknown");
  assert.equal(classify(report({ synthetic: true })).kind, "synthetic");
  assert.equal(classify(report({ synthetic: false })).kind, "production");
});

test("tiles carry one marker and never write a zero for no events", () => {
  const items = tiles(report());
  assert.deepEqual(
    items.map((tile) => [tile.id, tile.value, tile.marker]),
    [
      ["page_views", "2", true],
      ["section_views", "3", false],
      ["public_clicks", "4", false],
    ],
  );
  const none = report(empty);
  assert.equal(total(none), 0);
  for (const tile of tiles(none)) {
    assert.equal(tile.value, "Sin eventos");
    assert.equal(tile.marker, false);
  }
});

test("dailyRows marks days without a row as null up to the report instant", () => {
  const month = { ...fixture.selection, period: "month" };
  const rows = dailyRows(
    report(
      {
        generated_at: "2026-10-18T12:00:00Z",
        start: "2026-10-01T00:00:00.000Z",
        end: "2026-11-01T00:00:00.000Z",
        totals: { page_views: 5, section_views: 3, public_clicks: 4 },
        daily: [
          { day: "2026-10-02", page_views: 2, section_views: 1, public_clicks: 1 },
          { day: "2026-10-18", page_views: 3, section_views: 2, public_clicks: 3 },
        ],
        countries: [{ code: "unknown", count: 12 }],
        grid: { ...empty.grid, available: false, unselected_clicks: 4 },
      },
      { ...month, route: "all", section_id: "all" },
    ),
    "page_views",
  );
  // The 18th is the last day: a partial interval has no future days.
  assert.equal(rows.length, 18);
  assert.equal(rows.at(-1)?.key, "2026-10-18");
  assert.deepEqual(
    rows.filter((row) => row.values[0] !== null).map((row) => [row.key, row.values[0]]),
    [
      ["2026-10-02", 2],
      ["2026-10-18", 3],
    ],
  );
  assert.equal(rows[0]?.values[0], null);
});

test("dailyRows covers a whole past interval and picks the measure", () => {
  const past = { ...fixture.selection, period: "week", offset: 1, route: "all", section_id: "all" };
  const rows = dailyRows(
    report(
      {
        generated_at: "2026-10-18T12:00:00Z",
        start: "2026-10-05T00:00:00.000Z",
        end: "2026-10-12T00:00:00.000Z",
        partial: false,
        first_observed_at: "2026-10-06T10:00:00Z",
        last_observed_at: "2026-10-06T10:00:00Z",
        totals: { page_views: 1, section_views: 2, public_clicks: 0 },
        daily: [{ day: "2026-10-06", page_views: 1, section_views: 2, public_clicks: 0 }],
        countries: [{ code: "unknown", count: 3 }],
        grid: { ...empty.grid, available: false },
      },
      past,
    ),
    "section_views",
  );
  assert.equal(rows.length, 7);
  assert.equal(rows[0]?.key, "2026-10-05");
  assert.equal(rows[1]?.values[0], 2);
});

test("countryRows orders by size, then unknown, then withheld, with shares of the total", () => {
  const rows = countryRows(
    report({
      totals: { page_views: 5, section_views: 5, public_clicks: 4 },
      daily: [{ day: "2026-10-18", page_views: 5, section_views: 5, public_clicks: 4 }],
      countries: [
        { code: "AR", count: 3 },
        { code: "BR", count: 3 },
        { code: "CL", count: 4 },
        { code: "unknown", count: 3 },
        { code: "withheld", count: 1 },
      ],
    }),
  );
  assert.deepEqual(
    rows.map((row) => row.key),
    ["CL", "AR", "BR", "unknown", "withheld"],
  );
  assert.equal(rows[0]?.label, "Chile (CL)");
  assert.equal(Math.round(rows.reduce((all, row) => all + row.percent, 0)), 100);
  assert.equal(countryRows(report(empty)).length, 0);
});

test("gridView never turns withheld clicks into cells", () => {
  const unselected = { ...empty.grid, available: false, unselected_clicks: 4 };
  assert.equal(
    gridView(report({ grid: unselected }, { ...fixture.selection, section_id: "all" })).kind,
    "select",
  );
  const cells = gridView(report());
  assert.equal(cells.kind, "cells");
  if (cells.kind === "cells") {
    assert.deepEqual(cells.cells, [{ x: 2, y: 4, state: "value", value: 3 }]);
    assert.equal(cells.withheld, 1);
  }
  assert.equal(gridView(report(empty)).kind, "empty");
  const withheld = gridView(
    report({
      totals: { page_views: 0, section_views: 0, public_clicks: 2 },
      daily: [{ day: "2026-10-18", page_views: 0, section_views: 0, public_clicks: 2 }],
      countries: [{ code: "withheld", count: 2 }],
      grid: { ...empty.grid, withheld_clicks: 2 },
    }),
  );
  assert.deepEqual(withheld, { kind: "withheld-only", withheld: 2 });
});
