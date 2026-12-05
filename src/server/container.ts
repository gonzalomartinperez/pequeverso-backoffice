import "server-only";
import { cache } from "react";
import { analyticsHttp } from "../features/analytics/adapters/analytics-http.ts";
import type { AnalyticsReading } from "../features/analytics/application/ports.ts";
import { readView, type View } from "../features/analytics/domain/filters.ts";
import { httpOpsSource } from "../features/operations/adapters/ops-http.ts";
import { readHttpTelemetry } from "../features/operations/adapters/telemetry-http.ts";
import type { OpsReading, TelemetryReading } from "../features/operations/application/ports.ts";
import { requireActor } from "./auth.ts";
import { config } from "./env.ts";
import { observability } from "./observability.ts";
import { currentRequestId } from "./request-context.ts";

// Composition root for the private API reads: the only place that wires the HTTP adapters to the
// parsed configuration, the fetch implementation and tracing. Access wiring stays in auth.ts
// (requireActor and accessDeps, the single authorization entry). Nothing here outlives a request:
// every reading is fresh for the current request and user.

/**
 * Fresh operational reading for the current request, never shared between requests or users.
 * Memoized for the render of one request only (React `cache`): the status strip and the page
 * that shows the summary take the same reading instead of calling the API twice.
 */
export const readOperations = cache(async (): Promise<OpsReading> => {
  const settings = config();
  const requestId = await currentRequestId();
  return observability(settings.observability).observe(
    "ops_summary",
    (traceparent) => httpOpsSource(settings.ops, fetch, 4000, traceparent, requestId).read(),
    (result) => (result.status === "ok" ? "ok" : "unavailable"),
    requestId,
  );
});

export async function readTelemetry(): Promise<TelemetryReading> {
  const settings = config();
  if (!settings.telemetryEnabled) return readHttpTelemetry(settings.ops, false);
  const requestId = await currentRequestId();
  return observability(settings.observability).observe(
    "ops_telemetry",
    (traceparent) =>
      readHttpTelemetry(settings.ops, settings.telemetryEnabled, fetch, traceparent, requestId),
    (result) => (result.status === "ok" ? "ok" : "unavailable"),
    requestId,
  );
}

/** Guard at the read boundary: a layout can render concurrently with its child page. */
export async function readAnalytics(
  params: Record<string, string | string[] | undefined>,
): Promise<{ reading: AnalyticsReading; view: View }> {
  await requireActor("read_operations");
  const view = readView(params);
  const settings = config();
  // Disabled does no IO at all: the address is parsed, nothing is read.
  if (!settings.analyticsReadEnabled) return { reading: { status: "disabled" }, view };
  return { reading: await analyticsHttp(settings.ops, true).read(view.selection), view };
}
