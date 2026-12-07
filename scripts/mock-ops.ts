// Deterministic stand-in for the API's private ops endpoint (tests and local previews only).
// Serves contracts/ops/summary.fixture.json — explicitly SYNTHETIC data — behind the same bearer
// check as the API. Product analytics (SYNTHETIC aggregates, also behind the bearer) is served at
// /internal/v1/ops/product-analytics; its variant is separate: GET /__analytics?name=ok|empty|withheld|
// production|down|invalid, and GET /__analytics-hits counts the reads (zero while reads are OFF).
// Variants for tests: GET /__variant?name=single|missing|invalid|down|runs-rich|current|budget-over|budget-zero|catalog-stale|catalog-error|catalog-aged|catalog-elapsed|gaps|long|slow (summary after 3 s).
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { calendarWindow } from "../src/features/analytics/adapters/calendar.ts";
import type { Selection } from "../src/features/analytics/domain/report.ts";

const port = Number(process.env.MOCK_OPS_PORT ?? 8237);
const token = process.env.OPS_READ_TOKEN ?? "test-ops-read-token-0000000000000000";
const fixture = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, "..", "contracts/ops/summary.fixture.json"),
    "utf8",
  ),
) as Record<string, unknown>;
const telemetry = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, "..", "contracts/telemetry/ops.telemetry.example.json"),
    "utf8",
  ),
) as Record<string, unknown>;
// Keep the static example's verdict coherent with its displayed age without modifying the
// pinned contract artifact. These are preview timestamps, not production measurements.
const sampledAt = new Date();
fixture.generated_at = sampledAt.toISOString();
const catalog = fixture.catalog as Record<string, unknown>;
catalog.generated_at = sampledAt.toISOString();
catalog.verified_at = sampledAt.toISOString();
telemetry.generated_at = sampledAt.toISOString();
telemetry.process_started_at = new Date(sampledAt.getTime() - 60_000).toISOString();
(telemetry.readiness as Record<string, unknown>).checked_at = sampledAt.toISOString();
let variant = "full";
let analyticsVariant = "ok";
let analyticsHits = 0;
const DAY_MS = 86_400_000;

/** A schema-1 report whose calendar, sums and grid satisfy the real validator (SYNTHETIC). */
function analyticsPayload(query: URLSearchParams): unknown {
  const selection = {
    period: query.get("period"),
    offset: Number(query.get("offset")),
    route: query.get("route"),
    section_id: query.get("section_id"),
    viewport_bucket: query.get("viewport_bucket"),
    locale: query.get("locale"),
  } as Selection;
  const generated = new Date();
  const window = calendarWindow(generated.toISOString(), selection);
  const start = Date.parse(window.start);
  const last = Math.min(Date.parse(window.end) - DAY_MS, generated.getTime());
  // Days 1, 4, 7... have no row at all (a hatched gap in the chart); every other day has one.
  const days: { day: string; page_views: number; section_views: number; public_clicks: number }[] =
    [];
  for (
    let time = start, index = 0;
    analyticsVariant !== "empty" && time <= last;
    time += DAY_MS, index++
  ) {
    if (index % 3 === 1) continue;
    const page = 4 + (index % 5);
    days.push({
      day: new Date(time).toISOString().slice(0, 10),
      page_views: page,
      section_views: page * 2,
      public_clicks: page + 1,
    });
  }
  const sum = (key: "page_views" | "section_views" | "public_clicks") =>
    days.reduce((all, row) => all + row[key], 0);
  const totals = {
    page_views: sum("page_views"),
    section_views: sum("section_views"),
    public_clicks: sum("public_clicks"),
  };
  const events = totals.page_views + totals.section_views + totals.public_clicks;
  const countries =
    events === 0
      ? []
      : events < 11
        ? [{ code: events < 3 ? "withheld" : "unknown", count: events }]
        : [
            { code: "AR", count: events - 8 },
            { code: "BR", count: 3 },
            { code: "unknown", count: 3 },
            { code: "withheld", count: 2 },
          ];
  const available = selection.route !== "all" && selection.section_id !== "all";
  const clicks = totals.public_clicks;
  let cells: { x: number; y: number; count: number }[] = [];
  let withheld = 0;
  if (available && analyticsVariant === "withheld") withheld = clicks;
  else if (available && clicks < 3) withheld = clicks;
  else if (available) {
    withheld = clicks >= 5 ? 2 : 0;
    const visible = clicks - withheld;
    cells = [{ x: 2, y: 4, count: visible }];
    if (visible >= 9)
      cells = [
        { x: 2, y: 4, count: visible - 3 },
        { x: 5, y: 2, count: 3 },
      ];
  }
  const first = days[0]?.day;
  const lastDay = days.at(-1)?.day;
  return {
    schema_version: 1,
    project: "pequeverso",
    layout_revision: "pequeverso-v1",
    profile_source_revision: "88d6d0add414261e5ccf5bd3e2b21285e1a33179",
    synthetic: analyticsVariant !== "production",
    coverage: "received_events_only",
    timezone: "UTC",
    country_collection: analyticsVariant === "production" ? "trusted_proxy_header" : "disabled",
    retention_days: 93,
    min_bucket: 3,
    generated_at: generated.toISOString(),
    selection,
    start: window.start,
    end: window.end,
    partial: window.partial,
    first_observed_at: first ? `${first}T00:00:00Z` : null,
    last_observed_at: lastDay ? `${lastDay}T00:00:00Z` : null,
    totals,
    daily: days,
    countries,
    grid: {
      available,
      visible_clicks: cells.reduce((all, cell) => all + cell.count, 0),
      withheld_clicks: available ? withheld : 0,
      unselected_clicks: available ? 0 : clicks,
      cells,
    },
  };
}

