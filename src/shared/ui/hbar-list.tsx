import { cn } from "#shared/lib/cn.ts";

export type HBarItem = { id: string; label: string; text: string; share: number };

/**
 * Horizontal bars with the value written next to each label (text and bar, never bar alone).
 * `share` is 0-100. Owned server-rendered SVG: no client JavaScript.
 */
export function HBarList({ items, className }: { items: HBarItem[]; className?: string }) {
  return (
    <ul className={cn("m-0 flex min-w-0 list-none flex-col gap-2 p-0", className)}>
      {items.map((item) => (
        <li key={item.id} className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-compact">
            <span className="min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
            <span className="tabular-nums">{item.text}</span>
          </div>
          <svg
            aria-hidden="true"
            viewBox="0 0 100 3"
            preserveAspectRatio="none"
            className="mt-1 h-2 w-full"
          >
            <rect width="100" height="3" rx="1" className="fill-sys-surface-inset" />
            <rect width={Math.max(item.share, 1)} height="3" rx="1" className="fill-sys-viz-1" />
          </svg>
        </li>
      ))}
    </ul>
  );
}
