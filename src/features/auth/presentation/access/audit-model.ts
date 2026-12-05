import { es } from "#shared/i18n/es.ts";
import type { AuditExport } from "../../application/account.ts";
import type { AuditEntry } from "../../application/ports.ts";
import { type AuditAction, auditCsv, type CsvRow } from "../../domain/audit.ts";

/** Dictionary key of each stored action (stored ids are snake_case, dictionary keys camelCase). */
const KEY = {
  invitation_created: "invitationCreated",
  invitation_revoked: "invitationRevoked",
  invitation_accepted: "invitationAccepted",
  member_removed: "memberRemoved",
} as const satisfies Record<AuditAction, keyof typeof es.audit.actions>;

/** The name to show for an account that may be gone: honest "cuenta eliminada", never a stale copy. */
export const nameOf = (email: string | null): string => email ?? es.audit.deleted;

export type AuditRowView = {
  id: string;
  at: Date;
  action: string;
  sentence: string;
  actor: string;
  subject: string;
  actorId: string | null;
  subjectId: string;
};

export function auditRowView(entry: AuditEntry): AuditRowView {
  const key = KEY[entry.action];
  // The system accepts invitations on someone's behalf; every other action has a human actor.
  const actor = entry.actorId === null ? es.audit.system : nameOf(entry.actorEmail);
  const subject = nameOf(entry.subjectEmail);
  return {
    id: entry.id,
    at: entry.at,
    action: es.audit.actions[key],
    sentence: es.audit.sentence[key](actor, subject),
    actor,
    subject,
    actorId: entry.actorId,
    subjectId: entry.subjectId,
  };
}

/** Rows for the CSV export: the same names as the screen, plus ids. */
export function csvRows(entries: readonly AuditEntry[]): CsvRow[] {
  return entries.map((entry) => {
    const view = auditRowView(entry);
    return {
      at: entry.at,
      action: entry.action,
      actor: view.actor,
      subject: view.subject,
      actorId: entry.actorId,
      subjectId: entry.subjectId,
    };
  });
}

/**
 * The download for an export result: private and never cached, named by UTC day. A truncated
 * export says so inside the file (a closing row) and in a header, not only in one of them.
 */
export function exportResponse(result: AuditExport, day: string): Response {
  if (!result.ok)
    return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  const rows = csvRows(result.entries);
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
