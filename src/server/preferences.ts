import "server-only";
import { cookies } from "next/headers";
import { type Preferences, readPreferences } from "#shared/lib/preferences.ts";

/** Preferences of the current request, read from its cookies (never throws, always valid). */
export async function currentPreferences(): Promise<Preferences> {
  const store = await cookies();
  return readPreferences((name) => store.get(name)?.value);
}
