import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parseOpsSummary } from "../../src/features/operations/adapters/validate.ts";
import type { RecentRun } from "../../src/features/operations/domain/summary.ts";
import { keyAction } from "../../src/features/operations/presentation/runs/keys.ts";
import {
  DEFAULT_SORT,
  hasFilters,
  hrefFor,
  NO_FILTERS,
  nextSort,
  parseQuery,
  parseSort,
} from "../../src/features/operations/presentation/runs/query.ts";
import {
  codeMeaning,
  codeOptions,
  filterRuns,
  findRun,
  relatedRuns,
  slowThreshold,
  sortRuns,
  toRow,
} from "../../src/features/operations/presentation/runs/rows.ts";
import { runLine } from "../../src/features/operations/presentation/runs/run-line.ts";
import { CHIP } from "../../src/features/operations/presentation/runs/styles.ts";

const summary = parseOpsSummary(
  JSON.parse(readFileSync("contracts/ops/summary.fixture.json", "utf8")),
);
const known = { codes: ["budget_exhausted", "provider_unavailable"], slowAvailable: true };

function run(over: Partial<RecentRun>): RecentRun {
  return {
    id: "0000000000000001",
    startedAt: new Date("2026-10-05T12:00:00Z"),
    outcome: "completed",
    code: null,
    modelCall: true,
    replaced: false,
    language: "es",
    firstDeltaMs: 1000,
    totalMs: 5000,
    ...over,
  };
}

describe("query parsing", () => {
  it("accepts known values and ignores everything else", () => {
    const query = parseQuery(
      { resultado: "failed", codigo: "nope", idioma: ["en", "es"], lentas: "1", orden: "-total" },
      known,
    );
    assert.deepEqual(query, {
      resultado: "failed",
      codigo: null,
      idioma: "en",
      lentas: true,
      sort: { key: "total", desc: true },
    });
    assert.deepEqual(
      parseQuery({ resultado: "x", orden: "zzz", lentas: "yes" }, known),
      NO_FILTERS,
    );
    assert.equal(parseQuery({ lentas: "1" }, { ...known, slowAvailable: false }).lentas, false);
    assert.equal(parseQuery({ codigo: "budget_exhausted" }, known).codigo, "budget_exhausted");
    assert.deepEqual(parseQuery({ resultado: undefined }, known), NO_FILTERS);
  });

  it("parses sort in both directions and falls back to the default", () => {
    assert.deepEqual(parseSort("primer"), { key: "primer", desc: false });
    assert.deepEqual(parseSort("-hora"), DEFAULT_SORT);
    assert.deepEqual(parseSort("-"), DEFAULT_SORT);
    assert.deepEqual(parseSort(null), DEFAULT_SORT);
  });

  it("builds clean links and toggles sort", () => {
    assert.equal(hrefFor(NO_FILTERS), "/panel/ejecuciones");
    const query = {
      ...NO_FILTERS,
      resultado: "failed" as const,
      sort: { key: "total" as const, desc: true },
    };
    assert.equal(hrefFor(query), "/panel/ejecuciones?resultado=failed&orden=-total");
    assert.equal(
      hrefFor(
        { ...NO_FILTERS, codigo: "x", idioma: "es", lentas: true },
        { sort: { key: "primer", desc: false } },
      ),
      "/panel/ejecuciones?codigo=x&idioma=es&lentas=1&orden=primer",
    );
    assert.equal(hasFilters(NO_FILTERS), false);
    assert.equal(hasFilters(query), true);
    assert.deepEqual(nextSort(DEFAULT_SORT, "hora"), { key: "hora", desc: false });
    assert.deepEqual(nextSort(DEFAULT_SORT, "total"), { key: "total", desc: true });
    assert.deepEqual(nextSort(DEFAULT_SORT, "primer"), { key: "primer", desc: false });
    assert.deepEqual(nextSort({ key: "total", desc: true }, "primer"), {
      key: "primer",
      desc: false,
    });
  });
});

