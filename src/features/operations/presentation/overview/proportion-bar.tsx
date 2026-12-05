import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import { StatusPill } from "#shared/kit/status-pill.tsx";
import * as f from "#shared/lib/format.ts";
import type { RunWindow } from "../../domain/summary.ts";
import { missingNote, proportion, proportionLabel } from "./proportion.ts";

const FILL = {
  completed: "fill-sys-ok",
  failed: "fill-sys-critical",
  cancelled: "fill-sys-unknown",
  interrupted: "fill-sys-warn",
  refused: "fill-sys-plum",
} as const;

/** Owned server-rendered SVG: no client JavaScript. Every slice has a glyph-and-label twin below. */
export function ProportionBar({ runs }: { runs: RunWindow["runs"] | null }) {
  const data = runs ? proportion(runs) : null;
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="proportion">
      <h2 className="text-card-title">{es.resumen.outcomes.title}</h2>
      <p className="mt-1 text-compact text-sys-fg-muted">{es.resumen.outcomes.description}</p>
      {data === null || data.total === 0 ? (
        <p className="mt-3 text-compact text-sys-fg-secondary">
          {data === null ? f.UNAVAILABLE : es.resumen.outcomes.none}
        </p>
      ) : (
        <>
          <svg
            role="img"
            aria-label={proportionLabel(data)}
            viewBox="0 0 100 6"
            preserveAspectRatio="none"
            className="mt-3 h-4 w-full"
          >
            {data.parts.map((part) => (
              <rect
                key={part.outcome}
                x={part.x}
                y="0"
                width={Math.max(part.width - 0.6, 0.4)}
                height="6"
                rx="0.8"
                className={FILL[part.outcome]}
              />
            ))}
          </svg>
          <ul className="mt-3 flex list-none flex-wrap gap-x-4 gap-y-2 p-0 text-compact">
            {data.parts.map((part) => (
              <li key={part.outcome} className="flex items-center gap-2">
                <StatusPill outcome={part.outcome} />
                <span className="tabular-nums">
                  {f.count(part.count)} ({f.pct(part.share)})
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {data && data.missing.length > 0 ? (
        <p className="mt-2 text-compact text-sys-fg-muted">{missingNote(data.missing)}</p>
      ) : null}
    </KitCard>
  );
}
