import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import type { Kpi } from "./kpis.ts";

function Meaning({ meaning }: { meaning: NonNullable<Kpi["meaning"]> }) {
  return (
    <details className="mt-1 text-compact">
      <summary className="min-h-6 cursor-pointer text-sys-fg-link underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-sys-ring">
        {es.resumen.kpi.meaning}
      </summary>
      <p className="mt-1 text-sys-fg-secondary">{meaning.p50}</p>
      <p className="mt-1 text-sys-fg-secondary">{meaning.p95}</p>
    </details>
  );
}

/** Four tiles; only the remaining budget carries the gold marker. */
export function KpiRow({ items }: { items: Kpi[] }) {
  return (
    <ul
      aria-label={es.resumen.kpiLabel}
      className="m-0 grid min-w-0 list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 xl:grid-cols-4"
    >
      {items.map((kpi) => (
        <li key={kpi.id} className="min-w-0" data-testid={`kpi-${kpi.id}`}>
          <KitCard surface="paper" padding="compact" className="h-full">
            <p className="text-label text-sys-fg-secondary">{kpi.label}</p>
            <p className="mt-1 text-kpi tabular-nums">
              <span data-marker={kpi.marker || undefined}>{kpi.value}</span>
            </p>
            <p className="mt-1 text-compact text-sys-fg-muted">{kpi.note}</p>
            {kpi.meaning ? <Meaning meaning={kpi.meaning} /> : null}
          </KitCard>
        </li>
      ))}
    </ul>
  );
}
