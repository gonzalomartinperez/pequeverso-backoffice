import type { ComponentProps } from "react";
import { cn } from "#shared/lib/cn.ts";

/** Quiet label next to a heading or a figure (for example "Datos sintéticos"). */
export function Badge({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex items-center gap-1 rounded-pill border border-sys-line bg-sys-surface-inset px-2 py-0.5 text-label font-semibold text-sys-fg-secondary [&_svg]:size-3.5 [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  );
}
