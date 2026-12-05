import * as f from "#shared/lib/format.ts";
import type { DailyRow } from "../../domain/summary.ts";
import type { ChartRow } from "../daily-charts.tsx";

/** Chart input from the validated daily rows; money and counts keep `null` as a gap. */
export function chartRows(rows: readonly DailyRow[]): ChartRow[] {
  return rows.map((row) => ({
    day: f.day(row.day),
    completed: row.completed,
    failed: row.failed,
    cancelled: row.cancelled,
    interrupted: row.interrupted,
    confirmed: row.confirmed == null ? null : Number(row.confirmed),
    estimated: row.estimated == null ? null : Number(row.estimated),
  }));
}
