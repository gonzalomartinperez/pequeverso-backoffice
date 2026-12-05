import { requireActor } from "#server/auth.ts";
import { config, httpsOrigin } from "#server/env.ts";
import {
  isPreferenceName,
  PREFERENCE_MAX_AGE_SECONDS,
  PREFERENCES,
  parsePreference,
} from "#shared/lib/preferences.ts";

const HEADERS = { "Cache-Control": "no-store" };

/**
 * Stores one interface preference (theme, density, time zone, sidebar) as a cookie the server
 * reads on the next render. Defences: a signed-in actor (re-read per request, first statement),
 * same-origin only (the Origin header must be this app's configured origin and the body must be
 * JSON, which a cross-site form cannot send), and a closed table of names and values
 * (`#shared/lib/preferences.ts`). The cookie holds no secret: HttpOnly because only the server
 * reads it, SameSite=Lax, Secure on an https origin, one year.
 */
export async function POST(request: Request) {
  await requireActor("read_operations");
  if (request.headers.get("origin") !== config().origin)
    return new Response(null, { status: 403, headers: HEADERS });
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415, headers: HEADERS });
  const body: unknown = await request.json().catch(() => null);
  const { name, value } = (body ?? {}) as { name?: unknown; value?: unknown };
  if (!isPreferenceName(name)) return new Response(null, { status: 400, headers: HEADERS });
  const parsed = parsePreference(name, value);
  if (parsed === null) return new Response(null, { status: 400, headers: HEADERS });
  const attributes = [
    `${PREFERENCES[name].cookie}=${parsed}`,
    "Path=/",
    `Max-Age=${PREFERENCE_MAX_AGE_SECONDS}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(httpsOrigin() ? ["Secure"] : []),
  ];
  return new Response(null, {
    status: 204,
    headers: { ...HEADERS, "Set-Cookie": attributes.join("; ") },
  });
}
