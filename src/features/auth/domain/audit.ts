/**
 * Audit view rules (pure): the closed set of actions, the URL filter (action, who, range) parsed
 * fail-soft, the SQL-facing bounds, and the CSV export with formula injection neutralised.
 */
export const AUDIT_ACTIONS = [
  "invitation_created",
  "invitation_revoked",
  "invitation_accepted",
  "member_removed",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** The filter as the URL carries it: dates stay `YYYY-MM-DD` strings (UTC days). */
export type AuditFilter = {
  action: AuditAction | null;
  who: string | null;
  from: string | null;
  to: string | null;
};

export const NO_FILTER: AuditFilter = { action: null, who: null, from: null, to: null };

export type RawParams = Readonly<Record<string, string | string[] | undefined>>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WHO_MAX = 254;

const first = (value: string | string[] | undefined): string | null =>
  (Array.isArray(value) ? value[0] : value) ?? null;

function day(value: string | null): string | null {
  if (value === null || !DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

/** Anything unknown, malformed or empty reads as "no filter" for that field, never as an error. */
export function parseAuditFilter(raw: RawParams): AuditFilter {
  const action = first(raw.accion);
  const who = first(raw.quien)?.trim().toLowerCase().slice(0, WHO_MAX) ?? "";
  return {
    action: AUDIT_ACTIONS.find((known) => known === action) ?? null,
    who: who === "" ? null : who,
    from: day(first(raw.desde)),
    to: day(first(raw.hasta)),
  };
}

/** Bounds for the query: `from` inclusive, `until` exclusive (the day after `to`, so `to` is inclusive). */
export function auditBounds(filter: AuditFilter): { from: Date | null; until: Date | null } {
  const from = filter.from ? new Date(`${filter.from}T00:00:00Z`) : null;
  const until = filter.to ? new Date(`${filter.to}T00:00:00Z`) : null;
  if (until) until.setUTCDate(until.getUTCDate() + 1);
  return { from, until };
}

export const isFiltered = (filter: AuditFilter): boolean =>
  filter.action !== null || filter.who !== null || filter.from !== null || filter.to !== null;

/** `?accion=…&quien=…&desde=…&hasta=…&cursor=…` with only the fields that are set (no tokens). */
export function auditQuery(filter: AuditFilter, cursor: string | null = null): string {
  const query = new URLSearchParams();
  if (filter.action) query.set("accion", filter.action);
  if (filter.who) query.set("quien", filter.who);
  if (filter.from) query.set("desde", filter.from);
  if (filter.to) query.set("hasta", filter.to);
  if (cursor) query.set("cursor", cursor);
  const text = query.toString();
  return text ? `?${text}` : "";
}

/**
 * One CSV cell. Cells a spreadsheet would read as a formula (start with `=`, `+`, `-`, `@`, tab or
 * carriage return) get a leading apostrophe; every cell is quoted with doubled quotes.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export type CsvRow = {
  at: Date;
  action: string;
  actor: string;
  subject: string;
  actorId: string | null;
  subjectId: string;
};

const HEADER = ["at_utc", "action", "actor", "subject", "actor_id", "subject_id"] as const;

/** RFC 4180 lines joined by CRLF; `deleted` is the text for an account that no longer exists. */
export function auditCsv(rows: readonly CsvRow[]): string {
  const lines = rows.map((row) =>
    [row.at.toISOString(), row.action, row.actor, row.subject, row.actorId ?? "", row.subjectId]
      .map(csvCell)
      .join(","),
  );
  return `${[HEADER.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}
