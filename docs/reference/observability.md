# Availability and observability

The authenticated dashboard answers operator questions using the private API summary1.2 and,
when enabled, the independently pinned telemetry1.0 contract. Business spend and run history
remain in the summary; process counters are not a financial ledger. Missing readings are
**No disponible**, never zero. A process uptime duration is not an availability percentage.
Provider readiness cannot be inferred from API readiness or a synthetic provider. Real
API resource/HTTP measurements describe that process even with a fixture model. The local
mock serves a committed example with preview timestamps refreshed once at startup: its values
are demonstration data, not live process measurements. The catalog verification timestamp
therefore remains consistent with the example's verified-price verdict without changing the
pinned artifact. Screenshot/test reports must retain that provenance. Fixtures
remain prominently labelled; no provider probe or paid call is performed by the dashboard.

## Backoffice signals

The application owns a private, optional `GET /internal/v1/ops/metrics` scrape endpoint.
It is off by default (404); enabled requests need a separate server-only bearer credential
(401 when absent/wrong), compared with constant-time byte comparison for equal-length tokens.
This credential must differ from the API's `OPS_READ_TOKEN`. Human pages continue to require
Better Auth and per-request server-side roles; a scrape credential grants no human access.
Never route this endpoint publicly or put its token in client variables, URLs or logs.

| Server-only switch | Default / bounds |
|---|---|
| `OBSERVABILITY_METRICS_ENABLED` | false; true enables private Prometheus text format |
| `OBSERVABILITY_READ_TOKEN` | Separate 32–256-character bearer secret, no whitespace |
| `OBSERVABILITY_TRACES_ENABLED` | false; true enables manual OTLP HTTP JSON spans |
| `OBSERVABILITY_OTLP_TRACES_ENDPOINT` | Required only for traces; HTTPS or private single-label service, exact `/v1/traces`, no credentials/query/fragment; loopback only outside production |
| `OPS_TELEMETRY_ENABLED` | false; optional API telemetry read, same private API bearer |

Only fixed operations `ops_summary`, `ops_telemetry`, `readiness` and outcomes `ok`,
`unavailable`, `error` become labels. Counters and latency histograms begin with this process;
restarts reset them. RSS means this process only, not container/host usage. Do not compare
process RSS directly to a shared container total or invent a quota when none is reported.

The official OpenTelemetry JS API/trace SDK and OTLP exporter are pinned in the lockfile.
The exporter/resource/trace SDK modules load only when traces are opted in, so the default
and metrics-only modes avoid that initialization overhead. An isolated `BasicTracerProvider` is deliberately **not registered globally**: Next's default
HTTP/fetch/route spans can contain private URLs and invitation paths. No HTTP, SQL, OAuth or
browser auto-instrumentation, incoming browser trace propagation, resource detectors, exception text,
headers, bodies, user identifiers, invitation tokens or raw URLs are collected. Manual spans
carry only the fixed operation name, outcome, `service.name=pequeverso-backoffice` and the
sanitized `request.id` correlation attribute (M4.7; the same id as the `x-request-id` response
header, never a user, e-mail or URL).
The server may forward its newly created W3C traceparent to the authenticated private API
summary/telemetry read. It never trusts a browser-supplied parent, forwards baggage/tracestate,
or exposes that header to the browser. The API must validate both the private bearer and
the pinned trace-context policy before correlating it.

The official exporter merges ambient OTEL headers even with an explicit empty header object.
When traces are enabled, any nonempty `OTEL_*` environment setting therefore fails startup
with a generic error. Use this application's reviewed `OBSERVABILITY_*` settings, not ambient
SDK/resource/header configuration. No process-wide environment values are modified.

Trace queue128, batch16, interval5s, export timeout2s, processor deadline2.5s and one concurrent
export bound overhead. The pinned official HTTP transport caps collector response bodies at
4 MiB; only sanitized batch result codes reach the processor, never raw collector errors. Request handlers never await an export. Collector outage must not
turn a successful business read into a failure. There is no guarantee of final trace delivery
at shutdown or when the bounded queue fills. No global diagnostic logger is enabled.

Structured server logs (`src/server/log.ts`) are one JSON line per event with `request_id` and
only allow-listed, code-like fields (`reason`, `outcome`, `operation`, `status`, `code`,
`count`); any other field, or a value with spaces, `@`, `/` or over 64 characters, is dropped.
`tests/unit/log-redaction.test.ts` plants synthetic e-mails and tokens to prove it.

