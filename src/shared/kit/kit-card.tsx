import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "#shared/lib/cn.ts";

const card = cva("rounded-card border text-sys-fg", {
  variants: {
    surface: {
      flat: "border-sys-line bg-sys-surface",
      paper: "border-sys-border-elev bg-sys-surface-raised shadow-sys-1",
      inset: "border-sys-line-subtle bg-sys-surface-inset",
    },
    padding: { default: "p-5", compact: "p-4", none: "" },
  },
  defaultVariants: { surface: "flat", padding: "default" },
});

export function KitCard({
  surface,
  padding,
  className,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof card>) {
  return (
    <div data-slot="kit-card" className={cn(card({ surface, padding }), className)} {...props} />
  );
}
