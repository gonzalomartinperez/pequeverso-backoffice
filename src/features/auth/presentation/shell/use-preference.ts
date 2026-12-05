"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { PreferenceName, Preferences, PreferenceValue } from "#shared/lib/preferences.ts";

type Options = { refresh?: boolean; onFail?: () => void };

/**
 * Saves one preference through `POST /panel/preferences` (the server sets the cookie). Callers
 * apply the change first (optimistically) and pass `onFail` to roll it back; only `refresh: true`
 * re-renders the route, for values the server itself formats. `failed` drives the shell alert.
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
      const response = await fetch("/panel/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, value }),
        redirect: "manual",
      }).catch(() => null);
      const saved = response?.status === 204;
      setFailed(!saved);
      if (!saved) options.onFail?.();
      else if (options.refresh) router.refresh();
    });
  }
  return { set, failed };
}

/** Applies a theme or density choice at once; the shell saves it and rolls it back on failure. */
export type Choose = <N extends "theme" | "density">(name: N, value: Preferences[N]) => void;
