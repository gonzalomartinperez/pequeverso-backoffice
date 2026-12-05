import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { Badge } from "#shared/ui/badge.tsx";
import { Section, TableRegion, td, th } from "#shared/ui/sections.tsx";
import { hasTrend, type OpsSummary } from "../../domain/summary.ts";
import { LazyDailyCharts } from "../daily-charts-lazy.tsx";
import { projection } from "./budget-model.ts";

export function Daily({ summary, now }: { summary: OpsSummary; now: Date }) {
  const rows = summary.daily;
  const projected = projection(summary, now);
  return (
    <Section
      id="daily"
      title={es.operations.daily.title}
      description={es.operations.daily.description}
    >
      {rows.length === 0 ? (
        <p className="text-small text-copy">{es.operations.daily.noReadings(f.UNAVAILABLE)}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {projected ? (
            <p className="text-small text-ink" data-testid="projection">
              <Badge tone="quiet">{es.consumo.projection.estimate}</Badge>{" "}
              {es.consumo.projection.sentence(projected)}{" "}
              <span className="text-copy">{es.consumo.projection.note}</span>
            </p>
          ) : null}
          {hasTrend(rows) ? (
            <LazyDailyCharts
              rows={rows.map((row) => ({
                day: f.day(row.day),
                completed: row.completed,
                failed: row.failed,
                cancelled: row.cancelled,
                interrupted: row.interrupted,
                confirmed: row.confirmed == null ? null : Number(row.confirmed),
                estimated: row.estimated == null ? null : Number(row.estimated),
              }))}
            />
          ) : (
            <p className="text-small text-copy">{es.operations.daily.singleReading}</p>
          )}
          <TableRegion label={es.operations.daily.tableLabel}>
            <table className="w-full border-collapse">
              <caption className="sr-only">{es.operations.daily.tableCaption}</caption>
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
                  <th scope="col" className={th}>
                    {es.operations.runs.cancelled}
                  </th>
                  <th scope="col" className={th}>
                    {es.operations.runs.interrupted}
                  </th>
                  <th scope="col" className={th}>
                    {es.operations.runs.refused}
                  </th>
                  <th scope="col" className={th}>
                    {es.operations.budget.confirmed}
                  </th>
                  <th scope="col" className={th}>
                    {es.operations.budget.estimated}
                  </th>
                  <th scope="col" className={th}>
                    {es.operations.daily.tokenTotals}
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
                    <td className={td}>{f.count(row.cancelled)}</td>
                    <td className={td}>{f.count(row.interrupted)}</td>
                    <td className={td}>{f.count(row.refused)}</td>
                    <td className={td}>{f.usd(row.confirmed)}</td>
                    <td className={td}>{f.usd(row.estimated)}</td>
                    <td className={td}>
                      {f.tokens(row.inputTokens)} / {f.tokens(row.outputTokens)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableRegion>
        </div>
      )}
    </Section>
  );
}
