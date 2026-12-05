import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { LinkButton } from "#shared/ui/button.tsx";
import { Callout } from "#shared/ui/callout.tsx";
import type { OpsReading } from "../application/ports.ts";
import type { OpsSummary } from "../domain/summary.ts";

const UNAVAILABLE_READING: Record<Exclude<OpsReading, { status: "ok" }>["reason"], string> = {
  not_configured: es.operations.unavailableReading.notConfigured,
  unreachable: es.operations.unavailableReading.unreachable,
  rejected: es.operations.unavailableReading.rejected,
  invalid: es.operations.unavailableReading.invalid,
};

export function OpsFrame({
  title,
  refreshHref,
  reading,
  children,
  unavailableContent,
  aside,
  note,
}: {
  title: string;
  refreshHref: string;
  reading: OpsReading;
  children: (summary: OpsSummary, fetchedAt: Date) => ReactNode;
  unavailableContent?: ReactNode;
  /** Right of the title, before the refresh link (the Resumen stamp). */
  aside?: ReactNode;
  /** Margin note under the title; only passed when the data supports it. */
  note?: string | null;
}) {
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-heading">{title}</h1>
          {note ? <p className="text-small italic text-muted">{note}</p> : null}
          <p className="text-small text-muted">
            {es.operations.readingDescription(f.when(reading.fetchedAt))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {aside}
          <LinkButton href={refreshHref} variant="outline" size="sm">
            {es.operations.refresh}
          </LinkButton>
        </div>
      </header>
      {reading.status === "ok" ? (
        children(reading.summary, reading.fetchedAt)
      ) : (
        <Callout tone="danger" role="alert">
          <CircleAlert aria-hidden="true" />
          <div>
            <p className="font-extrabold text-ink">{es.operations.metricsUnavailable}</p>
            <p>{es.operations.unavailableDescription(UNAVAILABLE_READING[reading.reason])}</p>
          </div>
        </Callout>
      )}
      {reading.status !== "ok" ? unavailableContent : null}
    </div>
  );
}
