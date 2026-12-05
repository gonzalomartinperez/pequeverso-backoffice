import { exportAudit } from "#features/auth/application/account.ts";
import { paramsOf, parseAuditFilter } from "#features/auth/domain/audit.ts";
import { exportResponse } from "#features/auth/presentation/access/audit-model.ts";
import { accountDeps, requireActor } from "#server/auth.ts";

/**
 * Owner-only CSV of the audit trail, names included, never cached. The guard is the first
 * statement; the filter comes from the same URL parameters as the page. Cells that a spreadsheet
 * would read as formulas are neutralised in `auditCsv`.
 */
export async function GET(request: Request) {
  const actor = await requireActor("manage_access");
  const filter = parseAuditFilter(paramsOf(new URL(request.url).searchParams));
  const result = await exportAudit(accountDeps(), actor, filter);
  return exportResponse(result, new Date().toISOString().slice(0, 10));
}
