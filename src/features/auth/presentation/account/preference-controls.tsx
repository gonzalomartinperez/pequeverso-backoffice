"use client";

import { useId } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { usePreferences } from "../shell/preferences-context.tsx";
import { useReady } from "../use-ready.tsx";

type Option = { value: string; label: string };

/** One radio group: a fieldset named by its legend, choices as pills (native inputs, keyboard native). */
function Choice({
  legend,
  hint,
  name,
  value,
  options,
  onChoose,
}: {
  legend: string;
  hint?: string;
  name: string;
  value: string;
  options: readonly Option[];
  onChoose: (value: string) => void;
}) {
  const ready = useReady();
  const hintId = useId();
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={hint ? hintId : undefined}>
      <legend className="text-compact font-semibold text-sys-fg">{legend}</legend>
      {hint ? (
        <p id={hintId} className="text-label text-sys-fg-secondary">
          {hint}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="inline-flex min-h-10 cursor-pointer items-center rounded-pill border border-sys-line px-4 text-compact has-checked:border-sys-accent has-checked:bg-sys-accent has-checked:text-sys-accent-fg has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-sys-ring has-disabled:cursor-not-allowed has-disabled:opacity-60"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={!ready}
              data-ready={ready}
              onChange={() => onChoose(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Tema, Densidad and Atajos de una tecla, on the shell's own state and save path. */
export function PreferenceControls() {
  const { preferences, choose, chooseKeys } = usePreferences();
  const p = es.account.preferences;
  return (
    <div className="flex flex-col gap-5">
      <Choice
        legend={p.theme}
        name="theme"
        value={preferences.theme}
        options={(["system", "light", "dark"] as const).map((value) => ({
          value,
          label: p.themes[value],
        }))}
        onChoose={(value) => choose("theme", value as typeof preferences.theme)}
      />
      <Choice
        legend={p.density}
        name="density"
        value={preferences.density}
        options={(["comfortable", "compact"] as const).map((value) => ({
          value,
          label: p.densities[value],
        }))}
        onChoose={(value) => choose("density", value as typeof preferences.density)}
      />
      <Choice
        legend={p.keys}
        hint={p.keysHint}
        name="keys"
        value={preferences.keys}
        options={(["on", "off"] as const).map((value) => ({
          value,
          label: p.keysValues[value],
        }))}
        onChoose={(value) => chooseKeys(value as typeof preferences.keys)}
      />
    </div>
  );
}