function withBudget(patch: Record<string, unknown>): unknown {
  return { ...fixture, budget: { ...(fixture.budget as Record<string, unknown>), ...patch } };
}

function withCatalog(patch: Record<string, unknown>): unknown {
  return { ...fixture, catalog: { ...(fixture.catalog as Record<string, unknown>), ...patch } };
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

function isoDay(offset: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset))
    .toISOString()
    .slice(0, 10);
}

function payload(): unknown {
  if (variant === "invalid") return { schema_version: "9" };
  // Budget month and seven complete daily rows re-dated to now, so the projection sentence shows.
  if (variant === "current") {
    const daily = (fixture.daily as Record<string, unknown>[]).map((row, index, all) => ({
      ...row,
      day: isoDay(index - all.length),
    }));
    return { ...(withBudget({ month: isoDay(0).slice(0, 7), day: isoDay(0) }) as object), daily };
  }
  // Spend past the limit: the safety cutoff was reached and nothing remains.
  if (variant === "budget-over")
    return withBudget({
      month_spend: { confirmed: "10.400000", estimated: "0.100000", pending: "0.200000" },
      remaining_month: "-1.700000",
    });
  // Prices verified nine days ago, past the 168 h window: the API itself says unverified.
  if (variant === "catalog-stale")
    return withCatalog({ price_status: "unverified", verified_at: hoursAgo(9 * 24) });
  // The API still says "verified" but the 168 h window has elapsed: stale all the same.
  if (variant === "catalog-elapsed") return withCatalog({ verified_at: hoursAgo(9 * 24) });
  // Active catalogue whose last sync failed an hour ago.
  if (variant === "catalog-error")
    return withCatalog({
      verified_at: hoursAgo(1),
      last_failure: "HTTPStatusError",
      last_failure_at: hoursAgo(1),
    });
  // Prices verified 43 h ago of a 168 h window: about 5 d 4 h left.
  if (variant === "catalog-aged") return withCatalog({ verified_at: hoursAgo(43) });
  if (variant === "budget-zero")
    return withBudget({ monthly_limit: "0.00", monthly_cutoff: "0.00" });
  // A day the API did not report (third row dropped) and one day without estimated spend.
  if (variant === "gaps") {
    const daily = (fixture.daily as Record<string, unknown>[])
      .filter((_, index) => index !== 2)
      .map((row, index) => (index === 4 ? { ...row, estimated: null } : row));
    return { ...fixture, daily };
  }
  // 45 consecutive days ending on the last fixture day, for label thinning.
  if (variant === "long") {
    const base = fixture.daily as Record<string, unknown>[];
    const last = Date.parse(`${base.at(-1)?.day}T00:00:00Z`);
    const daily = Array.from({ length: 45 }, (_, index) => ({
      ...base[index % base.length],
      day: new Date(last - (44 - index) * 86_400_000).toISOString().slice(0, 10),
    }));
    return { ...fixture, daily };
  }
  if (variant === "single") {
    const daily = fixture.daily as unknown[];
    return {
      ...fixture,
      daily: daily.slice(-1),
      windows: (fixture.windows as unknown[]).slice(0, 1),
    };
  }
  if (variant === "runs-rich") {
    // Synthetic extras for the Ejecuciones tests: a slow run, a repeated code, an unknown code and
    // a run without a first-text measurement.
    const extra = (id: string, minute: number, over: Record<string, unknown>) => ({
      id,
      started_at: `2026-10-05T12:${String(minute).padStart(2, "0")}:00Z`,
      outcome: "completed",
      code: null,
      model_call: true,
      replaced: false,
      language: "es",
      first_delta_ms: 2000,
      total_ms: 6000,
      ...over,
    });
    return {
      ...fixture,
      recent: [
        extra("a1b2c3d4e5f60718", 10, { total_ms: 14200, first_delta_ms: 5200 }),
        extra("a1b2c3d4e5f60719", 8, { first_delta_ms: null }),
        extra("a1b2c3d4e5f6071a", 6, {
          outcome: "refused",
          code: "budget_exhausted",
          model_call: false,
          first_delta_ms: null,
          total_ms: 0,
        }),
        extra("a1b2c3d4e5f6071b", 4, { outcome: "failed", code: "new_unmapped_code" }),
        extra("a1b2c3d4e5f6071c", 2, { outcome: "failed", code: "provider_unavailable" }),
        ...(fixture.recent as unknown[]),
      ],
    };
  }
  if (variant === "missing")
    return {
      schema_version: "1",
      generated_at: fixture.generated_at,
      service: { provider: "fixture", synthetic: true },
      availability: { status: "unavailable", reason: "catalog_unavailable" },
      catalog: {
        status: "missing",
        last_failure: "HTTPStatusError",
        last_attempt_at: fixture.generated_at,
      },
      budget: null,
      windows: [],
      daily: [],
      metrics_since: null,
    };
  return fixture;
}

createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://mock");
  if (url.pathname === "/__variant") {
    variant = url.searchParams.get("name") ?? "full";
    response.writeHead(204).end();
    return;
  }
  if (url.pathname === "/__analytics") {
    analyticsVariant = url.searchParams.get("name") ?? "ok";
    response.writeHead(204).end();
    return;
  }
  if (url.pathname === "/__analytics-hits") {
    response.writeHead(200, { "content-type": "application/json" }).end(String(analyticsHits));
    return;
  }
  if (url.pathname === "/internal/v1/ops/product-analytics" && request.method === "GET") {
    analyticsHits++;
    if (request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401, { "content-type": "application/json" }).end("{}");
      return;
    }
    if (analyticsVariant === "down") {
      response.writeHead(503, { "content-type": "application/json" }).end("{}");
      return;
    }
    response
      .writeHead(200, { "content-type": "application/json", "cache-control": "no-store" })
      .end(
        JSON.stringify(
          analyticsVariant === "invalid"
            ? { schema_version: 9 }
            : analyticsPayload(url.searchParams),
        ),
      );
    return;
  }
  const isTelemetry = url.pathname === "/internal/v1/ops/telemetry";
  if ((!isTelemetry && url.pathname !== "/internal/v1/ops/summary") || request.method !== "GET") {
    response.writeHead(404).end();
    return;
  }
  if (variant === "down") {
    response.writeHead(503, { "content-type": "application/json" }).end("{}");
    return;
  }
  if (request.headers.authorization !== `Bearer ${token}`) {
    response
      .writeHead(401, { "content-type": "application/json" })
      .end('{"error":{"code":"unauthorized"}}');
    return;
  }
  if (isTelemetry && variant === "telemetry-off") {
    response.writeHead(404).end();
    return;
  }
  const send = () =>
    response
      .writeHead(200, { "content-type": "application/json", "cache-control": "no-store" })
      .end(
        JSON.stringify(
          isTelemetry
            ? variant === "telemetry-invalid"
              ? { schema_version: "99" }
              : telemetry
            : payload(),
        ),
      );
  // "slow" holds only the summary: pages show their loading state while it streams.
  if (variant === "slow" && !isTelemetry) setTimeout(send, 3000);
  else send();
}).listen(port, "127.0.0.1", () => console.log(`mock ops (SYNTHETIC) on http://127.0.0.1:${port}`));
