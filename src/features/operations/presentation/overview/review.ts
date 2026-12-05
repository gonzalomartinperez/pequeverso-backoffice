import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import type { TelemetryReading } from "../../application/ports.ts";
import { priceExpiry } from "../../domain/metric.ts";
import { budgetUse, type OpsSummary } from "../../domain/summary.ts";
import { pricesStale } from "../catalog/catalog-model.ts";
import { window24 } from "./answer.ts";

export type ReviewTone = "critical" | "warn" | "info";
export type ReviewItem = {
  id: string;
  tone: ReviewTone;
  text: string;
  link: { href: string; label: string } | null;
};

export const MAX_REVIEW_ITEMS = 5;
const EXPIRY_WINDOW_HOURS = 48;
const RANK: Record<ReviewTone, number> = { critical: 0, warn: 1, info: 2 };

const CATALOG_LINK = { href: "/panel/catalogo", label: es.resumen.review.catalogLink };

function catalogItem(summary: OpsSummary, now: Date): ReviewItem | null {
  const text = (value: string, tone: ReviewTone): ReviewItem => ({
    id: "catalog",
    tone,
    text: value,
    link: CATALOG_LINK,
  });
  if (summary.catalog.status === "missing")
    return text(es.resumen.review.catalogMissing, "critical");
  if (pricesStale(summary, now)) return text(es.resumen.review.catalogStale, "warn");
  const expiry = priceExpiry(summary, now);
  if (expiry.state !== "ok" || expiry.value.remainingMs >= EXPIRY_WINDOW_HOURS * 3_600_000)
    return null;
  const hours = Math.max(1, Math.ceil(expiry.value.remainingMs / 3_600_000));
  return text(es.resumen.review.pricesExpiring(hours), "warn");
}

function budgetTone(use: number | null, remaining: string | null): ReviewTone | null {
  if ((remaining !== null && Number(remaining) <= 0) || (use !== null && use >= 100))
    return "critical";
  if (use === null || use < 50) return null;
  return use >= 80 ? "warn" : "info";
}

function budgetItem(summary: OpsSummary): ReviewItem | null {
  const use = budgetUse(summary);
  const tone = budgetTone(use, summary.budget?.remainingMonth ?? null);
  if (tone === null) return null;
  return {
    id: "budget",
    tone,
    text:
      tone === "critical"
        ? es.resumen.review.budgetExhausted
        : es.resumen.review.budget(f.pct(use)),
    link: { href: "/panel/consumo", label: es.resumen.review.budgetLink },
  };
}

function failedItem(summary: OpsSummary): ReviewItem | null {
  const failed = window24(summary)?.runs.failed ?? null;
  if (failed === null || failed <= 0) return null;
  return {
    id: "failed",
    tone: "warn",
    text: es.resumen.review.failed(f.count(failed), failed === 1),
    link: { href: "/panel/ejecuciones?resultado=fallida", label: es.resumen.review.failedLink },
  };
}

/** Things worth a look, most urgent first, derived only from data already read. */
export function reviewItems(
  summary: OpsSummary,
  telemetry: TelemetryReading,
  now: Date,
): ReviewItem[] {
  const unavailable: ReviewItem | null =
    summary.availability.status === "unavailable"
      ? {
          id: "unavailable",
          tone: "critical",
          text: es.resumen.review.refusing(f.reason(summary.availability.reason)),
          link: null,
        }
      : null;
  const notReady: ReviewItem | null =
    telemetry.status === "ok" && !telemetry.telemetry.readiness.ready
      ? {
          id: "telemetry",
          tone: "warn",
          text: es.resumen.review.notReady,
          link: { href: `#${es.resumen.technicalId}`, label: es.resumen.review.notReadyLink },
        }
      : null;
  const fixture: ReviewItem | null = summary.service.synthetic
    ? { id: "fixture", tone: "info", text: es.resumen.review.fixture, link: null }
    : null;
  const all = [
    unavailable,
    failedItem(summary),
    catalogItem(summary, now),
    budgetItem(summary),
    notReady,
    fixture,
  ].filter((item): item is ReviewItem => item !== null);
  // The synthetic-data notice always keeps its slot: hiding it would mislead.
  const urgent = all.filter((item) => item !== fixture);
  const room = MAX_REVIEW_ITEMS - (fixture ? 1 : 0);
  const sorted = urgent.toSorted((a, b) => RANK[a.tone] - RANK[b.tone]).slice(0, room);
  return fixture ? [...sorted, fixture] : sorted;
}
