import { requireActor } from "#server/auth.ts";
import { config, httpsOrigin } from "#server/env.ts";
import { decidePreference } from "#shared/lib/preferences.ts";

/**
 * Stores one interface preference (theme, density, time zone, sidebar) as a cookie the server
 * reads on the next render. Defences: a signed-in actor (re-read per request, first statement),
 * then `decidePreference`: same origin, JSON only (a cross-site form cannot send it) and a closed
 * table of names and values. The cookie holds no secret: HttpOnly, SameSite=Lax, Secure on https.
 */
export async function POST(request: Request) {
  await requireActor("read_operations");
  const decision = decidePreference({
    origin: request.headers.get("origin"),
    expectedOrigin: config().origin,
    contentType: request.headers.get("content-type"),
    body: await request.json().catch(() => null),
    secure: httpsOrigin(),
  });
  return new Response(null, {
    status: decision.status,
    headers: {
      "Cache-Control": "no-store",
      ...(decision.setCookie ? { "Set-Cookie": decision.setCookie } : {}),
    },
  });
}
