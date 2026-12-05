import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import * as f from "#shared/lib/format.ts";
import { TableRegion, td, th } from "#shared/ui/sections.tsx";
import { type DailyRow, hasTrend } from "../../domain/summary.ts";
import { LazyDailyCharts } from "../daily-charts-lazy.tsx";
import { chartRows } from "./chart-rows.ts";

const DAYS = 7;

/** The existing runs chart for now (owned SVG arrives with M5.7) plus its table twin. */
export function WeekPanel({ daily }: { daily: DailyRow[] }) {
  const rows = daily.slice(-DAYS);
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="week">
      <h2 className="text-card-title">{es.resumen.week.title}</h2>
      <p className="mt-1 text-compact text-sys-fg-muted">{es.resumen.week.description}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-compact text-sys-fg-secondary">{es.resumen.week.none}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {hasTrend(rows) ? (
            <LazyDailyCharts rows={chartRows(rows)} runsOnly />
          ) : (
            <p className="text-compact">{es.operations.daily.singleReading}</p>
          )}
          <details>
            <summary className="min-h-6 cursor-pointer text-compact text-sys-fg-link underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-sys-ring">
              {es.resumen.week.asTable}
            </summary>
            <div className="mt-2">
              <TableRegion label={es.resumen.week.tableCaption}>
                <table className="w-full border-collapse">
                  <caption className="sr-only">{es.resumen.week.tableCaption}</caption>
                  <thead>
                    <tr>
                      <th scope="col" className={th}>
                        {es.operations.daily.dayUtc}
                      </th>
                      <th scope="col" className={th}>
                        {es.operations.runs.completed}
                      </th>
                      <th scope="col" className={th}>
                        {es.operations.runs.failed}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.day}>
                        <th scope="row" className={`${td} text-left font-extrabold`}>
                          {f.day(row.day)}
                        </th>
                        <td className={td}>{f.count(row.completed)}</td>
                        <td className={td}>{f.count(row.failed)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableRegion>
            </div>
          </details>
        </div>
      )}
    </KitCard>
  );
}
