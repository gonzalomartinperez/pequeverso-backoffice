import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { stampStatus } from "../../domain/metric.ts";
import { acceptedRuns, type OpsSummary } from "../../domain/summary.ts";

export type StampStatus = ReturnType<typeof stampStatus>["status"];
export type Segment = { text: string; strong: boolean };
export type Answer = { status: StampStatus; sentence: Segment[] };

const BUENOS_AIRES = "America/Argentina/Buenos_Aires";
const SENTENCE_BY_STATUS = {
  ok: es.resumen.sentence.canRespond,
  warn: es.resumen.sentence.canRespondWithNotices,
  critical: es.resumen.sentence.cannotRespond,
} as const;

/** The 24 h window the Resumen reads; null when the API reported none. */
export function window24(summary: OpsSummary) {
  return summary.windows.find((window) => window.hours === 24) ?? null;
}

function activityPart(summary: OpsSummary): string | null {
  const runs = window24(summary)?.runs;
  const completed = runs?.completed ?? null;
  const accepted = runs ? acceptedRuns(runs) : null;
  return completed === null || accepted === null
    ? null
    : es.resumen.sentence.activity(f.count(completed), f.count(accepted));
}

function budgetPart(summary: OpsSummary): string | null {
  const budget = summary.budget;
  const remaining = f.usd(budget?.remainingMonth ?? null);
  if (remaining === f.UNAVAILABLE) return null;
  const limit = f.usd(budget?.monthlyLimit ?? null);
  return limit === f.UNAVAILABLE
    ? es.resumen.sentence.budgetNoLimit(remaining)
    : es.resumen.sentence.budget(remaining, limit);
}

function detail(summary: OpsSummary): string {
  const activity = activityPart(summary);
  const spend = budgetPart(summary);
  if (activity && spend) return es.resumen.sentence.withBoth(activity, spend);
  if (activity) return es.resumen.sentence.withActivity(activity);
  if (spend) return es.resumen.sentence.withBudget(spend);
  return es.resumen.sentence.noReadings(f.UNAVAILABLE);
}

/**
 * The stamp status and the summary sentence come from this one function, so they cannot
 * disagree: the lead of the sentence is chosen by the same verdict the stamp shows.
 */
export function answer(summary: OpsSummary, now: Date): Answer {
  // The stamp reads the same 24 h window as the sentence, whatever order the API lists windows in.
  const window = window24(summary);
  const { status } = stampStatus({ ...summary, windows: window ? [window] : [] }, now);
  if (status === "unknown") {
    return { status, sentence: [{ text: es.resumen.sentence.unknown, strong: false }] };
  }
  const phrase = SENTENCE_BY_STATUS[status];
  const lead = es.resumen.sentence.lead(phrase);
  const at = lead.indexOf(phrase);
  return {
    status,
    sentence: [
      { text: lead.slice(0, at), strong: false },
      { text: phrase, strong: true },
      { text: `${lead.slice(at + phrase.length)} ${detail(summary)}`, strong: false },
    ],
  };
}

export function sentenceText(sentence: readonly Segment[]): string {
  return sentence.map((segment) => segment.text).join("");
}

export function stampLabel(status: StampStatus): string {
  return es.resumen.stamp[status];
}

function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: BUENOS_AIRES,
    }).format(now),
  );
  if (hour >= 6 && hour < 12) return es.resumen.greeting.morning;
  if (hour >= 12 && hour < 20) return es.resumen.greeting.afternoon;
  return es.resumen.greeting.night;
}

/** Margin note (S5): only when the data supports it, never invented. */
export function marginNote(status: StampStatus, reviewCount: number, now: Date): string | null {
  return status === "ok" && reviewCount === 0 ? `${greeting(now)}. ${es.resumen.calm}` : null;
}
