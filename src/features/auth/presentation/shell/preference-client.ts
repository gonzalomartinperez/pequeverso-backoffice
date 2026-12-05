import type { PreferenceName, Preferences, PreferenceValue } from "#shared/lib/preferences.ts";

/** Applies a theme or density choice at once; the shell saves it and rolls it back on failure. */
export type Choose = <N extends "theme" | "density">(name: N, value: Preferences[N]) => void;

/**
 * Saves one preference through `POST /panel/preferences`: true only for the server's 204.
 * Redirects (an expired session answers with one) and network errors count as not saved.
 */
export async function savePreference<N extends PreferenceName>(
  name: N,
  value: PreferenceValue<N>,
  send: typeof fetch = fetch,
): Promise<boolean> {
  const response = await send("/panel/preferences", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, value }),
    redirect: "manual",
  }).catch(() => null);
  return response?.status === 204;
}
