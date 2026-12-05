import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import fc from "fast-check";
import {
  buildColumns,
  type ChartSeries,
  GLYPH_SIZE,
  labelStride,
  PLOT,
} from "../../src/shared/ui/charts/columns.ts";
import {
  HEAT_STEPS,
  heatLabel,
  heatLegend,
  heatMax,
  heatStep,
} from "../../src/shared/ui/charts/heatmap.ts";
import { niceTicks, scale } from "../../src/shared/ui/charts/scale.ts";
import { twinRows } from "../../src/shared/ui/charts/twin.ts";

const series: ChartSeries[] = [
  { key: "a", label: "A", tone: "ok", pattern: "solid", glyph: "check" },
  { key: "b", label: "B", tone: "critical", pattern: "diagonal", glyph: "cross" },
];
const row = (key: string, values: (number | null)[]) => ({ key, label: key, values });

describe("tick generation", () => {
  it("picks nice steps", () => {
    assert.deepEqual(niceTicks(52, 4, true), { top: 60, ticks: [0, 20, 40, 60] });
    assert.deepEqual(niceTicks(0.1, 4), { top: 0.1, ticks: [0, 0.025, 0.05, 0.075, 0.1] });
    assert.deepEqual(niceTicks(0), { top: 1, ticks: [0, 0.25, 0.5, 0.75, 1] });
    assert.deepEqual(niceTicks(3, 4, true), { top: 3, ticks: [0, 1, 2, 3] });
    assert.deepEqual(niceTicks(Number.NaN, 4, true).ticks, [0, 1]);
    assert.ok(niceTicks(1e9, 1e9).ticks.length <= 61);
    assert.deepEqual(niceTicks(-5, 0).ticks.at(0), 0);
  });

  it("covers the maximum with ascending ticks from zero (property)", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1e-6, max: 1e7, noNaN: true }),
        fc.integer({ min: 2, max: 8 }),
        fc.boolean(),
        (max, count, integer) => {
          const { top, ticks } = niceTicks(max, count, integer);
          assert.equal(ticks[0], 0);
          assert.equal(ticks.at(-1), top);
          assert.ok(top >= max * (1 - 1e-9));
          assert.ok(ticks.every((t, i) => i === 0 || t > (ticks[i - 1] ?? 0)));
          assert.ok(ticks.length <= count * 2 + 2);
          if (integer) assert.ok(ticks.every(Number.isInteger));
        },
      ),
      { numRuns: 200 },
    );
  });

  it("scale stays inside its range", () => {
    assert.equal(scale(5, 10, 100), 50);
    assert.equal(scale(50, 10, 100), 100);
    assert.equal(scale(-1, 10, 100), 0);
    assert.equal(scale(1, 0, 100), 0);
  });
});

