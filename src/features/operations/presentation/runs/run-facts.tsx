import { es } from "#shared/i18n/messages/client.ts";
import { StatusPill } from "#shared/kit/status-pill.tsx";
import type { RunRow } from "./rows.ts";

const t = es.runsView.facts;

/** Ledger-style facts shared by the peek sheet and the detail: text only, nothing from the chat. */
export function RunFacts({ run, withTime = true }: { run: RunRow; withTime?: boolean }) {
  const items: { term: string; value: React.ReactNode; hint?: string | undefined }[] = [
    ...(withTime
      ? [
          {
            term: t.time,
            value: (
              <time dateTime={run.iso} title={run.utc} className="whitespace-nowrap">
                {run.time}
              </time>
            ),
          },
        ]
      : []),
    { term: t.outcome, value: <StatusPill outcome={run.outcome} /> },
    {
      term: t.code,
      value: run.code ? (
        <>
          <code>{run.code}</code> · {run.codeMeaning}
        </>
      ) : (
        t.noCode
      ),
    },
    { term: t.model, value: run.model, hint: run.modelCall ? t.modelHint : undefined },
    { term: t.language, value: run.language },
    { term: t.replaced, value: run.replaced ? es.common.yes : es.common.no },
    { term: t.firstText, value: run.firstText },
    { term: t.total, value: run.total },
  ];
  return (
    <dl className="grid min-w-0 grid-cols-1 gap-3 [overflow-wrap:anywhere]">
      {items.map((item) => (
        <div key={item.term} className="min-w-0">
          <dt className="text-label text-sys-fg-secondary">{item.term}</dt>
          <dd className="mt-0.5 text-body tabular-nums">{item.value}</dd>
          {item.hint ? <dd className="text-compact text-sys-fg-muted">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
