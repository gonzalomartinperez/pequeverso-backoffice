import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import { type DailyRow, hasTrend } from "../../domain/summary.ts";
import { RunsChart, RunsTable } from "../daily-charts.tsx";
import { lastDays } from "./chart-rows.ts";

const DAYS = 7;

/** The last seven days of runs: owned SVG column chart with its table twin. */
export function WeekPanel({ daily }: { daily: DailyRow[] }) {
  const rows = lastDays(daily, DAYS);
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="week">
      <h2 className="text-card-title">{es.resumen.week.title}</h2>
      <p className="mt-1 text-compact text-sys-fg-muted">{es.resumen.week.description}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-compact text-sys-fg-secondary">{es.resumen.week.none}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {hasTrend(rows) ? (
            <RunsChart id="week-runs" rows={rows} valueLabels />
          ) : (
            <>
              <p className="text-compact">{es.operations.daily.singleReading}</p>
              <RunsTable id="week-runs" rows={rows} />
            </>
          )}
        </div>
      )}
    </KitCard>
  );
}
