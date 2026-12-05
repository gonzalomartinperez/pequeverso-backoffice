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
export const GLYPH_SIZE = 12;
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
  const { series, rows, layout = "stacked", integer = false, marker = null } = input;
  const plotHeight = PLOT.height - PLOT.top - PLOT.bottom;
  const baseline = PLOT.height - PLOT.bottom;
  const slot = PLOT.width / Math.max(rows.length, 1);
  const stat = (values: (number | null)[]) =>
    layout === "stacked" ? sum(values) : Math.max(0, ...values.map((v) => v ?? 0));
  const highest = Math.max(0, ...rows.map((r) => stat(r.values)), marker?.value ?? 0);
  const { top, ticks } = niceTicks(highest, 4, integer);
  const unit = (value: number) => scale(value, top, plotHeight);
  const bandWidth = slot * 0.72;

  const columns = rows.map((row, index): Column => {
    const x0 = index * slot + (slot - bandWidth) / 2;
    const known = row.values.filter((v): v is number => v !== null);
    const missing = known.length === 0;
    const bars: Bar[] = [];
    const gaps: Gap[] = [];
    if (missing) gaps.push({ x: x0, y: PLOT.top, width: bandWidth, height: plotHeight });
    else if (layout === "stacked") {
      let cursor = baseline;
      series.forEach((s, i) => {
        const value = row.values[i];
        if (value == null || value <= 0) return;
        const height = Math.max(unit(value), MIN_BAR);
        cursor -= height;
        bars.push({
          series: s,
          value,
          x: x0,
          y: cursor,
          width: bandWidth,
          height,
          glyph: height >= GLYPH_SIZE + 2 && bandWidth >= GLYPH_SIZE + 2,
        });
      });
      if (row.values.some((v) => v === null))
        gaps.push({ x: x0, y: cursor - STUB, width: bandWidth, height: STUB });
    } else {
      const width = bandWidth / series.length;
      series.forEach((s, i) => {
        const value = row.values[i];
        const x = x0 + i * width;
        if (value == null) {
          gaps.push({ x, y: PLOT.top, width: width - 1, height: plotHeight });
          return;
        }
        if (value <= 0) return;
        const height = Math.max(unit(value), MIN_BAR);
        bars.push({
          series: s,
          value,
          x,
          y: baseline - height,
          width: width - 1,
          height,
          glyph: height >= GLYPH_SIZE + 2 && width - 1 >= GLYPH_SIZE + 2,
        });
      });
    }
    const total = missing ? null : stat(row.values);
    return {
      row,
      center: ((index + 0.5) * slot * 100) / PLOT.width,
      topPct:
        total === null ? 0 : (unit(total) * 100) / PLOT.height + (PLOT.bottom * 100) / PLOT.height,
      total,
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
      pct: ((PLOT.bottom + unit(value)) * 100) / PLOT.height,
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
  const wide = count <= 16 ? 1 : count <= 31 ? 2 : 4;
  const narrow = count <= 4 ? 1 : count <= 8 ? 2 : count <= 16 ? 4 : 8;
  return { wide, narrow };
}
