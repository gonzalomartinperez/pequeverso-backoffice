import { Check } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { es } from "#shared/i18n/es.ts";
import { Kbd } from "#shared/kit/kbd.tsx";
import { KitCard } from "#shared/kit/kit-card.tsx";
import * as f from "#shared/lib/format.ts";
import { TableRegion } from "#shared/ui/sections.tsx";
import { type OpsSummary, RUN_OUTCOMES } from "../../domain/summary.ts";
import {
  hasFilters,
  hrefFor,
  LANGUAGES,
  NO_FILTERS,
  nextSort,
  parseQuery,
  type RawParams,
  type RunsQuery,
  SORT_KEYS,
} from "./query.ts";
import { codeOptions, filterRuns, slowThreshold, sortRuns, toRow } from "./rows.ts";
import { RunsTable, type SortHeader } from "./runs-table.tsx";
import { CHIP } from "./styles.ts";

const t = es.runsView;
const keys = t.keyLabels;

function Chip({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href as Route}
      prefetch={false}
      aria-current={active ? "true" : undefined}
      className={CHIP}
    >
      {active ? <Check aria-hidden="true" className="size-3.5" /> : null}
      {children}
    </Link>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0">
      <legend className="sr-only">{label}</legend>
      <span aria-hidden="true" className="text-label text-sys-fg-secondary">
        {label}
      </span>
      {children}
    </fieldset>
  );
}

/** Each chip toggles its own value; the state is only the URL, so a filtered view is a link. */
function Filters({
  query,
  summary,
  threshold,
}: {
  query: RunsQuery;
  summary: OpsSummary;
  threshold: number | null;
}) {
  const outcomes = RUN_OUTCOMES.filter(
    (o) => o === query.resultado || summary.recent.some((run) => run.outcome === o),
  );
  const languages = LANGUAGES.filter(
    (l) => l === query.idioma || summary.recent.some((run) => run.language === l),
  );
  return (
    <div className="flex flex-col gap-3">
      <Group label={t.filters.outcome}>
        {outcomes.map((value) => (
          <Chip
            key={value}
            active={query.resultado === value}
            href={hrefFor(query, { resultado: query.resultado === value ? null : value })}
          >
            {es.operations.runs.outcome[value]}
          </Chip>
        ))}
      </Group>
      {codeOptions(summary.recent).length ? (
        <Group label={t.filters.code}>
          {codeOptions(summary.recent).map((value) => (
            <Chip
              key={value}
              active={query.codigo === value}
              href={hrefFor(query, { codigo: query.codigo === value ? null : value })}
            >
              {value}
            </Chip>
          ))}
        </Group>
      ) : null}
      <Group label={t.filters.language}>
        {languages.map((value) => (
          <Chip
            key={value}
            active={query.idioma === value}
            href={hrefFor(query, { idioma: query.idioma === value ? null : value })}
          >
            {t.languages[value]}
          </Chip>
        ))}
      </Group>
      {threshold !== null ? (
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={query.lentas} href={hrefFor(query, { lentas: !query.lentas })}>
            {t.filters.slow(f.ms(threshold))}
          </Chip>
          <span className="text-compact text-sys-fg-muted">{t.filters.slowHint}</span>
        </div>
      ) : null}
    </div>
  );
}

export function RunsList({ summary, params }: { summary: OpsSummary; params: RawParams }) {
  const threshold = slowThreshold(summary);
  const query = parseQuery(params, {
    codes: codeOptions(summary.recent),
    slowAvailable: threshold !== null,
  });
  const rows = sortRuns(filterRuns(summary.recent, query, threshold), query.sort).map((run) =>
    toRow(run, summary.service.model, threshold),
  );
  const sorts = Object.fromEntries(
    SORT_KEYS.map((key): [string, SortHeader] => [
      key,
      {
        href: hrefFor(query, { sort: nextSort(query.sort, key) }),
        dir: query.sort.key === key ? (query.sort.desc ? "desc" : "asc") : null,
      },
    ]),
  ) as Record<(typeof SORT_KEYS)[number], SortHeader>;
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="runs-list">
      <h2 id="recent-title" tabIndex={-1} className="text-card-title">
        {es.operations.runs.recentTitle}
      </h2>
      <p className="mt-1 text-compact text-sys-fg-muted">{t.caption}</p>
      {summary.recent.length === 0 ? (
        <p className="mt-3 text-compact text-sys-fg-secondary">{t.empty}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <Filters query={query} summary={summary} threshold={threshold} />
          <p className="text-compact text-sys-fg-muted" data-testid="runs-count">
            {t.shownOf(rows.length, summary.recent.length)}
          </p>
          {rows.length === 0 ? (
            <div data-testid="runs-empty-filtered" className="flex flex-col items-start gap-2">
              <p className="text-compact text-sys-fg-secondary">{t.emptyFiltered}</p>
              {hasFilters(query) ? (
                <Link
                  href={hrefFor(NO_FILTERS, { sort: query.sort }) as Route}
                  prefetch={false}
                  className="inline-flex min-h-8 items-center text-sys-fg-link underline underline-offset-4"
                >
                  {t.clearFilters}
                </Link>
              ) : null}
            </div>
          ) : (
            <>
              <TableRegion label={es.operations.runs.recentTitle}>
                <RunsTable rows={rows} sorts={sorts} />
              </TableRegion>
              <p className="hidden items-center gap-1 text-compact text-sys-fg-muted md:flex">
                {t.keyboard} <Kbd>{keys.next}</Kbd> / <Kbd>{keys.prev}</Kbd> {t.keyNext}/{t.keyPrev}
                , <Kbd>{keys.open}</Kbd> {t.keyOpen}, <Kbd>{keys.close}</Kbd> {t.keyClose}.
              </p>
            </>
          )}
        </div>
      )}
    </KitCard>
  );
}
