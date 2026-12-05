import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { type RunOutcome as Outcome, RUN_OUTCOMES, type RunWindow } from "../../domain/summary.ts";

export type Part = { outcome: Outcome; count: number; share: number; x: number; width: number };
export type Proportion = {
  total: number;
  parts: Part[];
  /** Outcomes the API did not report: listed in words, never drawn as an empty or zero slice. */
  missing: Outcome[];
};

/** Outcome shares of one window on a 0-100 scale (SVG user units); null counts are not drawn. */
export function proportion(runs: RunWindow["runs"]): Proportion {
  const missing = RUN_OUTCOMES.filter((outcome) => runs[outcome] === null);
  const known = RUN_OUTCOMES.flatMap((outcome) => {
    const count = runs[outcome];
    return count === null || count <= 0 ? [] : [{ outcome, count }];
  });
  const total = known.reduce((sum, part) => sum + part.count, 0);
  let x = 0;
  const parts = known.map(({ outcome, count }) => {
    const width = (count / total) * 100;
    const part = { outcome, count, share: Math.round((count / total) * 1000) / 10, x, width };
    x += width;
    return part;
  });
  return { total, parts, missing };
}

export function proportionLabel(data: Proportion): string {
  const parts = data.parts
    .map((part) =>
      es.resumen.outcomes.part(
        es.operations.runs.outcome[part.outcome],
        f.count(part.count),
        f.pct(part.share),
      ),
    )
    .join(", ");
  return data.missing.length === 0
    ? es.resumen.outcomes.label(parts)
    : `${es.resumen.outcomes.label(parts)}. ${missingNote(data.missing)}`;
}

/** Spoken and visible note for outcomes the API did not report. */
export function missingNote(missing: readonly Outcome[]): string {
  return es.resumen.outcomes.unavailableParts(
    missing.map((outcome) => es.operations.runs.outcome[outcome]).join(", "),
  );
}
