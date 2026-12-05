/**
 * Consumo budget view-model (pure): the key line, "la regla" geometry, "el libro" rows and the
 * month projection. Every figure comes from the same summary fields as Resumen (`kpis`, `review`),
 * so the two pages cannot disagree; a missing value is its state, never zero.
 */
import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import type { LedgerRow } from "#shared/ui/ledger.tsx";
import { monthProjection } from "../../domain/metric.ts";
import { addMoney, budgetUse, type Money, type OpsSummary } from "../../domain/summary.ts";

type SegmentKind = "settled" | "estimated" | "pending";
export type RuleSegment = {
  kind: SegmentKind;
  label: string;
  amount: string;
  x: number;
  width: number;
};
type RuleTick = { pct: number; label: string; legend: string; row: 0 | 1 | null };
export type Rule =
  | { state: "unavailable" | "zero" }
  | {
      state: "ok";
      /** Share of the limit already committed, 0 or more (may exceed 100). */
      percent: number;
      segments: RuleSegment[];
      /** Every positive part, in words, even those past the end of the bar. */
      parts: { kind: SegmentKind; label: string; amount: string }[];
      ticks: RuleTick[];
      over: boolean;
      cutoffBeyondLimit: boolean;
      label: string;
    };

export type KeyLine =
  /** `month` is set when the budget is not the current UTC month: the line must say which one. */
  | { state: "ok"; amount: string; month: string | null }
  | { state: "exhausted" | "unavailable"; month?: string | null };

const MIN_SEGMENT = 0.5;
const SEGMENTS = [
  ["settled", es.consumo.ledger.settled],
  ["estimated", es.consumo.ledger.estimated],
  ["pending", es.consumo.ledger.pending],
] as const;

function amount(value: Money): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** "Te quedan US$ X": only for a valid remaining amount; at or below zero the cutoff was reached. */
export function keyLine(summary: OpsSummary, now: Date): KeyLine {
  const remaining = amount(summary.budget?.remainingMonth ?? null);
  if (remaining === null) return { state: "unavailable" };
  const budgetMonth = summary.budget?.month ?? null;
  const month =
    budgetMonth !== null && budgetMonth !== now.toISOString().slice(0, 7) ? budgetMonth : null;
  return remaining > 0
    ? { state: "ok", amount: f.usd(summary.budget?.remainingMonth ?? null), month }
    : { state: "exhausted", month };
}

export function keyLineText(line: KeyLine): string {
  const suffix = line.month ? ` ${es.consumo.keyMonth(line.month)}` : "";
  if (line.state === "ok")
    return `${es.consumo.keyBefore} ${line.amount} ${es.consumo.keyAfter}${suffix}`;
  return line.state === "exhausted"
    ? `${es.consumo.cutReached}${suffix}`
    : es.operations.budget.noReading(f.UNAVAILABLE);
}

const LABEL_GAP = 12;

/** Labels go above the bar; one too close to its neighbour moves below it, then is dropped. */
function placeLabels(ticks: RuleTick[]): RuleTick[] {
  const last: [number, number] = [-100, -100];
  return ticks.map((tick) => {
    const row = ([0, 1] as const).find((r) => tick.pct - last[r] >= LABEL_GAP) ?? null;
    if (row !== null) last[row] = tick.pct;
    return { ...tick, row };
  });
}

function ticksFor(limit: number, cutoff: number | null): RuleTick[] {
  const cutPct = cutoff === null ? null : (cutoff / limit) * 100;
  const fixed = [50, 80].map((pct) => ({
    pct,
    label: es.consumo.rule.tickLabel(String(pct)),
    legend: es.consumo.rule.tickLabel(String(pct)),
    row: null as 0 | 1 | null,
  }));
  const ticks: RuleTick[] = fixed.filter((tick) => tick.pct !== cutPct);
  if (cutPct !== null && cutPct > 0 && cutPct < 100) {
    const text = f.pct(Math.round(cutPct * 10) / 10).replace(" %", "");
    ticks.push({ pct: cutPct, label: text, legend: es.consumo.rule.cutTick(text), row: null });
  }
  ticks.push({ pct: 100, label: "100", legend: es.consumo.rule.limitTick, row: null });
  return placeLabels(ticks.toSorted((a, b) => a.pct - b.pct));
}

