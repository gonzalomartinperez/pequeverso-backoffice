// Deterministic stand-in for the API's private ops endpoint (tests and local previews only).
// Serves contracts/ops/summary.fixture.json — explicitly SYNTHETIC data — behind the same bearer
// check as the API. Variants for tests: GET /__variant?name=single|missing|invalid|down|runs-rich|current|budget-over|budget-zero|catalog-stale|catalog-error|catalog-aged|catalog-elapsed|gaps|long|slow (summary after 3 s).
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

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
