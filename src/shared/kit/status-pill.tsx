import { cva } from "class-variance-authority";
import { Ban, Check, Minus, Pause, X } from "lucide-react";
import type { ComponentProps } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { cn } from "#shared/lib/cn.ts";

export const OUTCOMES = ["completed", "failed", "cancelled", "interrupted", "refused"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Outcome encoding: always glyph plus label, never colour alone (design playbook 5.2). */
const ENCODING = {
  completed: { Glyph: Check, tone: "ok" },
  failed: { Glyph: X, tone: "critical" },
  cancelled: { Glyph: Minus, tone: "unknown" },
  interrupted: { Glyph: Pause, tone: "warn" },
  refused: { Glyph: Ban, tone: "plum" },
} as const;

const pill = cva(
  "inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 text-label font-semibold whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      tone: {
        ok: "border-sys-ok-line bg-sys-ok-soft text-sys-ok-fg",
        critical: "border-sys-critical-line bg-sys-critical-soft text-sys-critical-fg",
        unknown: "border-sys-unknown-line bg-sys-unknown-soft text-sys-unknown-fg",
        warn: "border-sys-warn-line bg-sys-warn-soft text-sys-warn-fg",
        plum: "border-sys-plum-line bg-sys-plum-soft text-sys-plum-fg",
      },
    },
  },
);

export function StatusPill({
  outcome,
  className,
  ...props
}: { outcome: Outcome } & ComponentProps<"span">) {
  const { Glyph, tone } = ENCODING[outcome];
  return (
    <span
      data-slot="status-pill"
      data-outcome={outcome}
      className={cn(pill({ tone }), className)}
      {...props}
    >
      <Glyph aria-hidden="true" />
      {es.operations.runs.outcome[outcome]}
    </span>
  );
}
