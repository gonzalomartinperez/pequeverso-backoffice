import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { ChartTable } from "#shared/ui/charts/chart-table.tsx";
import { ColumnChart } from "#shared/ui/charts/column-chart.tsx";
import { twinRows } from "#shared/ui/charts/twin.ts";
import type { DailyRow } from "../domain/summary.ts";
import { COST_SERIES, costChartRows, RUN_SERIES, runChartRows } from "./overview/chart-rows.ts";

const cents = new Intl.NumberFormat("es", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Runs per day by outcome: owned server-rendered SVG, no client JavaScript. */
export function RunsChart({
  id,
  rows,
  valueLabels = false,
}: {
  id: string;
  rows: readonly DailyRow[];
  valueLabels?: boolean;
}) {
  return (
    <ColumnChart
      id={id}
      testId="chart-runs"
      title={es.operations.daily.runsChart}
      series={RUN_SERIES}
      rows={runChartRows(rows)}
      integer
      valueLabels={valueLabels}
      format={(value) => f.count(value)}
      twin={{ caption: es.operations.daily.runsTable, headLabel: es.operations.daily.dayUtc }}
    />
  );
}

/** Cost per day, confirmed and estimated stacked. */
export function CostChart({ id, rows }: { id: string; rows: readonly DailyRow[] }) {
  return (
    <ColumnChart
      id={id}
      testId="chart-cost"
      title={es.operations.daily.costChart}
      series={COST_SERIES}
      rows={costChartRows(rows)}
      format={(value) => f.usd(String(value))}
      tick={(value) => cents.format(value)}
      twin={{ caption: es.operations.daily.costTable, headLabel: es.operations.daily.dayUtc }}
    />
  );
}

/** The twin alone, for a single daily reading that is too little for a trend chart. */
export function RunsTable({ id, rows }: { id: string; rows: readonly DailyRow[] }) {
  return (
    <ChartTable
      id={id}
      caption={es.operations.daily.runsTable}
      headLabel={es.operations.daily.dayUtc}
      columns={RUN_SERIES.map((s) => s.label)}
      rows={twinRows(runChartRows(rows), (value) => f.count(value), f.UNAVAILABLE)}
    />
  );
}
