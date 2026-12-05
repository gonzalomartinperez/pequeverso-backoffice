import { CircleAlert, Info } from "lucide-react";
import { es } from "#shared/i18n/es.ts";
import { Badge } from "#shared/ui/badge.tsx";
import { Callout } from "#shared/ui/callout.tsx";
import { Section } from "#shared/ui/sections.tsx";
import type { AnalyticsReading } from "../application/ports.ts";
import type { View } from "../domain/filters.ts";
import { FilterBar } from "./filters.tsx";
import { Countries, Daily, Grid, Totals } from "./panels.tsx";
import { classify } from "./view-model.ts";

type Report = Extract<AnalyticsReading, { status: "available" }>["report"];

const LEAD = {
  synthetic: es.analytics.syntheticData,
  production: es.analytics.productionData,
  unknown: es.analytics.unclassifiedData,
} as const;

function Disabled() {
  return (
    <Callout tone="info" data-testid="analytics-disabled">
      <Info aria-hidden="true" />
      <div>
        <p className="font-extrabold text-ink">{es.analytics.status.disabledTitle}</p>
        <p>{es.analytics.status.disabled}</p>
        <p className="mt-1 text-muted">{es.analytics.status.disabledNote}</p>
      </div>
    </Callout>
  );
}

function Unavailable() {
  return (
    <Callout tone="danger" role="alert" data-testid="analytics-unavailable">
      <CircleAlert aria-hidden="true" />
      <div>
        <p className="font-extrabold text-ink">{es.analytics.status.unavailableTitle}</p>
        <p>{es.analytics.status.unavailable}</p>
        <p className="mt-1 text-muted">{es.analytics.status.unavailableNote}</p>
      </div>
    </Callout>
  );
}

/** Actividad del sitio (design playbook 10.4): received-event aggregates, never visitor data. */
export function AnalyticsReport({ reading, view }: { reading: AnalyticsReading; view: View }) {
  const report: Report | null = reading.status === "available" ? reading.report : null;
  const kind = classify(report);
  const suffix = report
    ? ` ${report.synthetic ? es.analytics.localSuffix : es.analytics.productionSuffix}`
    : "";
  return (
    <div className="grid min-w-0 gap-6">
      <header className="flex min-w-0 flex-col gap-2">
        <h1 className="text-heading text-ink">
          {es.analytics.title}
          {suffix}
        </h1>
        <div>
          <Badge
            tone={kind.kind === "synthetic" ? "quiet" : "chip"}
            data-testid="classification"
            data-kind={kind.kind}
          >
            {kind.label}
          </Badge>
        </div>
        <p className="text-body text-copy">
          {LEAD[kind.kind]} {es.analytics.reportScope}
        </p>
      </header>
      {reading.status === "disabled" ? (
        <Disabled />
      ) : (
        <>
          <Section
            id="analytics-filters"
            title={es.analytics.filtersTitle}
            description={es.analytics.filtersDescription}
          >
            <FilterBar view={view} />
          </Section>
          {report ? (
            <>
              <Totals report={report} />
              <Daily report={report} view={view} />
              <Countries report={report} />
              <Grid report={report} />
            </>
          ) : (
            <Unavailable />
          )}
        </>
      )}
    </div>
  );
}
