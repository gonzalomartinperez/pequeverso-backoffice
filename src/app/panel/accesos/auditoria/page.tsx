import { listAudit } from "#features/auth/application/account.ts";
import { auditQuery, isFiltered, parseAuditFilter } from "#features/auth/domain/audit.ts";
import { AccessCard } from "#features/auth/presentation/access/access-card.tsx";
import { AuditFilterBar } from "#features/auth/presentation/access/audit-filter-bar.tsx";
import { AuditList } from "#features/auth/presentation/access/audit-list.tsx";
import { auditRowView } from "#features/auth/presentation/access/audit-model.ts";
import { accountDeps, requireActor } from "#server/auth.ts";
import { es } from "#shared/i18n/es.ts";

const BASE = "/panel/accesos/auditoria";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireActor("manage_access");
  const params = await searchParams;
  const filter = parseAuditFilter(params);
  const cursor = typeof params.cursor === "string" ? params.cursor : null;
  const page = await listAudit(accountDeps(), actor, cursor, undefined, filter);
  const now = new Date();
  const entries = page.ok ? page.entries.map(auditRowView) : [];
  return (
    <div className="@container flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-heading">{es.audit.title}</h1>
        <p className="text-small text-sys-fg-muted">{es.audit.description}</p>
        <p className="text-small text-sys-fg-muted">{es.audit.appendOnly}</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-compact">
          <a className="text-sys-fg-link underline underline-offset-4" href="/panel/accesos">
            {es.audit.back}
          </a>
          <a
            className="text-sys-fg-link underline underline-offset-4"
            href={`${BASE}/export${auditQuery(filter)}`}
            download
          >
            {es.audit.exportCsv}
          </a>
        </p>
        <p className="text-label text-sys-fg-secondary">{es.audit.exportNote}</p>
      </header>
      <AuditFilterBar filter={filter} action={BASE} />
      <AccessCard id="events" title={es.audit.list}>
        <AuditList
          entries={page.ok ? entries : null}
          filtered={isFiltered(filter)}
          now={now}
          older={page.ok && page.next ? `${BASE}${auditQuery(filter, page.next)}` : null}
          newest={cursor ? `${BASE}${auditQuery(filter)}` : null}
        />
      </AccessCard>
    </div>
  );
}
