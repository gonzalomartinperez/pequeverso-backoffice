import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import * as f from "#shared/lib/format.ts";
import { ColumnChart } from "#shared/ui/charts/column-chart.tsx";
import { Heatmap } from "#shared/ui/charts/heatmap.tsx";
import { FilterChips } from "#shared/ui/filter-chips.tsx";
import { Section, TableRegion, td, th } from "#shared/ui/sections.tsx";
import { changed, measures, type View, viewHref } from "../domain/filters.ts";
import type { Report } from "../domain/report.ts";
import { countryRows, dailyRows, gridView, SERIES, type Tile, tiles, total } from "./view-model.ts";

function Tiles({ items }: { items: Tile[] }) {
  return (
    <ul
      aria-label={es.analytics.metricsLabel}
      className="m-0 grid min-w-0 list-none grid-cols-1 gap-4 p-0 sm:grid-cols-3"
    >
      {items.map((tile) => (
        <li key={tile.id} className="min-w-0" data-testid={`metric-${tile.id}`}>
          <KitCard surface="paper" padding="compact" className="h-full">
            <p className="text-label text-sys-fg-secondary">{tile.label}</p>
            <p className="mt-1 text-kpi tabular-nums">
              <span data-marker={tile.marker || undefined}>{tile.value}</span>
            </p>
            {tile.note ? <p className="mt-1 text-compact text-sys-fg-muted">{tile.note}</p> : null}
          </KitCard>
        </li>
      ))}
    </ul>
  );
}

export function Totals({ report }: { report: Report }) {
  return (
    <Section
      id="analytics-counts"
      title={es.analytics.receivedEvents}
      description={es.analytics.intervalDescription(
        report.start.slice(0, 10),
        report.end.slice(0, 10),
        report.partial ? es.analytics.currentInterval : es.analytics.pastInterval,
      )}
    >
      <div className="flex flex-col gap-4">
        <Tiles items={tiles(report)} />
        <p className="text-small text-copy" data-testid="coverage-note">
          {es.analytics.coverage}
        </p>
        <p className="text-small text-muted">
          {es.analytics.observedEvents(
            report.first_observed_at ?? es.analytics.noRecords,
            report.last_observed_at ?? es.analytics.noRecords,
          )}
        </p>
        {total(report) === 0 ? <p className="text-body">{es.analytics.noReceivedEvents}</p> : null}
      </div>
    </Section>
  );
}

export function Daily({ report, view }: { report: Report; view: View }) {
  const series = SERIES[view.measure];
  const rows = dailyRows(report, view.measure);
  return (
    <Section
      id="analytics-daily"
      title={es.analytics.daily.title}
      description={es.analytics.daily.description}
    >
      <div className="flex flex-col gap-4">
        <FilterChips
          label={es.analytics.daily.measure}
          chips={measures.map((measure) => ({
            id: measure,
            label: SERIES[measure].label,
            href: viewHref(changed(view, { measure })),
            active: view.measure === measure,
          }))}
        />
        {total(report) === 0 ? (
          <p className="text-small text-copy">{es.analytics.daily.empty}</p>
        ) : (
          <ColumnChart
            id="daily"
            testId="chart-daily"
            title={es.analytics.daily.chart(series.label)}
            series={[series]}
            rows={rows}
            integer
            format={f.count}
            twin={{
              caption: es.analytics.daily.caption(series.label),
              headLabel: es.analytics.daily.head,
            }}
          />
        )}
      </div>
    </Section>
  );
}

export function Countries({ report }: { report: Report }) {
  const rows = countryRows(report);
  return (
    <Section
      id="analytics-country"
      title={es.analytics.eventsByCountry}
      description={
        report.country_collection === "disabled"
          ? es.analytics.countryCollectionDisabled
          : es.analytics.countryCollectionProxy
      }
    >
      {rows.length === 0 ? (
        <p className="text-small text-copy" data-testid="countries-empty">
          {report.country_collection === "disabled"
            ? es.analytics.countryCollectionOff
            : es.analytics.daily.empty}
        </p>
      ) : (
        <TableRegion label={es.analytics.countryLabel}>
          <table className="w-full border-collapse" data-testid="countries">
            <caption className="sr-only">{es.analytics.countryCaption}</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  {es.analytics.group}
                </th>
                <th scope="col" className={`${th} text-right`}>
                  {es.analytics.events}
                </th>
                <th scope="col" className={th}>
                  {es.analytics.shareOfEvents}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row" className={`${td} text-left font-extrabold`}>
                    {row.label}
                  </th>
                  <td className={`${td} text-right`}>{row.count}</td>
                  <td className={`${td} min-w-40`}>
                    <div className="flex items-center gap-2">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 100 3"
                        preserveAspectRatio="none"
                        className="h-2 min-w-20 flex-1"
                      >
                        <rect width="100" height="3" rx="1" className="fill-sys-surface-inset" />
                        <rect
                          width={Math.max(row.percent, 1)}
                          height="3"
                          rx="1"
                          className="fill-sys-viz-1"
                        />
                      </svg>
                      <span className="w-16 shrink-0 text-right">{row.share}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableRegion>
      )}
    </Section>
  );
}

export function Grid({ report }: { report: Report }) {
  const grid = gridView(report);
  return (
    <Section
      id="analytics-grid"
      title={es.analytics.clickGrid}
      description={es.analytics.clickGridDescription}
    >
      <div className="flex flex-col gap-3">
        {grid.kind === "select" ? <p>{es.analytics.selectGrid}</p> : null}
        {grid.kind === "empty" ? <p>{es.analytics.gridEmpty}</p> : null}
        {grid.kind === "withheld-only" ? (
          <p>{es.analytics.gridWithheldOnly(f.count(grid.withheld))}</p>
        ) : null}
        {grid.kind === "cells" ? (
          <>
            <Heatmap
              id="click-grid"
              label={es.analytics.clickGrid}
              columns={8}
              rows={8}
              cells={grid.cells}
              twin={{
                caption: es.analytics.gridCaption,
                headLabel: es.analytics.gridCell,
                valueLabel: es.analytics.pointerClicks,
              }}
            />
            {grid.withheld > 0 ? (
              <p className="text-small text-copy">
                {es.analytics.gridWithheldNote(f.count(grid.withheld))}
              </p>
            ) : null}
          </>
        ) : null}
        <p className="text-small text-copy">
          {es.analytics.gridCounts(
            f.count(report.grid.visible_clicks),
            f.count(report.grid.withheld_clicks),
            f.count(report.grid.unselected_clicks),
          )}
        </p>
      </div>
    </Section>
  );
}
