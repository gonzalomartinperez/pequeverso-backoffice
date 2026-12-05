"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const SHOWN_MS = 4000;

/**
 * Copies `value` and reports what the clipboard really answered: copied or failed, never assumed.
 * The outcome is transient visible text, not a live region: the shell owns the page's only polite
 * announcer. `data-ready` is set once the click handler is attached and `data-armed` carries the
 * number of the copy whose message timer is running (both set in effects, so tests can wait on
 * them instead of guessing when React has committed).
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
  const [ready, setReady] = useState(false);
  // A new object per click, so a second click restarts the timer even for the same outcome.
  const [result, setResult] = useState<{ kind: "copied" | "failed"; n: number } | null>(null);
  const copies = useRef(0);
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (result === null) return;
    const timer = setTimeout(() => setResult(null), SHOWN_MS);
    root.current?.setAttribute("data-armed", String(result.n));
    return () => clearTimeout(timer);
  }, [result]);
  const Glyph = result?.kind === "copied" ? Check : Copy;
  return (
    <span ref={root} className="inline-flex flex-wrap items-center gap-1" data-ready={ready}>
      <button
        type="button"
        aria-label={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            copies.current += 1;
            setResult({ kind: "copied", n: copies.current });
          } catch {
            copies.current += 1;
            setResult({ kind: "failed", n: copies.current });
          }
        }}
        className="inline-flex size-8 items-center justify-center rounded-control hover:bg-sys-surface-hover focus-visible:outline-3 focus-visible:outline-sys-ring pointer-coarse:size-11"
      >
        <Glyph aria-hidden="true" className="size-4" />
      </button>
      <span className="max-w-40 whitespace-normal text-caption text-sys-fg-secondary">
        {result?.kind === "copied" ? copied : null}
        {result?.kind === "failed" ? failed : null}
      </span>
    </span>
  );
}
