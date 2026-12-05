"use client";

import { type ReactNode, useId, useRef } from "react";
import { cn } from "#shared/lib/cn.ts";
import { hasModifier, nextIndex } from "./roving.ts";

export type MenuItem = { id: string; label: string; onSelect: () => void; destructive?: boolean };

/**
 * Menu on the native Popover API: the browser handles light dismiss, Escape and top-layer
 * stacking. Items form a roving group (arrow keys, Home, End); selecting an item closes the menu.
 */
export function Menu({
  trigger,
  items,
  label,
}: {
  trigger: ReactNode;
  items: MenuItem[];
  label: string;
}) {
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const focusItem = (index: number) =>
    popover.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')[index]?.focus();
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
        role="menu"
        aria-label={label}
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
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              item.onSelect();
              popover.current?.hidePopover();
            }}
            onKeyDown={(event) => {
              if (event.key === "Tab") {
                popover.current?.hidePopover();
                return;
              }
              if (hasModifier(event)) return;
              const target = nextIndex(event.key, index, items.length, "vertical");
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
          </button>
        ))}
      </div>
    </div>
  );
}
