/**
 * Interface preferences kept in cookies the server reads, so the first byte already carries the
 * right theme and density (no flash). Pure: the same table validates the value a cookie holds and
 * the value a server action receives; anything outside it falls back to the default.
 */
export const PREFERENCES = {
  theme: { cookie: "pv_theme", values: ["system", "light", "dark"], fallback: "system" },
  density: { cookie: "pv_density", values: ["comfortable", "compact"], fallback: "comfortable" },
  timeZone: {
    cookie: "pv_tz",
    values: ["America/Argentina/Buenos_Aires", "UTC"],
    fallback: "America/Argentina/Buenos_Aires",
  },
  nav: { cookie: "pv_nav", values: ["expanded", "rail"], fallback: "expanded" },
  /** Single-key shortcuts (WCAG 2.1.4): on by default; off leaves only Ctrl/Cmd+K. */
  keys: { cookie: "pv_keys", values: ["on", "off"], fallback: "on" },
} as const;

export type PreferenceName = keyof typeof PREFERENCES;
export type PreferenceValue<N extends PreferenceName = PreferenceName> =
  (typeof PREFERENCES)[N]["values"][number];
export type Preferences = { [N in PreferenceName]: PreferenceValue<N> };

export const PREFERENCE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export function isPreferenceName(value: unknown): value is PreferenceName {
  return typeof value === "string" && Object.hasOwn(PREFERENCES, value);
}

/** The value when it is one of the allowed ones for that preference, otherwise `null`. */
export function parsePreference<N extends PreferenceName>(
  name: N,
  raw: unknown,
): PreferenceValue<N> | null {
  const values: readonly string[] = PREFERENCES[name].values;
  return typeof raw === "string" && values.includes(raw) ? (raw as PreferenceValue<N>) : null;
}

/** Every preference from a cookie reader; missing or tampered cookies read as the default. */
export function readPreferences(get: (cookie: string) => string | undefined): Preferences {
  const read = <N extends PreferenceName>(name: N): PreferenceValue<N> =>
    parsePreference(name, get(PREFERENCES[name].cookie)) ?? PREFERENCES[name].fallback;
  return {
    theme: read("theme"),
    density: read("density"),
    timeZone: read("timeZone"),
    nav: read("nav"),
    keys: read("keys"),
  };
}

export type PreferenceDecision =
  | { status: 204; setCookie: string }
  | { status: 400 | 403 | 415; setCookie?: undefined };

/**
 * What `POST /panel/preferences` answers, as a pure function of the request facts (the route
 * only adds the signed-in check): same origin first, then JSON, then a name and value from the
 * closed table. The cookie is HttpOnly, SameSite=Lax, one year, Secure on an https origin.
 */
export function decidePreference(input: {
  origin: string | null;
  expectedOrigin: string;
  contentType: string | null;
  body: unknown;
  secure: boolean;
}): PreferenceDecision {
  if (input.origin !== input.expectedOrigin) return { status: 403 };
  if (!input.contentType?.startsWith("application/json")) return { status: 415 };
  const { name, value } = (input.body ?? {}) as { name?: unknown; value?: unknown };
  if (!isPreferenceName(name)) return { status: 400 };
  const parsed = parsePreference(name, value);
  if (parsed === null) return { status: 400 };
  const attributes = [
    `${PREFERENCES[name].cookie}=${parsed}`,
    "Path=/",
    `Max-Age=${PREFERENCE_MAX_AGE_SECONDS}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(input.secure ? ["Secure"] : []),
  ];
  return { status: 204, setCookie: attributes.join("; ") };
}
