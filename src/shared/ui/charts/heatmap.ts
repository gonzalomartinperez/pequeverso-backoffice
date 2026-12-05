export const HEAT_STEPS = 5;

export type HeatCell = { x: number; y: number; state: "value" | "withheld"; value: number };
export type HeatStep = 1 | 2 | 3 | 4 | 5;

/** Five discrete steps over (0, max]; a non-zero value never falls into "no data". */
export function heatStep(value: number, max: number): HeatStep {
  if (!(max > 0) || !(value > 0)) return 1;
  return Math.min(HEAT_STEPS, Math.max(1, Math.ceil((value / max) * HEAT_STEPS))) as HeatStep;
}

/** Inclusive integer ranges of each step, for the text legend ("1 a 3"). Steps with no integer are dropped. */
export function heatLegend(max: number): { step: HeatStep; from: number; to: number }[] {
  const out: { step: HeatStep; from: number; to: number }[] = [];
  for (let step = 1; step <= HEAT_STEPS; step++) {
    const from = Math.floor(((step - 1) * max) / HEAT_STEPS) + 1;
    const to = Math.floor((step * max) / HEAT_STEPS);
    if (to >= from && from <= max) out.push({ step: step as HeatStep, from, to });
  }
  return out;
}

export function heatMax(cells: readonly HeatCell[]): number {
  return Math.max(0, ...cells.filter((c) => c.state === "value").map((c) => c.value));
}

const decimal = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });

/**
 * Text drawn inside a cell and its font size (viewBox units): the size shrinks with the digit
 * count and values above 999 turn compact ("1,2 k"); the table twin keeps the exact number.
 */
export function heatLabel(value: number): { text: string; size: number } {
  if (value > 999) return { text: `${decimal.format(Math.round(value / 100) / 10)} k`, size: 2.4 };
  const digits = String(Math.trunc(value)).length;
  return { text: String(Math.trunc(value)), size: digits <= 2 ? 3.6 : 3 };
}
