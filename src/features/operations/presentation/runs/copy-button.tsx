"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";

/** Copies `value` and reports what the clipboard really answered: copied or failed, never assumed. */
export function CopyButton({ value }: { value: string }) {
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
        aria-label={`${es.runsView.copy} ${value}`}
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
      <span role="status" className="max-w-32 whitespace-normal text-caption text-sys-fg-secondary">
        {state === "copied" ? es.runsView.copied : null}
        {state === "failed" ? es.runsView.copyFailed : null}
      </span>
    </span>
  );
}
