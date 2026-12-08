// Not marked server-only so the redaction tests can import it directly; nothing client-side does.
import { isRequestId, looksLikeCredential } from "./request-id.ts";

// Structured server logs: one JSON line per event with the request id. Only allow-listed field
// names are written. The hard guarantee is for `reason`: it is one of the controlled codes in
// LOG_REASONS, anything else becomes "other". The other string fields and the event name must be
// short code-like values and pass a heuristic credential check (token prefixes, JWT, scheme plus
// token); that check cannot catch every secret, so callers still must not pass user data. Numbers
// and booleans pass. An e-mail, URL, error message or free text is dropped or replaced
// (tests/unit/log-redaction.test.ts).

/** Controlled vocabulary for the `reason` field; extend it deliberately, never from an error. */
export const LOG_REASONS = [
  "db_down",
  "timeout",
  "invalid_payload",
  "unexpected",
  "other",
] as const;
type LogReason = (typeof LOG_REASONS)[number];

const REASONS: ReadonlySet<string> = new Set(LOG_REASONS);
const FIELDS = new Set(["reason", "outcome", "operation", "status", "code", "count"]);
const VALUE = /^[A-Za-z0-9_.:-]{1,64}$/;

type Level = "info" | "warn" | "error";

/** A safe log token: code-like and not credential-shaped. */
const safeToken = (value: string) => VALUE.test(value) && !looksLikeCredential(value);

/** Short error codes (Node system errors, PostgreSQL SQLSTATE) mapped to controlled reasons. */
const CODE_REASONS: Readonly<Record<string, LogReason>> = {
  ECONNREFUSED: "db_down",
  ECONNRESET: "db_down",
  ENOTFOUND: "db_down",
  "57P01": "db_down",
  ETIMEDOUT: "timeout",
  "57014": "timeout",
};
const NAME_REASONS: Readonly<Record<string, LogReason>> = {
  TimeoutError: "timeout",
  AbortError: "timeout",
  OpsPayloadError: "invalid_payload",
  SyntaxError: "invalid_payload",
};

/** A string property of an error, read defensively (getters can throw, values can be anything). */
function errorString(error: unknown, key: "name" | "code"): string {
  try {
    const value = (error as Record<string, unknown> | null)?.[key];
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

/**
 * Maps a caught value to a controlled reason from its `code` (own or on its cause) and `name`
 * only, through fixed tables; the message, which can carry user data or a secret, is never read.
 */
export function reasonOf(error: unknown): LogReason {
  const cause = (() => {
    try {
      return (error as { cause?: unknown } | null)?.cause;
    } catch {
      return undefined;
    }
  })();
  const code = errorString(error, "code") || errorString(cause, "code");
  const byCode = Object.hasOwn(CODE_REASONS, code) ? CODE_REASONS[code] : undefined;
  const name = errorString(error, "name");
  const byName = Object.hasOwn(NAME_REASONS, name) ? NAME_REASONS[name] : undefined;
  return byCode ?? byName ?? "unexpected";
}

function safeValue(key: string, value: unknown): string | number | boolean | undefined {
  if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value)))
    return value;
  if (typeof value !== "string") return undefined;
  if (key === "reason") return REASONS.has(value) ? value : "other";
  return safeToken(value) ? value : undefined;
}

function safeFields(fields: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (!FIELDS.has(key)) continue;
    const safe = safeValue(key, value);
    if (safe !== undefined) out[key] = safe;
  }
  return out;
}

/** Writes `{event, request_id, ...safe fields}` to the console stream for `level`. */
export function log(
  event: string,
  fields: Record<string, unknown>,
  requestId: string | null,
  level: Level = "warn",
): void {
  const line = JSON.stringify({
    event: safeToken(event) ? event : "invalid_event",
    ...(isRequestId(requestId) ? { request_id: requestId } : {}),
    ...safeFields(fields),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}
