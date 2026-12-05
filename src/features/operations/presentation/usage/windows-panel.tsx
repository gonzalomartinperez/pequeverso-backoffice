import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import { Tabs } from "#shared/kit/tabs.tsx";
import * as f from "#shared/lib/format.ts";
import { HBarList } from "#shared/ui/hbar-list.tsx";
import { LedgerList } from "#shared/ui/ledger.tsx";
import { Disclosure } from "#shared/ui/sections.tsx";
import type { OpsSummary } from "../../domain/summary.ts";
import { type WindowFacts, windowFacts } from "./windows-model.ts";

function Facts({ facts }: { facts: WindowFacts }) {
  return (
    <div
      className="grid min-w-0 grid-cols-1 gap-x-8 gap-y-5 lg:grid-cols-2"
      data-testid={`window-${facts.hours}`}
    >
      <section aria-labelledby={`w${facts.hours}-outcomes`} className="min-w-0">
        <h3 id={`w${facts.hours}-outcomes`} className="text-label text-sys-fg-secondary">
          {es.consumo.windows.outcomes}
        </h3>
        <LedgerList items={facts.outcomes} className="mt-1" />
      </section>
      <section aria-labelledby={`w${facts.hours}-failures`} className="min-w-0">
        <h3 id={`w${facts.hours}-failures`} className="text-label text-sys-fg-secondary">
          {es.consumo.windows.failures}
        </h3>
        {facts.failures.length ? (
          <HBarList items={facts.failures} className="mt-2" />
        ) : (
          <p className="mt-1 text-compact">{es.operations.runs.noFailures}</p>
        )}
      </section>
      <section aria-labelledby={`w${facts.hours}-latency`} className="min-w-0">
        <h3 id={`w${facts.hours}-latency`} className="text-label text-sys-fg-secondary">
          {es.consumo.windows.latency}
        </h3>
        <LedgerList items={facts.latency} className="mt-1" />
        <Disclosure summary={es.consumo.windows.technical}>
          <LedgerList items={facts.latencyTechnical} />
        </Disclosure>
      </section>
      <section aria-labelledby={`w${facts.hours}-tokens`} className="min-w-0">
        <h3 id={`w${facts.hours}-tokens`} className="text-label text-sys-fg-secondary">
          {es.consumo.windows.tokens}
        </h3>
        <LedgerList items={facts.tokens} className="mt-1" />
      </section>
    </div>
  );
}

/** Tabs 24 h | 30 días over the two contract windows; each panel is rendered on the server. */
export function WindowsPanel({ summary }: { summary: OpsSummary }) {
  const windows = summary.windows.toSorted((a, b) => a.hours - b.hours).map(windowFacts);
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="windows">
      <h2 className="text-card-title">{es.consumo.windows.title}</h2>
      <p className="mt-1 text-compact text-sys-fg-muted">{es.consumo.windows.description}</p>
      {windows.length === 0 ? (
        <p className="mt-3 text-compact">{es.operations.runs.noMetrics(f.UNAVAILABLE)}</p>
      ) : (
        <div className="mt-3">
          <Tabs
            label={es.consumo.windows.tabs}
            items={windows.map((facts) => ({
              id: `h${facts.hours}`,
              label: facts.tab,
              panel: <Facts facts={facts} />,
            }))}
          />
        </div>
      )}
    </KitCard>
  );
}
