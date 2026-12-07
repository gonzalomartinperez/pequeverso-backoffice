"use client";

import { Check } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { cn } from "#shared/lib/cn.ts";
import { hasModifier, nextIndex } from "./roving.ts";

/** `checked` (true or false) turns the item into a radio choice (`menuitemradio`, `aria-checked`). */
export type MenuItem = {
  id: string;
  label: string;
  onSelect: () => void;
  /** The menu stays open after the item runs (an action that can fail and reports inside it). */
  keepOpen?: boolean;
  destructive?: boolean;
  checked?: boolean;
  /** Consecutive items with the same group are wrapped in a labelled `role="group"`. */
  group?: string;
};

type Section = { group: string | undefined; entries: { item: MenuItem; index: number }[] };

function sectionsOf(items: MenuItem[]): Section[] {
  const sections: Section[] = [];
  items.forEach((item, index) => {
    const last = sections.at(-1);
    if (last && last.group === item.group) last.entries.push({ item, index });
    else sections.push({ group: item.group, entries: [{ item, index }] });
  });
  return sections;
}

/**
 * Menu on the native Popover API: the browser handles light dismiss, Escape and top-layer
 * stacking. Items form a roving group (arrow keys, Home, End); selecting an item closes the menu.
 */
export function Menu({
  trigger,
  items,
  label,
  header,
}: {
  trigger: ReactNode;
  items: MenuItem[];
  label: string;
  /** Non-interactive content above the items (identity, for instance); outside the menu role. */
  header?: ReactNode;
}) {
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const focusItem = (index: number) =>
    popover.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]')[index]?.focus();
  return (
    <div data-slot="menu" className="relative inline-block">
      <button
        ref={opener}
        type="button"
        popoverTarget={id}
        aria-haspopup="menu"
        onKeyDown={(event) => {
          // WAI-ARIA menu button: ArrowDown opens the menu (Enter and Space open it natively).
          if (event.key !== "ArrowDown" || hasModifier(event)) return;
          event.preventDefault();
          if (!popover.current?.matches(":popover-open")) popover.current?.showPopover();
        }}
        className="inline-flex min-h-[var(--sys-density-control)] items-center gap-2 rounded-control border border-sys-line-control bg-sys-surface px-3 text-compact font-semibold text-sys-fg hover:bg-sys-surface-hover pointer-coarse:min-h-11"
      >
        {trigger}
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        onBeforeToggle={(event) => {
          // The popover lives in the top layer, so place it under its trigger explicitly.
          if (event.newState !== "open" || !opener.current) return;
          const rect = opener.current.getBoundingClientRect();
          const style = event.currentTarget.style;
          style.position = "fixed";
          style.top = `${rect.bottom + 4}px`;
          style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 184))}px`;
          style.right = "auto";
          style.bottom = "auto";
        }}
        onToggle={(event) => {
          if (event.currentTarget.matches(":popover-open")) focusItem(0);
        }}
        className="m-0 min-w-44 rounded-card border border-sys-border-elev bg-sys-surface-raised p-1 shadow-sys-2"
      >
        {header}
        <div role="menu" aria-label={label}>
          {sectionsOf(items).map((section) => {
            const entries = section.entries.map(({ item, index }) => (
              <MenuEntry
                key={item.id}
                item={item}
                onPick={() => {
                  item.onSelect();
                  if (!item.keepOpen) popover.current?.hidePopover();
                }}
                onTab={() => popover.current?.hidePopover()}
                onArrow={(key) => nextIndex(key, index, items.length, "vertical")}
                focusItem={focusItem}
              />
            ));
            if (!section.group) return entries;
            return (
              <fieldset
                key={section.group}
                aria-label={section.group}
                className="m-0 min-w-0 border-0 p-0"
              >
                {entries}
              </fieldset>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function MenuEntry({
  item,
  onPick,
  onTab,
  onArrow,
  focusItem,
}: {
  item: MenuItem;
  onPick: () => void;
  onTab: () => void;
  onArrow: (key: string) => number | null;
  focusItem: (index: number) => void;
}) {
  return (
    <button
      type="button"
      {...(item.checked === undefined
        ? { role: "menuitem" }
        : { role: "menuitemradio", "aria-checked": item.checked })}
      tabIndex={-1}
      onClick={onPick}
      onKeyDown={(event) => {
        if (event.key === "Tab") {
          onTab();
          return;
        }
        if (hasModifier(event)) return;
        const target = onArrow(event.key);
        if (target === null) return;
        event.preventDefault();
        focusItem(target);
      }}
      className={cn(
        "flex min-h-8 w-full items-center rounded-control px-3 text-left text-compact hover:bg-sys-surface-hover focus-visible:bg-sys-surface-hover pointer-coarse:min-h-11",
        item.destructive ? "text-sys-critical" : "text-sys-fg",
      )}
    >
      {item.label}
      {item.checked ? <Check aria-hidden="true" className="ml-auto size-4" /> : null}
    </button>
  );
}
