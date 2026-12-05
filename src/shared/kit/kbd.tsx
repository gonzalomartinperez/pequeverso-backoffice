import type { ComponentProps } from "react";
import { cn } from "#shared/lib/cn.ts";

export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-control border border-sys-line-control bg-sys-surface-inset px-1 font-mono text-caption text-sys-fg-secondary",
        className,
      )}
      {...props}
    />
  );
}
