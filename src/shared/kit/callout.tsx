import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "#shared/lib/cn.ts";

/** Inline status message. Announcements are the caller's choice (`role="status"` / `alert`). */
const callout = cva(
  "flex items-start gap-3 rounded-card border px-4 py-3 text-compact text-sys-fg [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0",
  {
    variants: {
      tone: {
        info: "border-sys-info-line bg-sys-info-soft [&>svg]:text-sys-info-fg",
        warn: "border-sys-warn-line bg-sys-warn-soft [&>svg]:text-sys-warn-fg",
        critical: "border-sys-critical-line bg-sys-critical-soft [&>svg]:text-sys-critical-fg",
      },
    },
    defaultVariants: { tone: "info" },
  },
);

export function Callout({
  className,
  tone,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof callout>) {
  return <div data-slot="callout" className={cn(callout({ tone }), className)} {...props} />;
}