/** "La regla": settled, estimated and pending against the month limit, on a 0-100 scale. */
export function rule(summary: OpsSummary): Rule {
  const budget = summary.budget;
  const limit = amount(budget?.monthlyLimit ?? null);
  if (!budget || limit === null) return { state: "unavailable" };
  if (limit <= 0) return { state: "zero" };
  const parts = [
    budget.monthSpend.confirmed,
    budget.monthSpend.estimated,
    budget.monthSpend.pending,
  ];
  const values = parts.map(amount);
  if (values.some((value) => value === null)) return { state: "unavailable" };
  // The same function Resumen uses for "Llevas X % del presupuesto": a null is not zero.
  const percent = budgetUse(summary);
  if (percent === null) return { state: "unavailable" };
  // Text and legend name every positive part; only the geometry is clipped at the limit.
  const named = SEGMENTS.flatMap(([kind, label], index) =>
    (values[index] ?? 0) > 0 ? [{ kind, label, amount: f.usd(parts[index] ?? null), index }] : [],
  );
  let x = 0;
  const segments = named.flatMap(({ kind, label, amount: shown, index }) => {
    if (x >= 100) return [];
    const width = Math.min(Math.max(((values[index] ?? 0) / limit) * 100, MIN_SEGMENT), 100 - x);
    const segment = { kind, label, amount: shown, x, width };
    x += width;
    return [segment];
  });
  const cutoff = amount(budget.monthlyCutoff);
  const text = named.map((s) => es.consumo.rule.part(s.label, s.amount)).join(", ");
  return {
    state: "ok",
    percent,
    segments,
    parts: named.map(({ kind, label, amount: shown }) => ({ kind, label, amount: shown })),
    ticks: ticksFor(limit, cutoff),
    over: percent > 100,
    cutoffBeyondLimit: cutoff !== null && cutoff >= limit,
    label: es.consumo.rule.label(f.pct(percent), text),
  };
}

/** "El libro": month and UTC-day columns; limits per day exist in the contract, cutoffs do not. */
export function ledgerRows(summary: OpsSummary): LedgerRow[] {
  const b = summary.budget;
  if (!b) return [];
  const row = (
    id: string,
    label: string,
    month: Money,
    day: Money | undefined,
    total = false,
  ): LedgerRow => ({
    id,
    label,
    cells: [f.usd(month), day === undefined ? null : f.usd(day)],
    total,
  });
  return [
    row("settled", es.consumo.ledger.settled, b.monthSpend.confirmed, b.daySpend.confirmed),
    row("estimated", es.consumo.ledger.estimated, b.monthSpend.estimated, b.daySpend.estimated),
    row("pending", es.consumo.ledger.pending, b.monthSpend.pending, b.daySpend.pending),
    row("limit", es.consumo.ledger.limit, b.monthlyLimit, b.dailyLimit),
    row("cutoff", es.consumo.ledger.cutoff, b.monthlyCutoff, undefined),
    row("remaining", es.consumo.ledger.remaining, b.remainingMonth, undefined, true),
  ];
}

/** Pricing revision for the disclosure; the estimate source, never the provider invoice. */
export function ratesText(summary: OpsSummary): string {
  const p = summary.pricing;
  return p
    ? es.operations.budget.rates(
        p.revision,
        p.model,
        f.usd(p.inputPerMillion),
        f.usd(p.cachedInputPerMillion),
        f.usd(p.cacheWritePerMillion),
        f.usd(p.outputPerMillion),
      )
    : es.operations.budget.noRates(f.UNAVAILABLE);
}

/**
 * Month-end estimate, only when the budget month is the current UTC month and seven complete
 * daily points exist (`monthProjection`). Null otherwise: no sentence, never a guess.
 */
export function projection(summary: OpsSummary, now: Date): string | null {
  const b = summary.budget;
  if (!b || Number.isNaN(now.getTime()) || b.month !== now.toISOString().slice(0, 7)) return null;
  const committed = addMoney(b.monthSpend.confirmed, b.monthSpend.estimated, b.monthSpend.pending);
  const result = monthProjection(summary.daily, committed, now);
  return result.state === "ok" ? f.usd(result.value) : null;
}
