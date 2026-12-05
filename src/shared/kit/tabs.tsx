"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { cn } from "#shared/lib/cn.ts";
import { hasModifier, nextIndex } from "./roving.ts";

// WAI-ARIA tabs: a panel whose content has no focusable element must itself be a tab stop.
const panelFocus = { tabIndex: 0 };

export type TabItem = { id: string; label: string; panel: ReactNode };

/**
 * Tabs with automatic activation: arrow keys, Home and End move focus and selection (WAI-ARIA tabs
 * pattern). Only the active tab is in the tab order; panels are labelled by their tab.
 */
export function Tabs({
  items,
  label,
  defaultId,
}: {
  items: TabItem[];
  label: string;
  defaultId?: string;
}) {
  const base = useId();
  // Observable hydration signal: handlers are attached once this is "true" (tests wait on it).
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [chosen, setActive] = useState(defaultId ?? items[0]?.id);
  // An id that is not (or no longer) in `items` falls back to the first tab, so one tab is always reachable.
  const active = items.some((item) => item.id === chosen) ? chosen : items[0]?.id;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const select = (index: number) => {
    const item = items[index];
    if (!item) return;
    setActive(item.id);
    refs.current[index]?.focus();
  };
  return (
    <div data-slot="tabs" data-ready={ready}>
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-sys-line">
        {items.map((item, index) => {
          const selected = item.id === active;
          return (
            <button
              key={item.id}
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(index)}
              onKeyDown={(event) => {
                if (hasModifier(event)) return;
                const target = nextIndex(event.key, index, items.length);
                if (target === null) return;
                event.preventDefault();
                select(target);
              }}
              className={cn(
                "-mb-px min-h-[var(--sys-density-control)] border-b-2 px-3 text-compact font-semibold pointer-coarse:min-h-11",
                selected
                  ? "border-sys-accent text-sys-fg"
                  : "border-transparent text-sys-fg-secondary hover:text-sys-fg",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {items.map((item) => (
        <div
          key={item.id}
          role="tabpanel"
          id={`${base}-panel-${item.id}`}
          aria-labelledby={`${base}-tab-${item.id}`}
          hidden={item.id !== active}
          {...panelFocus}
          className="pt-4"
        >
          {item.panel}
        </div>
      ))}
    </div>
  );
}