## Summary availability SLO (offline definition)

This is a definition and a test, not a running service level: no Prometheus, Grafana or alert
receiver exists yet (vps-ops owns them), so nothing here is a production availability claim.
The target below is a proposal until the VPS and an owner decision exist.

| Item | Definition |
|---|---|
| Service | The private dashboard's read of the API summary (`operation="ops_summary"`) |
| SLI | `ok` reads divided by all reads: `sum(increase(pequeverso_backoffice_operation_total{operation="ops_summary",outcome="ok"}[28d])) / sum(increase(pequeverso_backoffice_operation_total{operation="ops_summary"}[28d]))`; `unavailable` and `error` both count as bad |
| Objective (proposed) | 99 % of reads good over a rolling 28 days (error budget 1 %) |
| Minimum sample | 100 reads in the 28-day window; fewer is **insufficient data** |
| Burn-rate alert | `PequeversoBackofficeSummarySloFastBurn` (severity warning, one window, no short-window confirmation and no paging): more than 14.4 % bad over one hour (14.4 times the budget rate) with at least 20 reads in that hour, held for 5 minutes |
| Excluded | Scrape failures (`up == 0`), `ops_telemetry` and `readiness` reads, and any period in which the process was not running |

Three verdicts exist and they never collapse into each other: **good** (enough reads, within
budget), **breached** (enough reads, over budget) and **insufficient data** (too few reads, or no
series at all). Insufficient data is neither a pass nor a breach: it is reported as "no verdict",
exactly like the dashboard's **No disponible** and the rule that no traffic does not imply
successful service. A counter reset by a restart is handled by `increase()`; the window then
simply has fewer reads.

The rules are proven offline with synthetic series, using `promtool test rules` on
[`observability/backoffice-alerts.test.yml`](../../observability/backoffice-alerts.test.yml):
every alert has a good case (stays silent), a breached case (fires with the exact labels and
annotations) and an insufficient-data case (silent although every read in the window failed).
`tests/unit/observability-alerts.test.ts` fails when an alert has no such three cases or when this
section and the rule thresholds disagree. Run the rule tests locally with a pinned Prometheus image:

```bash
docker run --rm -v "$PWD/observability:/rules:ro" --entrypoint promtool \
  prom/prometheus@sha256:<digest> test rules /rules/backoffice-alerts.test.yml
```

Last local run: promtool 3.16.0, SUCCESS (2026-12-05). The promtool tests are **not yet a CI gate**:
only the Node guard below runs in CI; wiring promtool in is a workflow change, tracked separately.

## Infrastructure handoff

vps-ops owns the actual collector, Prometheus/Grafana versions, network, credentials, storage,
retention, alert receiver and deployment. This repository supplies signal names and proposed
BO-only dashboards/rules; it does not provision a shared stack. Keep scrape/collector ports
private and use a mounted private authorization file, never a literal credential in tracked
configuration. Disable collector request-body/debug logging. Bound retention, cardinality,
RAM/disk and retries in that stack separately. A panel showing one current observation is not
an SLO, a burn rate or a production availability guarantee.

Official references: [OpenTelemetry JS](https://opentelemetry.io/docs/languages/js/instrumentation/),
[Next instrumentation](https://nextjs.org/docs/app/guides/open-telemetry),
[Prometheus exposition](https://prometheus.io/docs/instrumenting/exposition_formats/).

BO-only reference artifacts: [Grafana dashboard](../../observability/backoffice-dashboard.json)
and [Prometheus alert proposals](../../observability/backoffice-alerts.yml). They reference the
private job `pequeverso-backoffice`; configure its target and authorization file separately.
Grafana receives only safe aggregate Prometheus series, not IAM/conversation data. A scrape
failure can mean disabled telemetry, credential/network problems or a process outage; it is
not a provider verdict. Failure-rate alerts require at least five actual dashboard reads.
No traffic does not imply successful service. RSS does not include the shared cgroup total;
use infrastructure container metrics for actual quota/headroom alerts. Validate/import the
artifacts against the chosen stable/supported stack and deliver a real alert in staging
before treating them as operational monitoring.
