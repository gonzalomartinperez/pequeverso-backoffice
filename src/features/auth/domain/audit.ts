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

/** Every value of every parameter, so the first one wins here exactly as it does on the page. */
export function paramsOf(search: URLSearchParams): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const key of new Set(search.keys())) out[key] = search.getAll(key);
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WHO_MAX = 254;

const first = (value: string | string[] | undefined): string | null =>
  (Array.isArray(value) ? value[0] : value) ?? null;

function day(value: string | null): string | null {
  if (value === null || !DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  // Years 2000 to 2999 only: a far-future bound is not an event range and not a database value.
  const year = date.getUTCFullYear();
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return year >= 2000 && year <= 2999 ? value : null;
}

/** Anything unknown, malformed or empty reads as "no filter" for that field, never as an error. */
export function parseAuditFilter(raw: RawParams): AuditFilter {
  const action = first(raw.accion);
  // Control characters (a NUL byte is refused by PostgreSQL) never belong in an e-mail search.
  const typed = first(raw.quien) ?? "";
  const who = Array.from(typed)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code > 31 && code !== 127;
    })
    .join("")
    .trim()
    .toLowerCase()
    .slice(0, WHO_MAX);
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
 * One CSV cell. Cells a spreadsheet would read as a formula (a `=`, `+`, `-` or `@` after any
 * leading whitespace, quotes or apostrophes, or a leading tab, carriage return or line feed) get a
 * leading apostrophe; every cell is quoted with doubled quotes.
 */
export function csvCell(value: string): string {
  const safe = /^[\s"']*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export type CsvRow = {
  /** Null on the closing note of a truncated export. */
  at: Date | null;
  action: string;
  actor: string;
  subject: string;
  actorId: string | null;
  subjectId: string;
};

const HEADER = ["at_utc", "action", "actor", "subject", "actor_id", "subject_id"] as const;

/** RFC 4180 lines joined by CRLF, with a header row, behind a UTF-8 byte order mark (Excel). */
export function auditCsv(rows: readonly CsvRow[]): string {
  const lines = rows.map((row) =>
    [
      row.at?.toISOString() ?? "",
      row.action,
      row.actor,
      row.subject,
      row.actorId ?? "",
      row.subjectId,
    ]
      .map(csvCell)
      .join(","),
  );
  return `\ufeff${[HEADER.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}
