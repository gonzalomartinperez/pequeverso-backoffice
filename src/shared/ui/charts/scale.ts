/** Tick math for owned charts (pure). Ticks start at zero and the last one is the axis top. */
const STEPS = [1, 2, 2.5, 5, 10];
const INTEGER_STEPS = [1, 2, 5, 10];
/** Upper bound of axis intervals: keeps the tick loop finite whatever the caller passes. */
const MAX_INTERVALS = 20;

export type Ticks = { top: number; ticks: number[] };

const clean = (value: number) => Number(value.toFixed(10));

/** Smallest "nice" step (1, 2, 2.5, 5 times a power of ten) that fits `max` in `count` intervals. */
export function niceTicks(max: number, count = 4, integer = false): Ticks {
  const steps = integer ? INTEGER_STEPS : STEPS;
  count = Math.min(Math.max(Math.floor(count) || 1, 1), MAX_INTERVALS);
  const safe = Number.isFinite(max) && max > 0 ? max : 1;
  const rough = safe / Math.max(count, 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const pick = steps.find((s) => s * magnitude >= rough * (1 - 1e-9)) ?? 10;
  const step = Math.max(clean(pick * magnitude), integer ? 1 : 0);
  const top = clean(Math.ceil(safe / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let i = 0; i * step <= top + step / 1e6 && i <= MAX_INTERVALS * 3; i++)
    ticks.push(clean(i * step));
  return { top, ticks };
}

/** Linear map of `value` in [0, top] onto [0, size]; never leaves the range. */
export function scale(value: number, top: number, size: number): number {
  if (!(top > 0)) return 0;
  return Math.min(Math.max(value / top, 0), 1) * size;
}
