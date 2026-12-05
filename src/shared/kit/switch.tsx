"use client";

import { type ComponentProps, useState } from "react";
import { cn } from "#shared/lib/cn.ts";

/**
 * Switch: a button with `role="switch"` and `aria-checked`, controlled or uncontrolled. Space and
 * Enter toggle it natively because it is a button; the label comes from `Choice` or `aria-label`.
 */
export function Switch({
  checked,
  defaultChecked = false,
  onCheckedChange,
  onClick,
  className,
  ...props
}: Omit<ComponentProps<"button">, "role" | "onChange" | "type" | "aria-checked"> & {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}) {
  const [inner, setInner] = useState(defaultChecked);
  const on = checked ?? inner;
  return (
    <button
      {...props}
      data-slot="switch"
      type="button"
      role="switch"
      aria-checked={on}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        setInner(!on);
        onCheckedChange?.(!on);
      }}
      className={cn(
        "inline-flex h-5 w-9 shrink-0 items-center rounded-pill border border-sys-line-control bg-sys-surface-inset transition-colors aria-checked:border-transparent aria-checked:bg-sys-accent disabled:opacity-50 pointer-coarse:h-6 pointer-coarse:w-11",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "ml-0.5 size-3.5 rounded-pill bg-sys-fg-muted transition-transform pointer-coarse:size-4.5 motion-reduce:transition-none",
          on && "translate-x-4 bg-sys-accent-fg pointer-coarse:translate-x-5",
        )}
      />
    </button>
  );
}
