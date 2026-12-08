import type { ReactNode } from "react";
import { cn } from "#shared/lib/cn.ts";

/** Dashboard section: a labelled region with a heading and optional description. */
export function Section({
  id,
  title,
  description,
  children,
  className,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className={cn(
        "min-w-0 rounded-card border border-sys-line bg-sys-surface-raised p-5 shadow-sys-1 sm:p-6",
        className,
      )}
    >
      {/* tabIndex -1: focus target after an action removes the control that had focus. */}
      <h2 id={`${id}-title`} tabIndex={-1} className="text-title focus-visible:outline-none">
        {title}
      </h2>
      {description ? <p className="mt-1 text-small text-sys-fg-muted">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Closed-by-default disclosure for technical detail kept out of the plain-language reading. */
export function Disclosure({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="mt-2 text-compact">
      <summary className="min-h-6 cursor-pointer text-sys-fg-link underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-sys-ring">
        {summary}
      </summary>
      <div className="mt-1">{children}</div>
    </details>
  );
}

/** Term/value pairs. Values that are not available stay visibly marked as such. */
export function Facts({ items }: { items: { term: string; value: ReactNode; hint?: string }[] }) {
  return (
    <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 [overflow-wrap:anywhere] sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.term} className="min-w-0">
          <dt className="text-small font-semibold text-sys-fg-muted">{item.term}</dt>
          <dd className="mt-0.5 text-body text-sys-fg [overflow-wrap:anywhere]">{item.value}</dd>
          {item.hint ? <dd className="text-tiny text-sys-fg-muted">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/**
 * Horizontal scroll region for wide tables, reachable by keyboard. `relative` keeps absolutely
 * positioned descendants (the `sr-only` header text) inside the scroll clip; `scroll-cue` shades
 * an edge while more columns are hidden behind it. The cue's covers use `--surface-raised`, so place
 * the region on a raised surface (every `Section` is one).
 */
export function TableRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a horizontally scrollable region must be keyboard-scrollable (WCAG 2.1.1, axe scrollable-region-focusable)
      tabIndex={0}
      className="scroll-cue relative overflow-x-auto rounded-card border border-sys-line"
    >
      {children}
    </section>
  );
}

export const th =
  "bg-sys-surface-inset px-3 py-2 text-left text-small font-semibold text-sys-fg-secondary";
export const td = "border-t border-sys-line px-3 py-2 text-small text-sys-fg tabular-nums";
