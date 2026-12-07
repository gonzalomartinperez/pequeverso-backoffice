import { es } from "#shared/i18n/messages/client.ts";
import * as f from "#shared/lib/format.ts";
import type { OpsSummary, RecentRun, RunOutcome } from "../../domain/summary.ts";
import type { RunsQuery, Sort } from "./query.ts";

const clock = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Argentina/Buenos_Aires",
});
const utcClock = new Intl.DateTimeFormat("es", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

/** Everything the list, the peek sheet and the detail show about one run, as plain strings. */
export type RunRow = {
  id: string;
  href: string;
  time: string;
  iso: string;
  utc: string;
  outcome: RunOutcome;
  replaced: boolean;
  code: string | null;
  codeMeaning: string | null;
  modelCall: boolean;
  model: string;
  language: string;
  firstText: string;
  total: string;
  firstMs: number | null;
  totalMs: number;
  slow: boolean;
};

/** The 24 h p95 of the full reply (completed runs); null when the API reported none. */
export function slowThreshold(summary: OpsSummary): number | null {
  return summary.windows.find((window) => window.hours === 24)?.latency.total?.p95 ?? null;
}

/** Meaning of a code in Spanish; a code we do not describe gets a neutral label, never a guess. */
export function codeMeaning(code: string): string {
  return f.knownReason(code) ?? es.runsView.codeUnknown;
}

export function codeOptions(runs: readonly RecentRun[]): string[] {
  return [...new Set(runs.flatMap((run) => (run.code ? [run.code] : [])))].sort();
}

function isSlow(run: RecentRun, threshold: number | null): boolean {
  return threshold !== null && run.totalMs > threshold;
}

export function filterRuns(
  runs: readonly RecentRun[],
  query: RunsQuery,
  threshold: number | null,
): RecentRun[] {
  return runs.filter(
    (run) =>
      (!query.resultado || run.outcome === query.resultado) &&
      (!query.codigo || run.code === query.codigo) &&
      (!query.idioma || run.language === query.idioma) &&
      (!query.lentas || isSlow(run, threshold)),
  );
}

function sortValue(run: RecentRun, key: Sort["key"]): number | null {
  if (key === "hora") return run.startedAt.getTime();
  return key === "total" ? run.totalMs : run.firstDeltaMs;
}

/** Missing sorts last; otherwise by value in the chosen direction. */
function compareValues(left: number | null, right: number | null, sign: number): number {
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return sign * (left - right);
}

/** Missing values (no first text) always go last, in either direction; ties keep the newest first. */
export function sortRuns(runs: readonly RecentRun[], sort: Sort): RecentRun[] {
  const sign = sort.desc ? -1 : 1;
  return [...runs].sort(
    (a, b) =>
      compareValues(sortValue(a, sort.key), sortValue(b, sort.key), sign) ||
      b.startedAt.getTime() - a.startedAt.getTime(),
  );
}

export function findRun(runs: readonly RecentRun[], id: string): RecentRun | null {
  return runs.find((run) => run.id === id) ?? null;
}

/** Other runs with the same code in the window, newest first; a run without a code has none. */
export function relatedRuns(runs: readonly RecentRun[], run: RecentRun, limit = 8): RecentRun[] {
  if (!run.code) return [];
  return sortRuns(
    runs.filter((other) => other.code === run.code && other.id !== run.id),
    { key: "hora", desc: true },
  ).slice(0, limit);
}

export function toRow(run: RecentRun, model: string | null, threshold: number | null): RunRow {
  return {
    id: run.id,
    href: `/panel/ejecuciones/${encodeURIComponent(run.id)}`,
    time: clock.format(run.startedAt),
    iso: run.startedAt.toISOString(),
    utc: es.runsView.facts.timeUtc(utcClock.format(run.startedAt)),
    outcome: run.outcome,
    replaced: run.replaced,
    code: run.code,
    codeMeaning: run.code ? codeMeaning(run.code) : null,
    modelCall: run.modelCall,
    model: run.modelCall ? (model ?? f.UNAVAILABLE) : es.runsView.facts.modelNone,
    language: run.language ? es.runsView.languages[run.language] : es.common.dash,
    firstText: f.ms(run.firstDeltaMs),
    total: f.ms(run.totalMs),
    firstMs: run.firstDeltaMs,
    totalMs: run.totalMs,
    slow: isSlow(run, threshold),
  };
}
