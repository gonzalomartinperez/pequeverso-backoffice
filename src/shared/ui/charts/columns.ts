import { niceTicks, scale } from "./scale.ts";

export type Tone = "ok" | "critical" | "unknown" | "warn" | "viz1";
export type Pattern = "solid" | "diagonal" | "cross" | "dots";
export type Glyph = "check" | "cross" | "minus" | "pause" | "tilde";
/** Colour is never the only channel: every series also has a pattern and a glyph. */
export type ChartSeries = {
  key: string;
  label: string;
  tone: Tone;
  pattern: Pattern;
  glyph: Glyph;
};
/** `values` follows the series order; `null` is "not available" and is never drawn as zero. */
export type ChartRow = { key: string; label: string; values: (number | null)[] };
export type Layout = "stacked" | "grouped";
export type Marker = { value: number; label: string };

/** viewBox of the plot: uniform scaling, so patterns and glyphs keep their shape. */
export const PLOT = { width: 600, height: 240, top: 16, bottom: 2 } as const;
/** Glyphs are drawn at 1.5x their 12-unit grid so they stay legible when the plot scales down. */
export const GLYPH_SCALE = 1.5;
export const GLYPH_SIZE = 12 * GLYPH_SCALE;
const MIN_BAR = 1.5;
const STUB = 14;

export type Bar = {
  series: ChartSeries;
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
  glyph: boolean;
};
/** Hatched area standing for a value that is not available. */
export type Gap = { x: number; y: number; width: number; height: number };
export type Column = {
  row: ChartRow;
  /** Centre of the slot, as a percentage of the plot width. */
  center: number;
  /** Top of the known stack, as a percentage of the plot height from the baseline. */
  topPct: number;
  total: number | null;
  bars: Bar[];
  gaps: Gap[];
  /** Every value missing: the whole slot is a gap. */
  missing: boolean;
  /** Some (not all) values missing: the total is a lower bound, never a complete total. */
  partial: boolean;
};
export type ColumnModel = {
  columns: Column[];
  ticks: { value: number; y: number; pct: number }[];
  baseline: number;
  marker: { y: number; label: string } | null;
  peak: { label: string; total: number } | null;
  missingDays: number;
};

const sum = (values: (number | null)[]) => values.reduce<number>((acc, v) => acc + (v ?? 0), 0);

export function buildColumns(input: {
  series: ChartSeries[];
  rows: ChartRow[];
  layout?: Layout;
  integer?: boolean | undefined;
  marker?: Marker | null | undefined;
}): ColumnModel {
  const { series, layout = "stacked", integer = false } = input;
  // A value that cannot be drawn honestly (not finite, negative) is "not available", never zero.
  const clean = (v: number | null | undefined) =>
    v === null || v === undefined || !Number.isFinite(v) || v < 0 ? null : v;
  const rows = input.rows.map((r) => ({ ...r, values: r.values.map(clean) }));
  const marker =
    input.marker && Number.isFinite(input.marker.value) && input.marker.value >= 0
      ? input.marker
      : null;
  const plotHeight = PLOT.height - PLOT.top - PLOT.bottom;
  const baseline = PLOT.height - PLOT.bottom;
  const slot = PLOT.width / Math.max(rows.length, 1);
  const stat = (values: (number | null)[]) =>
    layout === "stacked" ? sum(values) : Math.max(0, ...values.map((v) => v ?? 0));
  const highest = Math.max(0, ...rows.map((r) => stat(r.values)), marker?.value ?? 0);
  const { top, ticks } = niceTicks(highest, 4, integer);
  const unit = (value: number) => scale(value, top, plotHeight);
  const bandWidth = slot * 0.72;
  const heightPct = (units: number) => ((units + PLOT.bottom) * 100) / PLOT.height;

  const heightOf = (value: number) => Math.max(unit(value), MIN_BAR);
  const makeBar = (s: ChartSeries, value: number, x: number, width: number, y: number): Bar => {
    const height = heightOf(value);
    const top = y === baseline ? baseline - height : y - height;
    return {
      series: s,
      value,
      x,
      y: top,
      width,
      height,
      glyph: height >= GLYPH_SIZE + 2 && width >= GLYPH_SIZE + 2,
    };
  };

  const stacked = (row: ChartRow, x0: number, partial: boolean) => {
    const bars: Bar[] = [];
    const gaps: Gap[] = [];
    let cursor = baseline;
    series.forEach((s, i) => {
      const value = row.values[i];
      if (value == null || value <= 0) return;
      const bar = makeBar(s, value, x0, bandWidth, cursor);
      cursor = bar.y;
      bars.push(bar);
    });
    if (partial) gaps.push({ x: x0, y: cursor - STUB, width: bandWidth, height: STUB });
    return { bars, gaps };
  };
  const grouped = (row: ChartRow, x0: number) => {
    const bars: Bar[] = [];
    const gaps: Gap[] = [];
    const width = bandWidth / series.length - 1;
    series.forEach((s, i) => {
      const value = row.values[i];
      const x = x0 + i * (width + 1);
      if (value == null) gaps.push({ x, y: PLOT.top, width, height: plotHeight });
      else if (value > 0) bars.push(makeBar(s, value, x, width, baseline));
    });
    return { bars, gaps };
  };

  const columns = rows.map((row, index): Column => {
    const x0 = index * slot + (slot - bandWidth) / 2;
    const missing = row.values.every((v) => v === null);
    const partial = !missing && row.values.some((v) => v === null);
    const { bars, gaps } = missing
      ? {
          bars: [] as Bar[],
          gaps: [{ x: x0, y: PLOT.top, width: bandWidth, height: plotHeight }],
        }
      : layout === "stacked"
        ? stacked(row, x0, partial)
        : grouped(row, x0);
    const total = missing ? null : stat(row.values);
    return {
      row,
      center: ((index + 0.5) * slot * 100) / PLOT.width,
      topPct: heightPct(total === null ? 0 : unit(total)),
      total,
      partial,
      bars,
      gaps,
      missing,
    };
  });

  const best = columns.reduce<Column | null>(
    (acc, c) => (c.total !== null && (acc === null || c.total > (acc.total ?? 0)) ? c : acc),
    null,
  );
  return {
    columns,
    ticks: ticks.map((value) => ({
      value,
      y: baseline - unit(value),
      pct: heightPct(unit(value)),
    })),
    baseline,
    marker: marker ? { y: baseline - unit(marker.value), label: marker.label } : null,
    peak: best?.total ? { label: best.row.label, total: best.total } : null,
    missingDays: columns.filter((c) => c.missing).length,
  };
}

/**
 * Label thinning: show every `wide`-th label in a wide frame and every `narrow`-th in a narrow
 * one (the narrow frame is a container query in globals.css).
 */
export function labelStride(count: number): { wide: number; narrow: number } {
  const pick = (table: [number, number][], last: number) =>
    table.find(([max]) => count <= max)?.[1] ?? last;
  return {
    wide: pick(
      [
        [16, 1],
        [23, 2],
      ],
      3,
    ),
    narrow: pick(
      [
        [4, 1],
        [8, 2],
        [16, 4],
        [27, 6],
        [35, 8],
      ],
      10,
    ),
  };
}
