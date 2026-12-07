"use client";

import { createContext, type ReactNode, useContext } from "react";
import type { Preferences } from "#shared/lib/preferences.ts";
import type { Choose } from "./preference-client.ts";

type Shown = Pick<Preferences, "theme" | "density" | "keys">;

type PreferencesValue = {
  preferences: Shown;
  choose: Choose;
  chooseKeys: (value: Preferences["keys"]) => void;
};

const PreferencesContext = createContext<PreferencesValue | null>(null);

/**
 * The shell's own preference state, shared with pages that offer the same choices (Cuenta), so
 * the menu and the page never disagree and there is one save path (`useSetPreference`).
 */
export function PreferencesProvider({
  value,
  children,
}: {
  value: PreferencesValue;
  children: ReactNode;
}) {
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("usePreferences:outside-shell");
  return value;
}