describe("column model", () => {
  const plot = PLOT.height - PLOT.top - PLOT.bottom;

  it("stacks series bottom-up and sizes bars against the axis top", () => {
    const model = buildColumns({ series, rows: [row("d1", [30, 10])], integer: true });
    const [column] = model.columns;
    assert.equal(model.ticks.at(-1)?.value, 40);
    assert.equal(column?.total, 40);
    const [a, b] = column?.bars ?? [];
    assert.equal(a?.height, plot * 0.75);
    assert.equal(b?.height, plot * 0.25);
    assert.equal(b?.y, (a?.y ?? 0) - (b?.height ?? 0));
    assert.deepEqual(model.peak, { label: "d1", total: 40 });
  });

  it("draws a missing day as a hatched gap, never as a zero bar", () => {
    const model = buildColumns({
      series,
      rows: [row("d1", [5, 1]), row("d2", [null, null]), row("d3", [0, 0])],
    });
    const [, missing, zero] = model.columns;
    assert.equal(missing?.missing, true);
    assert.equal(missing?.bars.length, 0);
    assert.equal(missing?.gaps[0]?.height, plot);
    assert.equal(missing?.total, null);
    assert.equal(zero?.missing, false);
    assert.equal(zero?.gaps.length, 0);
    assert.equal(model.missingDays, 1);
  });

  it("marks a partly missing stack with a gap stub above the known part", () => {
    const [column] = buildColumns({ series, rows: [row("d1", [10, null])] }).columns;
    assert.equal(column?.bars.length, 1);
    assert.equal(column?.gaps.length, 1);
    assert.ok((column?.gaps[0]?.y ?? 0) < (column?.bars[0]?.y ?? 0));
  });

  it("groups series side by side and gaps only the missing one", () => {
    const [column] = buildColumns({
      series,
      layout: "grouped",
      rows: [row("d1", [4, null])],
    }).columns;
    assert.equal(column?.bars.length, 1);
    assert.equal(column?.gaps.length, 1);
    assert.ok((column?.gaps[0]?.x ?? 0) > (column?.bars[0]?.x ?? 0));
  });

  it("keeps a tiny non-zero value visible and adds a glyph only where it fits", () => {
    const model = buildColumns({ series, rows: [row("d1", [1, 1000])] });
    const [small, big] = model.columns[0]?.bars ?? [];
    assert.ok((small?.height ?? 0) >= 1.5);
    assert.equal(small?.glyph, false);
    assert.ok((big?.height ?? 0) > GLYPH_SIZE);
    assert.equal(big?.glyph, true);
  });

  it("places the optional marker on the same scale and extends the axis to it", () => {
    const model = buildColumns({
      series,
      rows: [row("d1", [10, 0])],
      marker: { value: 100, label: "Límite" },
    });
    assert.equal(model.ticks.at(-1)?.value, 100);
    assert.equal(model.marker?.y, PLOT.top);
    assert.equal(buildColumns({ series, rows: [] }).columns.length, 0);
  });

  it("thins x labels as columns grow", () => {
    assert.deepEqual(
      [4, 7, 16, 17, 45].map((n) => labelStride(n).narrow),
      [1, 2, 4, 6, 10],
    );
    assert.deepEqual(
      [7, 16, 17, 24, 45].map((n) => labelStride(n).wide),
      [1, 1, 2, 3, 3],
    );
  });

  it("treats non-finite and negative values as not available, never zero", () => {
    const [column] = buildColumns({ series, rows: [row("d1", [Number.NaN, -3])] }).columns;
    assert.equal(column?.missing, true);
    assert.equal(column?.bars.length, 0);
    const model = buildColumns({
      series,
      rows: [row("d1", [Number.POSITIVE_INFINITY, 5])],
      marker: { value: Number.NaN, label: "x" },
    });
    assert.equal(model.marker, null);
    assert.equal(model.columns[0]?.total, 5);
  });

  it("flags a stack with a missing series as a partial (lower-bound) total", () => {
    const [partial, whole] = buildColumns({
      series,
      rows: [row("d1", [4, null]), row("d2", [4, 1])],
    }).columns;
    assert.equal(partial?.partial, true);
    assert.equal(whole?.partial, false);
  });

  it("writes the table twin with the same values and 'No disponible' for gaps", () => {
    assert.deepEqual(
      twinRows([row("d1", [3, null])], (v) => `#${v}`, "No disponible"),
      [{ key: "d1", head: "d1", cells: ["#3", "No disponible"] }],
    );
  });
});

describe("heatmap model", () => {
  it("shrinks cell text with the digits and compacts above 999", () => {
    assert.deepEqual(heatLabel(7), { text: "7", size: 3.6 });
    assert.deepEqual(heatLabel(412), { text: "412", size: 3 });
    assert.deepEqual(heatLabel(1234), { text: "1,2 k", size: 2.4 });
    assert.deepEqual(heatLabel(12_000), { text: "12 k", size: 2.4 });
  });

  it("uses five steps and never maps a positive value to nothing", () => {
    assert.equal(HEAT_STEPS, 5);
    assert.deepEqual(
      [1, 2, 5, 6, 10].map((v) => heatStep(v, 10)),
      [1, 1, 3, 3, 5],
    );
    assert.equal(heatStep(0.001, 10), 1);
    assert.equal(heatStep(5, 0), 1);
  });

  it("lists integer ranges that cover every value once (property)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 500 }), (max) => {
        const legend = heatLegend(max);
        for (let v = 1; v <= max; v++) {
          const hits = legend.filter((e) => v >= e.from && v <= e.to);
          assert.equal(hits.length, 1);
          assert.equal(hits[0]?.step, heatStep(v, max));
        }
      }),
      { numRuns: 100 },
    );
  });

  it("takes the maximum over published cells only", () => {
    assert.equal(
      heatMax([
        { x: 0, y: 0, state: "value", value: 4 },
        { x: 1, y: 0, state: "withheld", value: 99 },
      ]),
      4,
    );
  });
});

describe("server-only charts", () => {
  it("has no client component under src/shared/ui/charts", () => {
    for (const name of readdirSync("src/shared/ui/charts"))
      assert.equal(
        /^\s*["']use client["']/m.test(readFileSync(`src/shared/ui/charts/${name}`, "utf8")),
        false,
        name,
      );
  });
});

describe("dependencies", () => {
  it("does not ship Recharts", () => {
    const manifest = JSON.parse(readFileSync("package.json", "utf8"));
    const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
    assert.equal(names.includes("recharts"), false);
    assert.equal(
      readFileSync("package-lock.json", "utf8").includes("node_modules/recharts"),
      false,
    );
  });
});
