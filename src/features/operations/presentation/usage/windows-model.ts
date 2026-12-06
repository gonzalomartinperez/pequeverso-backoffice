/** Window facts for the Consumo tabs (pure): outcomes, failure codes, latency pairs and tokens. */
import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import type { HBarItem } from "#shared/ui/hbar-list.tsx";
import type { LedgerItem } from "#shared/ui/ledger.tsx";
import { acceptedRuns, percent, RUN_OUTCOMES, type RunWindow } from "../../domain/summary.ts";

export type WindowFacts = {
  hours: number;
  tab: string;
  title: string;
  outcomes: LedgerItem[];
  failures: HBarItem[];
  failuresEmpty: string;
  latency: LedgerItem[];
  /** Percentile jargon (p50/p95/TTFT): rendered only inside a disclosure. */
  latencyTechnical: LedgerItem[];
  tokens: LedgerItem[];
};

type Latency = RunWindow["latency"]["firstDelta"];

function plain(value: Latency): string {
  return value ? es.consumo.windows.typicalSlow(f.ms(value.p50), f.ms(value.p95)) : f.UNAVAILABLE;
}

function technical(value: Latency): string {
  return value ? es.consumo.windows.p50p95(f.ms(value.p50), f.ms(value.p95)) : f.UNAVAILABLE;
}

/** Failure codes as parts of the failures in the window, largest first (ties by code). */
export function failureBars(failures: RunWindow["failures"]): HBarItem[] {
  const entries = Object.entries(failures)
    .filter(([, count]) => count > 0)
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  return entries.map(([code, count]) => {
    const share = percent(count, total) ?? 0;
    return {
      id: code,
      label: `${code} · ${f.reason(code)}`,
      text: es.consumo.windows.share(f.count(count), f.pct(share)),
      share,
    };
  });
}

/** Message for a window without failure reasons: "none" only when zero failed runs are reported. */
export function failureEmptyMessage(failed: number | null): string {
  if (failed === 0) return es.operations.runs.noFailures;
  if (failed === null) return es.operations.runs.failuresUnknown;
  return es.operations.runs.failuresWithoutReasons(f.count(failed), failed === 1);
}

export function windowFacts(window: RunWindow): WindowFacts {
  const { runs, tokens } = window;
  const accepted = acceptedRuns(runs);
  return {
    hours: window.hours,
    tab: es.consumo.windows.tab(window.hours),
    title: f.windowLabel(window.hours),
    outcomes: [
      { term: es.operations.runs.accepted, value: f.count(accepted) },
      ...RUN_OUTCOMES.map((outcome) => ({
        term: es.operations.runs.outcome[outcome],
        value: f.count(runs[outcome]),
      })),
      { term: es.operations.runs.replacedByRules, value: f.count(window.replaced) },
    ],
    failures: failureBars(window.failures),
    failuresEmpty: failureEmptyMessage(runs.failed),
    latency: [
      { term: es.operations.runs.firstTextQuantiles, value: plain(window.latency.firstDelta) },
      { term: es.operations.runs.fullReplyQuantiles, value: plain(window.latency.total) },
    ],
    latencyTechnical: [
      { term: es.consumo.windows.technicalFirstText, value: technical(window.latency.firstDelta) },
      { term: es.consumo.windows.technicalFullReply, value: technical(window.latency.total) },
    ],
    tokens: [
      { term: es.consumo.windows.tokenInput, value: f.tokens(tokens.input) },
      { term: es.consumo.windows.tokenCached, value: f.tokens(tokens.cachedInput) },
      { term: es.consumo.windows.tokenOutput, value: f.tokens(tokens.output) },
      { term: es.consumo.windows.tokenReasoning, value: f.tokens(tokens.reasoning) },
    ],
  };
}
