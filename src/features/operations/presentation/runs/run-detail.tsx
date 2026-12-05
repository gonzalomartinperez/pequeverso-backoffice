import type { Route } from "next";
import Link from "next/link";
import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import { StatusPill } from "#shared/kit/status-pill.tsx";
import type { OpsSummary } from "../../domain/summary.ts";
import { CopyButton } from "./copy-button.tsx";
import { findRun, relatedRuns, slowThreshold, toRow } from "./rows.ts";
import { RunFacts } from "./run-facts.tsx";
import { RunLine } from "./run-line.tsx";

const t = es.runsView.detail;
const back = (
  <Link
    href={"/panel/ejecuciones" as Route}
    className="inline-flex min-h-8 items-center text-sys-fg-link underline underline-offset-4"
  >
    {t.back}
  </Link>
);

/**
 * Typed state with HTTP 200, on purpose: the page reads a rolling window, and OpsFrame must render
 * the API-down and stale states first, so a missing id is not proof of a missing resource.
 */
function RunNotFound() {
  return (
    <KitCard
      surface="paper"
      className="flex max-w-2xl flex-col items-start gap-2"
      data-testid="run-not-found"
    >
      <h2 className="text-card-title">{t.notFoundTitle}</h2>
      <p className="text-compact text-sys-fg-secondary">{t.notFoundBody}</p>
      {back}
    </KitCard>
  );
}

export function RunDetail({ summary, id }: { summary: OpsSummary; id: string }) {
  const run = findRun(summary.recent, id);
  if (!run) return <RunNotFound />;
  const threshold = slowThreshold(summary);
  const row = toRow(run, summary.service.model, threshold);
  const related = relatedRuns(summary.recent, run).map((other) =>
    toRow(other, summary.service.model, threshold),
  );
  return (
    <>
      <KitCard
        surface="paper"
        className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2"
        data-testid="run-header"
      >
        <StatusPill outcome={row.outcome} />
        <span className="inline-flex items-center gap-1">
          <code data-testid="run-id">{row.id}</code>
          <CopyButton value={row.id} />
        </span>
        <time dateTime={row.iso} title={row.utc} className="whitespace-nowrap">
          {row.time}
        </time>
        <span className="tabular-nums">
          {es.runsView.facts.total}: {row.total}
        </span>
      </KitCard>
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-8">
          <RunLine run={row} />
        </div>
        <KitCard surface="paper" className="min-w-0 xl:col-span-4">
          <h2 className="text-card-title">{t.factsTitle}</h2>
          <div className="mt-3">
            <RunFacts run={row} withTime={false} />
          </div>
        </KitCard>
      </div>
      <KitCard surface="paper" className="min-w-0" data-testid="related">
        <h2 className="text-card-title">{t.relatedTitle}</h2>
        <p className="mt-1 text-compact text-sys-fg-muted">
          {row.code ? t.relatedFor(row.code) : t.relatedNoCode}
        </p>
        {row.code && related.length === 0 ? (
          <p className="mt-3 text-compact text-sys-fg-secondary">{t.relatedNone}</p>
        ) : null}
        {related.length ? (
          <ul className="mt-3 flex list-none flex-col gap-2 p-0 text-compact">
            {related.map((other) => (
              <li key={other.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <time dateTime={other.iso} title={other.utc} className="whitespace-nowrap">
                  {other.time}
                </time>
                <StatusPill outcome={other.outcome} />
                <Link
                  href={other.href as Route}
                  className="py-1 font-mono text-sys-fg-link underline underline-offset-4"
                >
                  {other.id}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </KitCard>
      <p className="text-compact text-sys-fg-muted" data-testid="privacy-line">
        {t.privacy}
      </p>
      {back}
    </>
  );
}
