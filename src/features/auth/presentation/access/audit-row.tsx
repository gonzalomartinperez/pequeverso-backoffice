import { ChevronRight } from "lucide-react";
import { es } from "#shared/i18n/es.ts";
import { age, when } from "#shared/lib/format.ts";
import type { AuditRowView } from "./audit-model.ts";

/**
 * One append-only event. A native `<details>` expands it by keyboard or pointer; the summary shows
 * the age and the absolute time sits in the tooltip and in the open panel. There is nothing to edit.
 */
export function AuditRow({ row, now }: { row: AuditRowView; now: Date }) {
  return (
    <li className="py-2 first:pt-0 last:pb-0 @row:scroll-mt-32">
      <details className="group">
        <summary className="flex cursor-pointer flex-col gap-1 rounded-control py-1 focus-visible:outline-3 focus-visible:outline-sys-ring @row:flex-row @row:items-baseline @row:justify-between @row:gap-4">
          <span className="flex min-w-0 items-start gap-1 text-compact text-sys-fg">
            <ChevronRight
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
            <span className="[overflow-wrap:anywhere]">
              <span className="font-semibold">{row.action}</span>
              {": "}
              {row.sentence}
            </span>
          </span>
          <time
            dateTime={row.at.toISOString()}
            title={when(row.at)}
            className="shrink-0 text-label text-sys-fg-secondary"
          >
            {age(row.at, now)}
          </time>
        </summary>
        <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 rounded-control bg-sys-surface-inset p-3 text-label @row:grid-cols-[auto_1fr]">
          <dt className="text-sys-fg-secondary">{es.audit.detail.at}</dt>
          <dd className="[overflow-wrap:anywhere]">{when(row.at)}</dd>
          <dt className="text-sys-fg-secondary">{es.audit.detail.actor}</dt>
          <dd className="[overflow-wrap:anywhere]">{row.actor}</dd>
          <dt className="text-sys-fg-secondary">{es.audit.detail.subject}</dt>
          <dd className="[overflow-wrap:anywhere]">{row.subject}</dd>
          <dt className="text-sys-fg-secondary">{es.audit.detail.ids}</dt>
          <dd className="font-mono [overflow-wrap:anywhere]">
            {row.actorId ?? es.common.dash} → {row.subjectId}
          </dd>
        </dl>
      </details>
    </li>
  );
}
