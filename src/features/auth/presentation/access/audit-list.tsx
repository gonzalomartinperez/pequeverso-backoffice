import { es } from "#shared/i18n/es.ts";
import type { AuditRowView } from "./audit-model.ts";
import { AuditRow } from "./audit-row.tsx";

const LINK = "text-sys-fg-link underline underline-offset-4";

/** The events, or why there are none; `entries` null means the page could not be read. */
export function AuditList({
  entries,
  filtered,
  now,
  older,
  newest,
}: {
  entries: readonly AuditRowView[] | null;
  filtered: boolean;
  now: Date;
  older: string | null;
  newest: string | null;
}) {
  return (
    <>
      {entries === null ? (
        <p role="alert" className="text-compact text-sys-critical-fg">
          {es.common.actionFailed}
        </p>
      ) : entries.length === 0 ? (
        <p className="text-compact text-sys-fg-secondary">
          {filtered ? es.audit.emptyFiltered : es.audit.empty}
        </p>
      ) : (
        <ul aria-label={es.audit.list} className="divide-y divide-sys-line">
          {entries.map((row) => (
            <AuditRow key={row.id} row={row} now={now} />
          ))}
        </ul>
      )}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-compact">
        {older ? (
          <a className={LINK} href={older}>
            {es.audit.older}
          </a>
        ) : null}
        {newest ? (
          <a className={LINK} href={newest}>
            {es.audit.newest}
          </a>
        ) : null}
      </p>
    </>
  );
}
