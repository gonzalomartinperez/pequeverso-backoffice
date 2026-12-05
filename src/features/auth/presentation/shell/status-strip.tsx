import { CircleAlert, FlaskConical, Radio } from "lucide-react";
import { es } from "#shared/i18n/es.ts";
import { cn } from "#shared/lib/cn.ts";

export type StripData =
  | { kind: "synthetic" | "live"; readAt: string }
  | { kind: "unavailable" }
  | null;

/**
 * The one row that replaces the loud banners: environment, then what the data is (live,
 * synthetic, unavailable) and when it was read. Synthetic data flips it to the warning tone with
 * an icon and text, never colour alone. `null` data is the neutral placeholder while the
 * reading streams in, with the same height so nothing shifts.
 */
const KINDS = {
  synthetic: { Icon: FlaskConical, text: es.shell.strip.synthetic },
  live: { Icon: Radio, text: es.shell.strip.live },
  unavailable: { Icon: CircleAlert, text: es.shell.strip.unavailable },
} as const;

export function StatusStrip({ environment, data }: { environment: string; data: StripData }) {
  const synthetic = data?.kind === "synthetic";
  const state = data ? KINDS[data.kind] : null;
  return (
    <section
      aria-label={es.shell.strip.label}
      data-testid="status-strip"
      data-kind={data?.kind ?? "pending"}
      className={cn(
        "shell-gutter flex h-(--shell-strip) items-center gap-3 border-b text-label whitespace-nowrap",
        synthetic
          ? "border-sys-warn-line bg-sys-warn-soft text-sys-warn-fg"
          : "border-sys-line bg-sys-surface-inset text-sys-fg-secondary",
      )}
    >
      <span className="font-semibold">{environment}</span>
      {state ? (
        <span
          data-testid={synthetic ? "synthetic-banner" : undefined}
          className="flex min-w-0 items-center gap-1.5"
        >
          <state.Icon aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{state.text}</span>
        </span>
      ) : null}
      {data && data.kind !== "unavailable" ? (
        <span className="ml-auto hidden shrink-0 sm:inline">
          {es.shell.strip.readAt(data.readAt)}
        </span>
      ) : null}
    </section>
  );
}
