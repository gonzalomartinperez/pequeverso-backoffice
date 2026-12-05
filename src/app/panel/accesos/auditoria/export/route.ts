import { exportAudit } from "#features/auth/application/account.ts";
import { auditCsv, parseAuditFilter } from "#features/auth/domain/audit.ts";
import { csvRows } from "#features/auth/presentation/access/audit-model.ts";
import { accountDeps, requireActor } from "#server/auth.ts";
import { es } from "#shared/i18n/es.ts";

/**
 * Owner-only CSV of the audit trail, names included, never cached. The guard is the first
 * statement; the filter comes from the same URL parameters as the page. Cells that a spreadsheet
 * would read as formulas are neutralised in `auditCsv`.
 */
export async function GET(request: Request) {
  const actor = await requireActor("manage_access");
  const filter = parseAuditFilter(Object.fromEntries(new URL(request.url).searchParams));
  const result = await exportAudit(accountDeps(), actor, filter);
  if (!result.ok)
    return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  const day = new Date().toISOString().slice(0, 10);
  const rows = csvRows(result.entries);
  // The file says so itself when the cap cut it short, not only a header nobody reads.
  if (result.truncated)
    rows.push({
      at: null,
      action: "truncated",
      actor: es.audit.truncated(result.entries.length),
      subject: "",
      actorId: null,
      subjectId: "",
    });
  return new Response(auditCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="auditoria-${day}.csv"`,
      "Cache-Control": "no-store",
      "X-Audit-Truncated": String(result.truncated),
    },
  });
}
