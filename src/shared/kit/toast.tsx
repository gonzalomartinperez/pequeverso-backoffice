import { cva } from "class-variance-authority";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";

export type ToastTone = "ok" | "critical" | "info";
export type ToastItem = { id: string; tone: ToastTone; message: string };

const ICON = { ok: CircleCheck, critical: CircleAlert, info: Info } as const;

const toast = cva("flex items-start gap-3 rounded-card border p-3 text-compact shadow-sys-2", {
  variants: {
    tone: {
      ok: "border-sys-ok-line bg-sys-ok-soft text-sys-ok-fg",
      critical: "border-sys-critical-line bg-sys-critical-soft text-sys-critical-fg",
      info: "border-sys-info-line bg-sys-info-soft text-sys-info-fg",
    },
  },
});

/**
 * Polite live region that stays in the DOM when empty, so messages added later are announced
 * (a region inserted together with its content is often missed). Errors use the same region:
 * they stay until dismissed, the caller decides when to drop a toast.
 */
export function ToastRegion({
  items,
  dismissLabel,
  onDismiss,
}: {
  items: ToastItem[];
  dismissLabel: string;
  onDismiss?: (id: string) => void;
}) {
  return (
    <div
      data-slot="toast-region"
      role="status"
      aria-live="polite"
      aria-atomic="false"
      aria-relevant="additions"
      className="fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {items.map((item) => {
        const Glyph = ICON[item.tone];
        return (
          <div
            key={item.id}
            data-slot="toast"
            data-tone={item.tone}
            className={toast({ tone: item.tone })}
          >
            <Glyph aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p className="flex-1">{item.message}</p>
            {onDismiss ? (
              <button
                type="button"
                aria-label={dismissLabel}
                onClick={() => onDismiss(item.id)}
                className="inline-flex size-6 items-center justify-center rounded-control hover:bg-sys-surface-hover pointer-coarse:size-11"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
