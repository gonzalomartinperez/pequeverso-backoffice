import { CircleAlert, FlaskConical, Radio } from "lucide-react";
import { es } from "#shared/i18n/messages/client.ts";
import { cn } from "#shared/lib/cn.ts";

export type StripData = { kind: "synthetic" | "live" | "unavailable" } | null;

const KINDS = {
  synthetic: { Icon: FlaskConical, text: es.shell.strip.synthetic },
  live: { Icon: Radio, text: es.shell.strip.live },
  unavailable: { Icon: CircleAlert, text: es.shell.strip.unavailable },
} as const;

/**
 * The one row that replaces the loud banners: environment, then what the data is (live,
 * synthetic, unavailable). Synthetic data flips it to the warning tone with an icon and text,
 * never colour alone. The full warning is never cut: below 640 px a short visible form
 * replaces it while the full sentence stays in the accessible name and the `title`. It carries no
 * read time: a layout survives client navigation, so a time here would go stale. `null` data is
 * the neutral placeholder while the reading streams in, with the same height; it carries no
 * test id and is hidden from assistive technology, so only the final strip is addressable.
 */
export function StatusStrip({ environment, data }: { environment: string; data: StripData }) {
  const synthetic = data?.kind === "synthetic";
  const state = data ? KINDS[data.kind] : null;
  return (
    <section
      aria-label={es.shell.strip.label}
      {...(data
        ? { "data-testid": "status-strip", "data-kind": data.kind }
        : { "aria-hidden": true })}
      className={cn(
        "shell-gutter flex min-h-(--shell-strip) items-center gap-3 border-b text-label",
        synthetic
          ? "border-sys-warn-line bg-sys-warn-soft text-sys-warn-fg"
          : "border-sys-line bg-sys-surface-inset text-sys-fg-secondary",
      )}
    >
      <span className="shrink-0 font-semibold">{environment}</span>
      {state ? (
        <span
          data-testid={synthetic ? "synthetic-banner" : undefined}
          title={state.text}
          className="flex items-center gap-1.5"
        >
          <state.Icon aria-hidden="true" className="size-4 shrink-0" />
          {synthetic ? (
            <>
              <span aria-hidden="true" className="sm:hidden">
                {es.shell.strip.syntheticShort}
              </span>
              <span className="sr-only sm:not-sr-only">{state.text}</span>
            </>
          ) : (
            <span>{state.text}</span>
          )}
        </span>
      ) : null}
    </section>
  );
}
