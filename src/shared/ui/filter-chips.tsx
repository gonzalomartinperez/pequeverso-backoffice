import { Check } from "lucide-react";
import { cn } from "#shared/lib/cn.ts";

export type Chip = { id: string; label: string; href: string; active: boolean };

/**
 * One labelled group of filter links (no JavaScript). The chosen chip carries `aria-current`, a
 * check and a heavier border, so it never depends on colour alone. Targets are 44 px tall.
 */
export function FilterChips({ label, chips }: { label: string; chips: Chip[] }) {
  return (
    <nav aria-label={label} className="min-w-0">
      <p aria-hidden="true" className="text-label text-sys-fg-secondary">
        {label}
      </p>
      <ul className="m-0 mt-1 flex min-w-0 list-none flex-wrap gap-2 p-0">
        {chips.map((chip) => (
          <li key={chip.id} className="min-w-0">
            <a
              href={chip.href}
              aria-current={chip.active ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-control border px-3 text-compact [overflow-wrap:anywhere] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sys-ring",
                chip.active
                  ? "border-2 border-sys-fg bg-sys-accent-soft font-extrabold text-sys-fg"
                  : "border-sys-line-control bg-sys-surface text-sys-fg hover:bg-sys-surface-hover",
              )}
            >
              {chip.active ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
              {chip.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
