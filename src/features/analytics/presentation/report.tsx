import { es } from "#shared/i18n/es.ts";
import { Heatmap } from "#shared/ui/charts/heatmap.tsx";
import { Facts, Section, TableRegion, td, th } from "#shared/ui/sections.tsx";
import type { AnalyticsReading } from "../application/ports.ts";
import type { Selection } from "../domain/report.ts";
import { AnalyticsFilters } from "./filters.tsx";

const number = (value: number) => value.toLocaleString("es");
const countryNames = new Intl.DisplayNames(["es"], { type: "region" });
const messages = {
  disabled: es.analytics.status.disabled,
  invalid_selection: es.analytics.status.invalidSelection,
  unavailable: es.analytics.status.unavailable,
};
type Report = Extract<AnalyticsReading, { status: "available" }>["report"];

function titleSuffix(report: Report | null): string {
  if (!report) return "";
  return report.synthetic ? ` ${es.analytics.localSuffix}` : ` ${es.analytics.productionSuffix}`;
}

function dataLead(report: Report | null): string {
  if (!report) return `${es.analytics.unclassifiedData} `;
  return report.synthetic ? `${es.analytics.syntheticData} ` : `${es.analytics.productionData} `;
}

function countryLabel(code: string): string {
  if (code === "unknown") return es.analytics.unknownCountry;
  if (code === "withheld") return es.analytics.withheldCountries;
  return `${countryNames.of(code) ?? code} (${code})`;
}

export function AnalyticsReport({
  reading,
  selection,
}: {
  reading: AnalyticsReading;
  selection: Selection;
}) {
  const report = reading.status === "available" ? reading.report : null;
  return (
    <div className="grid min-w-0 gap-6">
      <header>
        <h1 className="text-heading text-sys-fg">
          {es.analytics.title}
          {titleSuffix(report)}
        </h1>
        <p className="mt-2 text-body text-sys-fg-secondary">
          {dataLead(report)}
          {es.analytics.reportScope}
        </p>
      </header>
      <Section id="analytics-filters" title={es.analytics.filtersTitle}>
        <AnalyticsFilters key={Object.values(selection).join("|")} selection={selection} />
        <p className="mt-3 text-small text-sys-fg-muted">{es.analytics.filtersDescription}</p>
      </Section>
      {!report ? (
        <p
          role="status"
          className="rounded-card border border-sys-line bg-sys-surface-raised p-5 text-sys-fg-secondary"
        >
          {reading.status === "available" ? "" : messages[reading.status]}
        </p>
      ) : (
        <ReportBody report={report} />
      )}
    </div>
  );
}

function ReportBody({ report }: { report: Report }) {
  return (
    <>
      <Section
        id="analytics-counts"
        title={es.analytics.receivedEvents}
        description={es.analytics.intervalDescription(
          report.start,
          report.end,
          report.partial ? es.analytics.currentInterval : es.analytics.pastInterval,
        )}
      >
        <Facts
          items={[
            { term: es.analytics.pageViews, value: number(report.totals.page_views) },
            { term: es.analytics.sectionViews, value: number(report.totals.section_views) },
            {
              term: es.analytics.pointerClicks,
              value: number(report.totals.public_clicks),
              hint: es.analytics.pointerClicksHint,
            },
          ]}
        />
        <p className="mt-4 text-small text-sys-fg-muted">
          {es.analytics.observedEvents(
            report.first_observed_at ?? es.analytics.noRecords,
            report.last_observed_at ?? es.analytics.noRecords,
          )}
        </p>
        {report.totals.page_views + report.totals.section_views + report.totals.public_clicks ===
        0 ? (
          <p className="mt-3 text-body">{es.analytics.noReceivedEvents}</p>
        ) : null}
      </Section>
      <Section id="analytics-calendar" title={es.analytics.utcCalendar}>
        <TableRegion label={es.analytics.dailyEvents}>
          <table className="w-full">
            <caption className="p-3 text-left text-small">{es.analytics.dailyCaption}</caption>
            <thead>
              <tr>
                {[
                  es.analytics.dayUtc,
                  es.analytics.pageViews,
                  es.analytics.exposures,
                  es.analytics.pointerClicks,
                ].map((label) => (
                  <th key={label} scope="col" className={th}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.daily.map((day) => (
                <tr key={day.day}>
                  <th scope="row" className={td}>
                    {day.day}
                  </th>
                  <td className={td}>{number(day.page_views)}</td>
                  <td className={td}>{number(day.section_views)}</td>
                  <td className={td}>{number(day.public_clicks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableRegion>
      </Section>
      <Section
        id="analytics-country"
        title={es.analytics.eventsByCountry}
        description={
          report.country_collection === "disabled"
            ? es.analytics.countryCollectionDisabled
            : es.analytics.countryCollectionProxy
        }
      >
        <TableRegion label={es.analytics.countryGroups}>
          <table className="w-full">
            <caption className="p-3 text-left text-small">{es.analytics.countryCaption}</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  {es.analytics.group}
                </th>
                <th scope="col" className={th}>
                  {es.analytics.events}
                </th>
              </tr>
            </thead>
            <tbody>
              {report.countries.map((row) => (
                <tr key={row.code}>
                  <th scope="row" className={td}>
                    {countryLabel(row.code)}
                  </th>
                  <td className={td}>{number(row.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableRegion>
      </Section>
      <Section
        id="analytics-grid"
        title={es.analytics.clickGrid}
        description={es.analytics.clickGridDescription}
      >
        {!report.grid.available ? (
          <p>{es.analytics.selectGrid}</p>
        ) : (
          <Heatmap
            id="click-grid"
            label={es.analytics.clickGrid}
            columns={8}
            rows={8}
            cells={report.grid.cells.map((cell) => ({
              x: cell.x,
              y: cell.y,
              state: "value" as const,
              value: cell.count,
            }))}
            twin={{
              caption: es.analytics.gridCaption,
              headLabel: es.analytics.gridCell,
              valueLabel: es.analytics.pointerClicks,
            }}
          />
        )}
        <p className="mt-4 text-small text-sys-fg-secondary">
          {es.analytics.gridCounts(
            number(report.grid.visible_clicks),
            number(report.grid.withheld_clicks),
            number(report.grid.unselected_clicks),
          )}
        </p>
      </Section>
    </>
  );
}
