// Not marked server-only so the redaction tests can import it directly; nothing client-side does.
import { isRequestId, looksLikeCredential } from "./request-id.ts";

// Structured server logs: one JSON line per event with the request id. The guarantee is narrow and
// mechanical: only allow-listed field names are written; `reason` must be one of the controlled
// codes in LOG_REASONS (anything else becomes "other"); the other string fields and the event name
// must be short code-like values that are not shaped like a credential; numbers and booleans pass.
// An e-mail, token, URL, error message or free text passed by mistake is dropped or replaced, never
// logged (tests/unit/log-redaction.test.ts).

/** Controlled vocabulary for the `reason` field; extend it deliberately, never from an error. */
export const LOG_REASONS = [
  "db_down",
  "api_unreachable",
  "timeout",
  "network",
  "invalid_payload",
  "denied",
  "unauthorized",
  "not_configured",
  "unexpected",
  "other",
] as const;
export type LogReason = (typeof LOG_REASONS)[number];

const REASONS: ReadonlySet<string> = new Set(LOG_REASONS);
const FIELDS = new Set(["reason", "outcome", "operation", "status", "code", "count"]);
const VALUE = /^[A-Za-z0-9_.:-]{1,64}$/;

type Level = "info" | "warn" | "error";

/** A safe log token: code-like and not credential-shaped. */
const safeToken = (value: string) => VALUE.test(value) && !looksLikeCredential(value);

/**
 * Maps a caught value to a controlled reason from its `name` only; the message, which can carry
 * user data or a secret, is never read.
 */
export function reasonOf(error: unknown): LogReason {
  const name = error instanceof Error ? error.name : "";
  if (name === "TimeoutError" || name === "AbortError") return "timeout";
  if (name === "OpsPayloadError" || name === "SyntaxError") return "invalid_payload";
  if (name === "TypeError") return "network";
  return "unexpected";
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
