"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { PreferenceName, PreferenceValue } from "#shared/lib/preferences.ts";

/**
 * Saves one preference through `POST /panel/preferences` (the server sets the cookie) and, for
 * the ones the server renders (theme, density, time zone), re-renders the route with it.
 */
export function useSetPreference() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  function set<N extends PreferenceName>(name: N, value: PreferenceValue<N>, refresh = true) {
    start(async () => {
      const response = await fetch("/panel/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, value }),
        redirect: "manual",
      }).catch(() => null);
      const saved = response?.status === 204;
      setFailed(!saved);
      if (saved && refresh) router.refresh();
    });
  }
  return { set, pending, failed };
}
