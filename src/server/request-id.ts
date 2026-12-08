// Request correlation (ecosystem section 18.1, M4.7). The proxy accepts a well-formed incoming
// `x-request-id` or creates one, forwards it to the app and echoes it on the response; server
// reads pass it to the private API call, logs and spans. Pure: also imported by the proxy.

export const REQUEST_ID_HEADER = "x-request-id";
/** Span attribute carrying the request id (never a user, e-mail or token). */
export const REQUEST_ID_ATTRIBUTE = "request.id";

const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{7,63}$/;
// Heuristic credential shapes: provider token prefixes (case-sensitive), a JWT (eyJ header, three
// dotted segments) and an Authorization scheme word glued to a long token. Deliberately narrow:
// ordinary labels such as basic_search, bearer_missing or database.connection.refused pass.
const TOKEN_PREFIX =
  /^(?:eyJ[\w-]{10,}\.|gh[pousr]_|github_pat_|glpat-|sk-|xox[abpr]-|AKIA[0-9A-Z]{8})/;
const JWT_SHAPE = /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/;
const SCHEME_TOKEN = /^(?:bearer|basic)[_.:-][A-Za-z0-9+/=_-]{16,}$/i;

/** Heuristic: true for a value shaped like a credential (token prefix, JWT, scheme plus token). */
export function looksLikeCredential(value: string): boolean {
  return TOKEN_PREFIX.test(value) || JWT_SHAPE.test(value) || SCHEME_TOKEN.test(value);
}

/**
 * True for an id that is safe to forward, log and echo: 8-64 URL-safe characters starting with a
 * letter or digit, and not shaped like a credential by a heuristic check (a client could otherwise
 * plant a token in the header and see it in the logs; the check cannot catch every secret). Trusted-edge policy: the id is a correlation label, never
 * authentication; the reverse proxy should set or overwrite it, and anything else is replaced.
 */
export function isRequestId(value: unknown): value is string {
  return typeof value === "string" && REQUEST_ID.test(value) && !looksLikeCredential(value);
}

/** Keeps a well-formed incoming id; anything else (absent, short, injected) gets a fresh UUID. */
export function requestIdFrom(header: string | null | undefined): string {
  return isRequestId(header) ? header : crypto.randomUUID();
}
