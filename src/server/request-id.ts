// Request correlation (ecosystem section 18.1, M4.7). The proxy accepts a well-formed incoming
// `x-request-id` or creates one, forwards it to the app and echoes it on the response; server
// reads pass it to the private API call, logs and spans. Pure: also imported by the proxy.

export const REQUEST_ID_HEADER = "x-request-id";
/** Span attribute carrying the request id (never a user, e-mail or token). */
export const REQUEST_ID_ATTRIBUTE = "request.id";

const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{7,63}$/;
// Credential shapes that must never travel as a label: provider token prefixes and JWT triples.
const CREDENTIAL_PREFIX =
  /^(?:eyJ|gh[pousr]_|github_pat_|glpat-|sk-|xox[abpr]-|AKIA[0-9A-Z]{8}|bearer|basic)/i;
const JWT_SHAPE = /^[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}$/;

/** True for a value shaped like a credential (token prefix or JWT), however code-like it looks. */
export function looksLikeCredential(value: string): boolean {
  return CREDENTIAL_PREFIX.test(value) || JWT_SHAPE.test(value);
}

/**
 * True for an id that is safe to forward, log and echo: 8-64 URL-safe characters starting with a
 * letter or digit, and not shaped like a credential (a client could otherwise plant a token in the
 * header and see it in the logs). Trusted-edge policy: the id is a correlation label, never
 * authentication; the reverse proxy should set or overwrite it, and anything else is replaced.
 */
export function isRequestId(value: unknown): value is string {
  return typeof value === "string" && REQUEST_ID.test(value) && !looksLikeCredential(value);
}

/** Keeps a well-formed incoming id; anything else (absent, short, injected) gets a fresh UUID. */
export function requestIdFrom(header: string | null | undefined): string {
  return isRequestId(header) ? header : crypto.randomUUID();
}
