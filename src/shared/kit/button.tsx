"use client";

import type { VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "#shared/lib/cn.ts";
import { buttonStyles } from "./button-styles.ts";

/**
 * Kit button (design playbook section 6). Heights follow the density tokens (`md`) and grow to
 * 44 px on coarse pointers. `loading` keeps the width (the label stays in layout, hidden) and sets
 * `aria-busy`; the control stays focusable but ignores activation (no onClick, no submit) while busy.
 */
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
