import { cva } from "class-variance-authority";

/**
 * Class recipe of the kit button, in a plain module so server components can style a link as a
 * button (`button.tsx` is a client module and its exports cannot be called from the server).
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
