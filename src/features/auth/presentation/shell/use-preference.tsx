"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { PreferenceName, PreferenceValue } from "#shared/lib/preferences.ts";
import { savePreference } from "./preference-client.ts";

type Options = { refresh?: boolean; onFail?: () => void };

/**
 * Saves one preference (the server sets the cookie). Callers apply the change first
 * (optimistically) and pass `onFail` to roll it back; only `refresh: true` re-renders the route,
 * for values the server itself formats. `failed` drives the shell alert.
 */
export function useSetPreference() {
  const router = useRouter();
  const [, start] = useTransition();
  const [failed, setFailed] = useState(false);
  function set<N extends PreferenceName>(
    name: N,
    value: PreferenceValue<N>,
    options: Options = {},
  ) {
    start(async () => {
      const saved = await savePreference(name, value);
      setFailed(!saved);
      if (!saved) options.onFail?.();
      else if (options.refresh) router.refresh();
    });
  }
  return { set, failed };
}
