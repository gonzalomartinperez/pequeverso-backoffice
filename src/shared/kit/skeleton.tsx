import type { ComponentProps } from "react";
import { cn } from "#shared/lib/cn.ts";

/**
 * Loading placeholder. The pulse is opacity only and is removed under reduced motion; the
 * placeholder is hidden from assistive technology, so the loading region carries `aria-busy`.
 */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        "rounded-control bg-sys-surface-inset motion-safe:animate-[pulse_1.2s_ease-in-out_infinite]",
        className,
      )}
      {...props}
    />
  );
}
