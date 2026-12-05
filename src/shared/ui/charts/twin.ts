import type { ChartRow } from "./columns.ts";

export type TwinRow = { head: string; cells: string[] };

/** Table rows of a chart: the same values, `null` written as `unavailable`, never as zero. */
export function twinRows(
  rows: readonly ChartRow[],
  format: (value: number) => string,
  unavailable: string,
): TwinRow[] {
  return rows.map((row) => ({
    head: row.label,
    cells: row.values.map((value) => (value === null ? unavailable : format(value))),
  }));
}
