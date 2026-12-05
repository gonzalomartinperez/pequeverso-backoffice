"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "#shared/lib/cn.ts";

/**
 * Kit button (design playbook section 6). Heights follow the density tokens (`md`) and grow to
 * 44 px on coarse pointers. `loading` keeps the width (the label stays in layout, hidden) and sets
 * `aria-busy`; the control stays focusable but ignores activation (no onClick, no submit) while busy.
 */
export const buttonStyles = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-control border font-semibold whitespace-nowrap select-none transition-[background-color,border-color,color] duration-150 pointer-coarse:min-h-11 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary: "border-transparent bg-sys-accent text-sys-accent-fg hover:bg-sys-accent-hover",
        secondary: "border-sys-line-control bg-sys-surface text-sys-fg hover:bg-sys-surface-hover",
        ghost: "border-transparent bg-transparent text-sys-fg hover:bg-sys-surface-hover",
        destructive: "border-transparent bg-sys-critical text-sys-surface hover:bg-sys-critical-fg",
        link: "min-h-0 border-transparent px-0 text-sys-fg-link underline underline-offset-4",
      },
      size: {
        sm: "min-h-7 px-3 text-label",
        md: "min-h-[var(--sys-density-control)] px-4 text-compact",
        lg: "min-h-10 px-5 text-base",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonStyles> & { loading?: boolean };

export function KitButton({
  className,
  variant,
  size,
  loading = false,
  type = "button",
  disabled,
  onClick,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      data-slot="kit-button"
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={onClick}
      onClickCapture={
        loading
          ? (event) => {
              // preventDefault alone would still run onClick; busy means no activation at all.
              event.preventDefault();
              event.stopPropagation();
            }
          : undefined
      }
      className={cn(buttonStyles({ variant, size }), className)}
      {...props}
    >
      <span className={cn("inline-flex items-center gap-2", loading && "opacity-0")}>
        {children}
      </span>
      {loading ? (
        <Loader2
          aria-hidden="true"
          className="absolute size-4 motion-safe:animate-spin"
          data-slot="spinner"
        />
      ) : null}
    </button>
  );
}

/** Icon-only button: the accessible name is required by the type, and shown as the tooltip title. */
export function IconButton({
  label,
  className,
  size = "md",
  ...props
}: Omit<ButtonProps, "children" | "size"> & {
  label: string;
  size?: "sm" | "md" | "lg";
  children?: React.ReactNode;
}) {
  return (
    <KitButton
      {...props}
      aria-label={label}
      title={label}
      size={size}
      className={cn("aspect-square px-0", className)}
    />
  );
}
