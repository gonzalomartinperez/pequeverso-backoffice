"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";

/**
 * Tooltip shown on hover and on keyboard focus of the wrapped control, linked by
 * `aria-describedby`. It satisfies WCAG 1.4.13: Escape dismisses it without moving focus, the
 * pointer can move onto it (the bubble touches the control through padding, no gap), and it stays
 * until hover or focus leaves. The text supplements the control's name, it never replaces it.
 * The reveal is an opacity change, instant under reduced motion.
 */
export function Tooltip({
  text,
  children,
}: {
  text: string;
  children: (describedBy: { "aria-describedby": string }) => ReactNode;
}) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  const wrapper = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = wrapper.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDismissed(true);
    };
    const reset = () => setDismissed(false);
    document.addEventListener("keydown", onKey);
    node?.addEventListener("pointerleave", reset);
    node?.addEventListener("focusout", reset);
    return () => {
      document.removeEventListener("keydown", onKey);
      node?.removeEventListener("pointerleave", reset);
      node?.removeEventListener("focusout", reset);
    };
  }, []);
  return (
    <span ref={wrapper} data-slot="tooltip" className="group relative inline-flex">
      {children({ "aria-describedby": id })}
      <span
        id={id}
        role="tooltip"
        className="absolute top-full left-1/2 z-60 -translate-x-1/2 pt-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none data-dismissed:hidden"
        data-dismissed={dismissed || undefined}
      >
        <span className="block rounded-control bg-sys-fg px-2 py-1 text-caption whitespace-nowrap text-sys-canvas">
          {text}
        </span>
      </span>
    </span>
  );
}
