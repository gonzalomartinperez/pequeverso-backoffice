/**
 * Catalogo view-model (pure): state, price-expiry line, ficha rows and timeline geometry. Reads the
 * same fields and helpers as Resumen (`catalogFreshness`, `priceExpiry`). Only state is exposed,
 * never catalogue content.
 */
import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { priceExpiry } from "../../domain/metric.ts";
import { catalogFreshness, type OpsSummary } from "../../domain/summary.ts";

export type CatalogNotice = {
  id: "missing" | "stale" | "syncFailed";
  tone: "danger" | "notice";
  title: string;
  body: string;
};
export type ExpiryLine =
  | { state: "ok" | "past"; before: string; duration: string }
  | { state: "unverified" | "unavailable" | "missing"; text: string };
export type FichaRow = { term: string; text: string; copy?: string; hint?: string };

const SHORT_SHA = 12;

export function formatDuration(ms: number): string {
  const total = Math.max(Math.floor(Math.abs(ms) / 60_000), 0);
  return es.catalogo.expiry.duration(
    Math.floor(total / 1440),
    Math.floor((total % 1440) / 60),
    total % 60,
  );
}

/** Stale when the API says so or the verification window has elapsed (Catálogo and Resumen agree). */
export function pricesStale(summary: OpsSummary, now: Date): boolean {
  return catalogFreshness(summary, now) === "stale" || priceExpiry(summary, now).state === "stale";
}

/** Stale and failed sync are distinct states; a missing catalogue overrides the other two. */
export function notices(summary: OpsSummary, now: Date): CatalogNotice[] {
  const c = summary.catalog;
  const failure = c.lastFailure === null ? "" : es.catalogo.state.lastFailure(c.lastFailure);
  if (c.status === "missing")
    return [
      {
        id: "missing",
        tone: "danger",
        title: es.catalogo.state.missing,
        body: es.catalogo.state.missingBody(failure).trim(),
      },
    ];
  const out: CatalogNotice[] = [];
  // One source of truth with the key line: stale when the API says so or the window has elapsed.
  if (pricesStale(summary, now))
    out.push({
      id: "stale",
      tone: "notice",
      title: es.catalogo.state.stale,
      body: es.catalogo.state.staleBody,
    });
  if (c.lastFailure !== null)
    out.push({
      id: "syncFailed",
      tone: "notice",
      title: es.catalogo.state.syncFailed,
      body: es.catalogo.state.syncFailedBody(c.lastFailure),
    });
  return out;
}

/** "Los precios caducan en 5 d 4 h": verified_at plus price_max_age_hours, against the reading time. */
export function expiryLine(summary: OpsSummary, now: Date): ExpiryLine {
  // No valid catalogue, no prices that could expire: never a countdown.
  if (summary.catalog.status === "missing")
    return { state: "missing", text: es.catalogo.expiry.missing(f.UNAVAILABLE) };
  const expiry = priceExpiry(summary, now);
  if (expiry.state === "ok")
    return {
      state: "ok",
      before: es.catalogo.expiry.before,
      duration: formatDuration(expiry.value.remainingMs),
    };
  if (expiry.state === "stale") {
    return expiry.value.remainingMs < 0
      ? {
          state: "past",
          before: es.catalogo.expiry.pastBefore,
          duration: formatDuration(expiry.value.remainingMs),
        }
      : { state: "unverified", text: es.catalogo.expiry.unverified };
  }
  return { state: "unavailable", text: es.catalogo.expiry.unavailable(f.UNAVAILABLE) };
}

function origin(source: string | null): string {
  if (source === "live") return es.operations.catalog.remoteSnapshot;
  if (source === "bundled") return es.operations.catalog.bundledSnapshot;
  return f.UNAVAILABLE;
}

export function shorten(value: string | null): string {
  if (value === null) return f.UNAVAILABLE;
  return value.length > SHORT_SHA ? `${value.slice(0, SHORT_SHA)}…` : value;
}

/** The ficha as term/text rows; `copy` is the full value behind a shortened or copyable text. */
export function fichaRows(summary: OpsSummary, now: Date): FichaRow[] {
  const c = summary.catalog;
  const row = (term: string, text: string, extra: Partial<FichaRow> = {}): FichaRow => ({
    term,
    text,
    ...extra,
  });
  const t = es.catalogo.term;
  return [
    row(
      t.status,
      c.status === "active" ? es.operations.catalog.active : es.operations.catalog.noValidCatalog,
    ),
    row(t.origin, origin(c.source)),
    row(t.revision, c.revision ?? f.UNAVAILABLE, c.revision === null ? {} : { copy: c.revision }),
    row(t.sha, shorten(c.sha256), c.sha256 === null ? {} : { copy: c.sha256 }),
    row(
      t.verified,
      f.when(c.verifiedAt),
      c.verifiedAt === null ? {} : { hint: f.age(c.verifiedAt, now) },
    ),
    row(t.activated, f.when(c.activatedAt)),
    row(t.lastAttempt, f.when(c.lastAttemptAt)),
    row(
      t.lastError,
      c.lastFailure ?? es.operations.catalog.noSyncError,
      c.lastFailureAt === null ? {} : { hint: f.when(c.lastFailureAt) },
    ),
    row(t.products, f.count(c.products)),
    row(t.documents, f.count(c.documents)),
  ];
}

type TimelinePoint = { id: string; label: string; lane: number; x: number; when: string };
export type Timeline = {
  points: TimelinePoint[];
  /** x of the reading time, null when no event is dated. */
  nowX: number | null;
  /** Labels of the events the API did not date: listed in words, never placed on the ruler. */
  missing: string[];
  label: string;
};

const PAD = 3;
const SPAN = 100 - 2 * PAD;

/** One lane per event, so equal timestamps never overlap; x on a shared time axis (0-100 units). */
export function timeline(summary: OpsSummary, now: Date): Timeline {
  const c = summary.catalog;
  const t = es.catalogo.timeline;
  const events = [
    { id: "generated", label: t.generated, at: c.generatedAt },
    { id: "verified", label: t.verified, at: c.verifiedAt },
    { id: "activated", label: t.activated, at: c.activatedAt },
    { id: "attempt", label: t.attempt, at: c.lastAttemptAt },
  ];
  const dated = events.flatMap((e, lane) =>
    e.at && !Number.isNaN(e.at.getTime()) ? [{ ...e, at: e.at, lane }] : [],
  );
  const missing = events.filter((e) => !e.at || Number.isNaN(e.at.getTime())).map((e) => e.label);
  if (dated.length === 0) return { points: [], nowX: null, missing, label: t.none(f.UNAVAILABLE) };
  const times = [...dated.map((e) => e.at.getTime()), now.getTime()].filter(Number.isFinite);
  const min = Math.min(...times);
  const max = Math.max(...times);
  const place = (ms: number) => (max === min ? 50 : PAD + ((ms - min) / (max - min)) * SPAN);
  const points = dated.map((e) => ({
    id: e.id,
    label: e.label,
    lane: e.lane,
    x: place(e.at.getTime()),
    when: f.when(e.at),
  }));
  const items = points.map((p) => t.item(p.label, p.when)).join("; ");
  return {
    points,
    nowX: Number.isFinite(now.getTime()) ? place(now.getTime()) : null,
    missing,
    label: t.label(items),
  };
}
