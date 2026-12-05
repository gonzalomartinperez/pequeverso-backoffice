import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import type { ChartRow, ChartSeries } from "#shared/ui/charts/columns.ts";
import type { HeatCell } from "#shared/ui/charts/heatmap.ts";
import type { Measure } from "../domain/filters.ts";
import type { Report } from "../domain/report.ts";

const DAY_MS = 86_400_000;
const names = new Intl.DisplayNames(["es"], { type: "region" });

export type Classification = { kind: "synthetic" | "production" | "unknown"; label: string };

/** What the API says about the data class; never inferred from anything else. */
export function classify(report: Report | null): Classification {
  if (!report) return { kind: "unknown", label: es.analytics.badge.unknown };
  return report.synthetic
    ? { kind: "synthetic", label: es.analytics.badge.synthetic }
    : { kind: "production", label: es.analytics.badge.production };
}

export type Tile = {
  id: Measure;
  label: string;
  /** `empty` is written as words: a count of nothing received is not a measured zero. */
  value: string;
  note?: string;
  marker: boolean;
};

export const total = (report: Report): number =>
  report.totals.page_views + report.totals.section_views + report.totals.public_clicks;

/** The three counts of received events; only the first carries the gold marker. */
export function tiles(report: Report): Tile[] {
  const none = total(report) === 0;
  const text = (count: number) => (none ? es.analytics.noEvents : f.count(count));
  return [
    {
      id: "page_views",
      label: es.analytics.pageViews,
      value: text(report.totals.page_views),
      marker: !none,
    },
    {
      id: "section_views",
      label: es.analytics.sectionViews,
      value: text(report.totals.section_views),
      marker: false,
    },
    {
      id: "public_clicks",
      label: es.analytics.pointerClicks,
      value: text(report.totals.public_clicks),
      note: es.analytics.pointerClicksHint,
      marker: false,
    },
  ];
}

export const SERIES: Record<Measure, ChartSeries> = {
  page_views: {
    key: "page_views",
    label: es.analytics.pageViews,
    tone: "viz1",
    pattern: "solid",
    glyph: "check",
  },
  section_views: {
    key: "section_views",
    label: es.analytics.sectionViews,
    tone: "viz1",
    pattern: "diagonal",
    glyph: "tilde",
  },
  public_clicks: {
    key: "public_clicks",
    label: es.analytics.pointerClicks,
    tone: "viz1",
    pattern: "dots",
    glyph: "minus",
  },
};

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * Every UTC day of the interval up to the report instant (a partial interval has no future days).
 * A day the API sent no row for is `null`: a hatched gap and "No disponible" in the twin, never 0.
 */
export function dailyRows(report: Report, measure: Measure): ChartRow[] {
  const byDay = new Map(report.daily.map((row) => [row.day, row[measure]]));
  const start = Date.parse(report.start);
  const last = Math.min(Date.parse(report.end) - DAY_MS, Date.parse(report.generated_at));
  const rows: ChartRow[] = [];
  for (let time = start; time <= last; time += DAY_MS) {
    const day = isoDay(time);
    rows.push({ key: day, label: f.day(day), values: [byDay.get(day) ?? null] });
  }
  return rows;
}

export type CountryRow = {
  key: string;
  label: string;
  count: string;
  share: string;
  /** Bar length, 0-100, as a share of every received event. */
  percent: number;
};

function countryLabel(code: string): string {
  if (code === "unknown") return es.analytics.unknownCountry;
  if (code === "withheld") return es.analytics.withheldCountries;
  return `${names.of(code) ?? code} (${code})`;
}

/** Countries by size, then "no informado", then the merged small groups (always last). */
export function countryRows(report: Report): CountryRow[] {
  const sum = report.countries.reduce((all, row) => all + row.count, 0);
  const rank = (code: string) => (code === "withheld" ? 2 : code === "unknown" ? 1 : 0);
  return report.countries
    .toSorted(
      (a, b) => rank(a.code) - rank(b.code) || b.count - a.count || (a.code < b.code ? -1 : 1),
    )
    .map((row) => {
      const percent = sum > 0 ? (row.count / sum) * 100 : 0;
      return {
        key: row.code,
        label: countryLabel(row.code),
        count: f.count(row.count),
        share: f.pct(percent),
        percent,
      };
    });
}

export type GridView =
  | { kind: "select" }
  | { kind: "empty" }
  | { kind: "withheld-only"; withheld: number }
  | { kind: "cells"; cells: HeatCell[]; withheld: number };

/**
 * The 8x8 pointer grid. The contract names only cells of at least 3 clicks; the rest are a single
 * withheld total, so no cell is ever hatched or numbered for them individually.
 */
export function gridView(report: Report): GridView {
  const { grid } = report;
  if (!grid.available) return { kind: "select" };
  if (grid.cells.length > 0)
    return {
      kind: "cells",
      cells: grid.cells.map((cell) => ({
        x: cell.x,
        y: cell.y,
        state: "value",
        value: cell.count,
      })),
      withheld: grid.withheld_clicks,
    };
  return grid.withheld_clicks > 0
    ? { kind: "withheld-only", withheld: grid.withheld_clicks }
    : { kind: "empty" };
}
