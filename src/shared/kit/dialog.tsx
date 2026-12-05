"use client";

import { X } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useId, useRef } from "react";
import { cn } from "#shared/lib/cn.ts";

/**
 * Modal dialog on the native `<dialog>`: the browser traps focus, makes the rest inert, closes on
 * Escape and returns focus to the opener. `side` turns it into a sheet that slides from the edge;
 * the slide is transform only and removed under reduced motion.
 */
export function Dialog({
  open,
  onClose,
  title,
  closeLabel,
  side,
  className,
  initialFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  side?: "right" | "bottom";
  /** Merged last: a sheet that needs another width passes a max-w class. */
  className?: string;
  /** Control that takes focus on open instead of the first focusable one (a search field). */
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const syncing = useRef(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    syncing.current = true;
    if (open && !node.open) {
      node.showModal();
      initialFocus?.current?.focus();
    }
    if (!open && node.open) node.close();
    syncing.current = false;
    // Unmounting while open must still release the top layer and return focus to the opener.
    return () => {
      if (node.open) node.close();
    };
  }, [open, initialFocus]);
  return (
    <dialog
      ref={ref}
      data-slot={side ? "sheet" : "dialog"}
      aria-labelledby={titleId}
      onClose={() => {
        // `close` also fires for prop-driven closes; only user dismissals notify the parent.
        if (!syncing.current && open) onClose();
      }}
      onPointerDown={(event) => {
        // Backdrop press closes; Escape is the keyboard path and is handled natively.
        const node = ref.current;
        if (!node || event.target !== node) return;
        const box = node.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (!inside) onClose();
      }}
      className={cn(
        "bg-sys-surface-raised text-sys-fg shadow-sys-3 backdrop:bg-sys-overlay",
        side === "right" &&
          "m-0 ml-auto h-dvh max-h-none w-full max-w-md rounded-none motion-safe:open:animate-[kit-slide-in_200ms_ease-out]",
        side === "bottom" && "m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-card",
        !side && "m-auto w-full max-w-lg rounded-card",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4 p-5 pb-0">
        <h2 id={titleId} className="font-display text-card-title font-bold">
          {title}
        </h2>
        <button
          type="button"
          aria-label={closeLabel}
          onClick={onClose}
          className="inline-flex size-8 items-center justify-center rounded-control hover:bg-sys-surface-hover pointer-coarse:size-11"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}