describe("rows", () => {
  const runs = [
    run({
      id: "a",
      startedAt: new Date("2026-10-05T12:00:00Z"),
      totalMs: 9000,
      firstDeltaMs: null,
    }),
    run({ id: "b", startedAt: new Date("2026-10-05T12:05:00Z"), totalMs: 3000, language: "en" }),
    run({
      id: "c",
      startedAt: new Date("2026-10-05T12:10:00Z"),
      outcome: "failed",
      code: "timeout",
      totalMs: 3000,
      firstDeltaMs: 500,
    }),
    run({
      id: "d",
      startedAt: new Date("2026-10-05T12:15:00Z"),
      outcome: "failed",
      code: "timeout",
      language: null,
    }),
  ];

  it("filters by every field and by the slow threshold", () => {
    const ids = (query: Parameters<typeof filterRuns>[1], threshold: number | null = null) =>
      filterRuns(runs, query, threshold).map((item) => item.id);
    assert.deepEqual(ids(NO_FILTERS), ["a", "b", "c", "d"]);
    assert.deepEqual(ids({ ...NO_FILTERS, resultado: "failed" }), ["c", "d"]);
    assert.deepEqual(ids({ ...NO_FILTERS, codigo: "timeout" }), ["c", "d"]);
    assert.deepEqual(ids({ ...NO_FILTERS, idioma: "en" }), ["b"]);
    assert.deepEqual(ids({ ...NO_FILTERS, lentas: true }, 6000), ["a"]);
    assert.deepEqual(ids({ ...NO_FILTERS, lentas: true }, null), []);
  });

  it("sorts with missing values last in both directions and newest first on ties", () => {
    const order = (key: "hora" | "primer" | "total", desc: boolean) =>
      sortRuns(runs, { key, desc }).map((item) => item.id);
    assert.deepEqual(order("hora", true), ["d", "c", "b", "a"]);
    assert.deepEqual(order("hora", false), ["a", "b", "c", "d"]);
    assert.deepEqual(order("total", true), ["a", "d", "c", "b"]);
    assert.deepEqual(order("primer", false), ["c", "d", "b", "a"]);
    assert.deepEqual(order("primer", true), ["d", "b", "c", "a"]);
    assert.deepEqual(
      sortRuns([runs[0] as RecentRun, runs[0] as RecentRun], DEFAULT_SORT).length,
      2,
    );
    assert.equal(
      sortRuns([run({ firstDeltaMs: null }), run({ firstDeltaMs: null })], {
        key: "primer",
        desc: true,
      }).length,
      2,
    );
  });

  it("relates runs by code, newest first, and finds runs by id", () => {
    assert.deepEqual(
      relatedRuns(runs, runs[2] as RecentRun).map((item) => item.id),
      ["d"],
    );
    assert.deepEqual(relatedRuns(runs, runs[0] as RecentRun), []);
    assert.equal(relatedRuns(runs, runs[2] as RecentRun, 0).length, 0);
    assert.equal(findRun(runs, "b")?.id, "b");
    assert.equal(findRun(runs, "zz"), null);
    assert.deepEqual(codeOptions(runs), ["timeout"]);
  });

  it("describes known codes in Spanish and never guesses an unknown one", () => {
    assert.equal(codeMeaning("budget_exhausted"), "Se alcanzó el presupuesto");
    assert.equal(codeMeaning("something_new"), "Código sin descripción");
  });

  it("derives the slow threshold from the 24 h window and builds display rows", () => {
    assert.equal(slowThreshold(summary), 11800);
    assert.equal(slowThreshold({ ...summary, windows: [] }), null);
    const row = toRow(summary.recent[0] as RecentRun, "gpt-test", 5000);
    assert.equal(row.href, "/panel/ejecuciones/269e0d37f2a74de4");
    assert.equal(row.time, "5 oct, 08:58");
    assert.match(row.utc, /11:58:00 UTC$/);
    assert.equal(row.model, "gpt-test");
    assert.equal(row.slow, true);
    const refused = toRow(
      run({
        modelCall: false,
        outcome: "refused",
        code: "budget_exhausted",
        language: null,
        firstDeltaMs: null,
        totalMs: 0,
      }),
      null,
      null,
    );
    assert.equal(refused.model, "Sin llamada al modelo");
    assert.equal(refused.codeMeaning, "Se alcanzó el presupuesto");
    assert.equal(refused.language, "—");
    assert.equal(refused.firstText, "No disponible");
    assert.equal(toRow(run({}), null, null).model, "No disponible");
  });
});

describe("RunLine geometry", () => {
  const base = { outcome: "completed" as const, modelCall: true };
  it("places the first-text mark on the 0..100 axis", () => {
    const line = runLine({ ...base, firstMs: 780, totalMs: 3120 });
    assert.equal(line.kind, "timed");
    assert.equal(line.kind === "timed" && line.first, 25);
    assert.match(line.twin, /Primer texto a 780 ms\. Fin a 3,1 s\./);
  });
  it("never draws a missing first text as zero", () => {
    const line = runLine({ ...base, firstMs: null, totalMs: 3000 });
    assert.equal(line.kind === "timed" && line.first, null);
    assert.match(line.twin, /no disponible/);
  });
  it("keeps marks on the axis for odd data and zero totals", () => {
    assert.equal(
      (runLine({ ...base, firstMs: 9000, totalMs: 3000 }) as { first: number }).first,
      100,
    );
    assert.equal((runLine({ ...base, firstMs: 10, totalMs: 0 }) as { first: number }).first, 0);
  });
  it("flags a first text after the end and says so in the twin", () => {
    const line = runLine({ ...base, firstMs: 5000, totalMs: 3000 });
    assert.equal(line.kind === "timed" && line.late, true);
    assert.match(line.twin, /figura después del fin/);
    const ok = runLine({ ...base, firstMs: 3000, totalMs: 3000 });
    assert.equal(ok.kind === "timed" && ok.late, false);
  });
  it("gives a refused run a single mark", () => {
    const line = runLine({ outcome: "refused", modelCall: false, firstMs: null, totalMs: 0 });
    assert.equal(line.kind, "refused");
    assert.match(line.twin, /Rechazada antes de responder/);
  });
});

describe("filter chips", () => {
  it("show their state through aria-current, not colour alone", () => {
    assert.match(CHIP, /aria-\[current=true\]/);
  });
});

describe("table keys", () => {
  const key = (over: Partial<Parameters<typeof keyAction>[0]>) =>
    keyAction({
      key: "x",
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      typing: false,
      onRow: true,
      ...over,
    });
  it("maps J, K and Enter and leaves everything else alone", () => {
    assert.equal(key({ key: "j" }), "next");
    assert.equal(key({ key: "K" }), "prev");
    assert.equal(key({ key: "Enter" }), "peek");
    assert.equal(key({ key: "Enter", onRow: false }), null);
    assert.equal(key({ key: "Enter", metaKey: true }), "route");
    assert.equal(key({ key: "Enter", ctrlKey: true, onRow: false }), "route");
    assert.equal(key({ key: "j", altKey: true }), null);
    assert.equal(key({ key: "j", typing: true }), null);
    assert.equal(key({ key: "g" }), null);
  });
});
