"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Copies `value` and reports what the clipboard really answered: copied or failed, never assumed.
 * The outcome sits in a polite live span, not a `role="status"` region: the shell owns the page's
 * announcer.
 */
export function CopyButton({
  value,
  label,
  copied,
  failed,
}: {
  value: string;
  label: string;
  copied: string;
  failed: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 4000);
    return () => clearTimeout(timer);
  }, [state]);
  const Glyph = state === "copied" ? Check : Copy;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button
        type="button"
        aria-label={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setState("copied");
          } catch {
            setState("failed");
          }
        }}
        className="inline-flex size-8 items-center justify-center rounded-control hover:bg-sys-surface-hover focus-visible:outline-3 focus-visible:outline-sys-ring pointer-coarse:size-11"
      >
        <Glyph aria-hidden="true" className="size-4" />
      </button>
      <span
        aria-live="polite"
        className="max-w-40 whitespace-normal text-caption text-sys-fg-secondary"
      >
        {state === "copied" ? copied : null}
        {state === "failed" ? failed : null}
      </span>
    </span>
  );
}
