import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { failureShare } from "../../domain/metric.ts";
import { acceptedRuns, type OpsSummary, type RunWindow } from "../../domain/summary.ts";
import { window24 } from "./answer.ts";

export type Kpi = {
  id: "completed" | "budget" | "failures" | "firstText";
  label: string;
  value: string;
  note: string;
  /** Only the remaining budget carries the gold marker (one per page). */
  marker: boolean;
  /** `firstText` only: the "¿Qué significa?" content. */
  meaning?: { p50: string; p95: string };
};

function failureNote(window: RunWindow | null): string {
  const share = window ? failureShare(window) : null;
  if (share?.state === "ok") return es.resumen.kpi.failuresShare(f.pct(share.value.percent));
  return share?.state === "empty" ? es.resumen.kpi.noAccepted : f.UNAVAILABLE;
}

/** Four tiles from the 24 h window and the budget; a missing reading is "No disponible", never 0. */
export function kpis(summary: OpsSummary): Kpi[] {
  const window = window24(summary);
  const accepted = window ? acceptedRuns(window.runs) : null;
  const budget = summary.budget;
  const remaining = f.usd(budget?.remainingMonth ?? null);
  const firstText = window?.latency.firstDelta ?? null;
  const p95 = firstText?.p95 ?? null;
  return [
    {
      id: "completed",
      label: es.resumen.kpi.completed,
      value: f.count(window?.runs.completed ?? null),
      note: accepted === null ? f.UNAVAILABLE : es.resumen.kpi.completedNote(f.count(accepted)),
      marker: false,
    },
    {
      id: "budget",
      label: es.resumen.kpi.budget,
      value: remaining,
      note:
        budget?.monthlyLimit == null
          ? f.UNAVAILABLE
          : es.resumen.kpi.budgetNote(f.usd(budget.monthlyLimit)),
      marker: remaining !== f.UNAVAILABLE,
    },
    {
      id: "failures",
      label: es.resumen.kpi.failures,
      value: f.count(window?.runs.failed ?? null),
      note: failureNote(window),
      marker: false,
    },
    {
      id: "firstText",
      label: es.resumen.kpi.firstText,
      value: f.ms(firstText?.p50 ?? null),
      note: es.resumen.kpi.firstTextNote,
      marker: false,
      meaning: {
        p50: es.resumen.kpi.meaningP50,
        p95: p95 === null ? f.UNAVAILABLE : es.resumen.kpi.meaningP95(f.ms(p95)),
      },
    },
  ];
}
