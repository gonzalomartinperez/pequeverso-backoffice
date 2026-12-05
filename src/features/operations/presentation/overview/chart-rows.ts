import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import type { ChartRow, ChartSeries } from "#shared/ui/charts/columns.ts";
import type { DailyRow } from "../../domain/summary.ts";

/** Most columns a daily chart draws (design playbook 8): the latest calendar days. */
export const MAX_DAYS = 45;
const DAY_MS = 86_400_000;

const emptyDay = (day: string): DailyRow => ({
  day,
  completed: null,
  failed: null,
  cancelled: null,
  interrupted: null,
  refused: null,
  confirmed: null,
  estimated: null,
  inputTokens: null,
  outputTokens: null,
  reasoningTokens: null,
});

/**
 * Every calendar day between the first and the last reading, in order. A day the API did not
 * report becomes an all-null row (a hatched gap in the chart), never a row of zeros.
 */
export function withGaps(rows: readonly DailyRow[], max = MAX_DAYS): DailyRow[] {
  const sorted = rows.toSorted((a, b) => a.day.localeCompare(b.day));
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) return [];
  const byDay = new Map(sorted.map((row) => [row.day, row]));
  const out: DailyRow[] = [];
  const end = Date.parse(`${last.day}T00:00:00Z`);
  const start = Math.max(Date.parse(`${first.day}T00:00:00Z`), end - (max - 1) * DAY_MS);
  for (let time = start; time <= end; time += DAY_MS) {
    const day = new Date(time).toISOString().slice(0, 10);
    out.push(byDay.get(day) ?? emptyDay(day));
  }
  return out;
}

/** The readings of the last `days` calendar days ending at the latest reading (not the last rows). */
export function lastDays(rows: readonly DailyRow[], days: number): DailyRow[] {
  const sorted = rows.toSorted((a, b) => a.day.localeCompare(b.day));
  const last = sorted.at(-1);
  if (!last) return [];
  const from = Date.parse(`${last.day}T00:00:00Z`) - (days - 1) * DAY_MS;
  return sorted.filter((row) => Date.parse(`${row.day}T00:00:00Z`) >= from);
}

/** Outcome series: status colours, each with its own pattern and the StatusPill glyph. */
export const RUN_SERIES: ChartSeries[] = [
  {
    key: "completed",
    label: es.operations.runs.completed,
    tone: "ok",
    pattern: "solid",
    glyph: "check",
  },
  {
    key: "failed",
    label: es.operations.runs.failed,
    tone: "critical",
    pattern: "diagonal",
    glyph: "cross",
  },
  {
    key: "cancelled",
    label: es.operations.runs.cancelled,
    tone: "unknown",
    pattern: "dots",
    glyph: "minus",
  },
  {
    key: "interrupted",
    label: es.operations.runs.interrupted,
    tone: "warn",
    pattern: "cross",
    glyph: "pause",
  },
];

/** Same hue as the rule: confirmed is solid, estimated is hatched. */
export const COST_SERIES: ChartSeries[] = [
  {
    key: "confirmed",
    label: es.operations.budget.confirmed,
    tone: "viz1",
    pattern: "solid",
    glyph: "check",
  },
  {
    key: "estimated",
    label: es.operations.budget.estimated,
    tone: "viz1",
    pattern: "diagonal",
    glyph: "tilde",
  },
];

const money = (value: string | null) => (value == null ? null : Number(value));
const key = (row: DailyRow) => ({ key: row.day, label: f.day(row.day) });

export function runChartRows(rows: readonly DailyRow[]): ChartRow[] {
  return withGaps(rows).map((row) => ({
    ...key(row),
    values: [row.completed, row.failed, row.cancelled, row.interrupted],
  }));
}

export function costChartRows(rows: readonly DailyRow[]): ChartRow[] {
  return withGaps(rows).map((row) => ({
    ...key(row),
    values: [money(row.confirmed), money(row.estimated)],
  }));
}
