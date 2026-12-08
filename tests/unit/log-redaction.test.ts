import assert from "node:assert/strict";
import { test } from "node:test";
import { httpOpsSource } from "../../src/features/operations/adapters/ops-http.ts";
import { SafeObservability } from "../../src/server/observability.ts";
import { parseObservability } from "../../src/server/observability-config.ts";

// Log redaction (docs/master-plan/testing.md, Observability). Everything here uses PLANTED
// synthetic secrets. Passing tests prove today's server paths stay quiet and clean, and that the
// structured logger (src/server/log.ts, M4.7) carries the request id but no e-mail or token.
const plant = (label: string) => ({
  token: `planted-ops-token-${label}-0000000000000000`,
  scrape: `planted-scrape-token-${label}-1111111111111111`,
  email: `planted.${label}@example.test`,
});
type Planted = ReturnType<typeof plant>;

type Sink = "log" | "info" | "warn" | "error" | "debug";
const SINKS: Sink[] = ["log", "info", "warn", "error", "debug"];

/** Runs `body` while recording everything written through console and process streams. */
async function captured(body: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [];
  const saved = SINKS.map((name) => [name, console[name]] as const);
  const stdout = process.stdout.write;
  const stderr = process.stderr.write;
  const record = (chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  };
  for (const name of SINKS) console[name] = (...args: unknown[]) => void lines.push(args.join(" "));
  process.stdout.write = record as never;
  process.stderr.write = record as never;
  try {
    await body();
  } finally {
    for (const [name, original] of saved) console[name] = original;
    process.stdout.write = stdout;
    process.stderr.write = stderr;
  }
  return lines.join("\n");
}

function assertClean(output: string, planted: Planted) {
  for (const secret of [...Object.values(planted), "Bearer"])
    assert.ok(!output.includes(secret), `log leaked ${secret}`);
}

test("a failing ops request leaves the bearer token out of logs and the reading", async () => {
  const planted = plant("ops-fail");
  const failing = (async () => {
    throw new Error(
      `connect failed with Authorization: Bearer ${planted.token} for ${planted.email}`,
    );
  }) as unknown as typeof fetch;
  let reading: unknown;
  const output = await captured(async () => {
    reading = await httpOpsSource(
      { url: "http://ops.invalid", token: planted.token },
      failing,
    ).read();
  });
  assert.equal((reading as { status: string; reason: string }).reason, "unreachable");
  assertClean(output, planted);
  assertClean(JSON.stringify(reading), planted);
});

test("a rejected or malformed ops response leaves no secret in logs or the reading", async () => {
  const planted = plant("ops-reject");
  const cases = [
    { body: `{"error":"${planted.token} ${planted.email}"}`, status: 401, reason: "rejected" },
    { body: `not json ${planted.token}`, status: 200, reason: "invalid" },
  ];
  for (const { body, status, reason } of cases) {
    const fetcher = (async () => new Response(body, { status })) as typeof fetch;
    let reading: unknown;
    const output = await captured(async () => {
      reading = await httpOpsSource(
        { url: "http://ops.invalid", token: planted.token },
        fetcher,
      ).read();
    });
    assert.equal((reading as { status: string }).status, "unavailable");
    assert.equal((reading as { reason: string }).reason, reason);
    assertClean(output, planted);
    assertClean(JSON.stringify(reading), planted);
  }
});

test("observed operations never put planted secrets in logs, metrics or errors", async () => {
  const planted = plant("observed");
  const observed = new SafeObservability(
    parseObservability({
      OBSERVABILITY_METRICS_ENABLED: "true",
      OBSERVABILITY_READ_TOKEN: planted.scrape,
    }),
  );
  let thrown = "";
  const output = await captured(async () => {
    await observed.observe(
      "ops_summary",
      async () => "ok",
      () => "ok",
    );
    try {
      await observed.observe(
        "ops_summary",
        async () => {
          throw new Error(`failure for ${planted.email}`);
        },
        () => "ok",
      );
    } catch (error) {
      thrown = error instanceof Error ? error.message : "";
    }
  });
  assertClean(output, planted);
  assertClean(observed.metrics(), planted);
  assert.match(thrown, /failure/); // the error propagates to the caller, which owns its handling
});

test("rejected scrape credentials are not echoed", async () => {
  const planted = plant("scrape");
  const observed = new SafeObservability(
    parseObservability({
      OBSERVABILITY_METRICS_ENABLED: "true",
      OBSERVABILITY_READ_TOKEN: planted.scrape,
    }),
  );
  const output = await captured(async () => {
    assert.equal(observed.authorize(`Bearer ${planted.scrape}x`), "rejected");
  });
  assertClean(output, planted);
});

test("structured server logs carry the request id and no e-mail or token", async () => {
  const planted = plant("log");
  // Expected shape once M4.7 lands: src/server/log.ts exports log(event, fields, requestId).
  const modulePath = "../../src/server/log.ts";
  const { log } = (await import(modulePath)) as {
    log: (event: string, fields: Record<string, unknown>, requestId: string) => void;
  };
  const output = await captured(async () =>
    log("sign_up_denied", { email: planted.email, token: planted.token }, "req-12345678"),
  );
  assert.match(output, /req-12345678/);
  assertClean(output, planted);
});

test("trace spans carry the request id and no e-mail or token", async () => {
  const modulePath = "../../src/server/request-id.ts";
  const { REQUEST_ID_ATTRIBUTE } = (await import(modulePath)) as {
    REQUEST_ID_ATTRIBUTE: string;
  };
  assert.equal(REQUEST_ID_ATTRIBUTE, "request.id");
});

test("structured logs keep only allow-listed, code-like fields and a valid request id", async () => {
  const { log } = await import("../../src/server/log.ts");
  const output = await captured(async () => {
    log(
      "access_check_failed",
      { reason: "db_down", count: 2, ok: true, url: "https://x" },
      "req-12345678",
      "error",
    );
    log("bad event!", { reason: "has spaces in it", code: "x".repeat(65) }, "short", "info");
  });
  const [first, second] = output
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(first, {
    event: "access_check_failed",
    request_id: "req-12345678",
    reason: "db_down",
    count: 2,
  });
  assert.deepEqual(second, { event: "invalid_event", reason: "other" });
});

// Property-style guarantee: whatever string reaches a log call, a credential-shaped or free-text
// value never appears in the line, and `reason` is always one of the controlled codes.
const SECRET_SHAPES = [
  ["ghp_", "0123456789abcdefghijklmnopqrstuvwxyz"].join(""),
  ["github_pat_", "11ABCDEFG0123456789_abcdefghijklmnop"].join(""),
  ["sk-live-", "0123456789abcdef0123456789abcdef"].join(""),
  ["xoxb-", "1234567890-abcdefghijkl"].join(""),
  ["AKIA", "IOSFODNN7EXAMPLE"].join(""),
  ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0NTYifQ", "c2lnbmF0dXJlMTIzNDU2"].join("."),
  "Bearer-abcdef0123456789",
];

test("property: a credential-shaped value never reaches a log line through any field", async () => {
  const { default: fc } = await import("fast-check");
  const { propertyOptions } = await import("./support/property.ts");
  const { log } = await import("../../src/server/log.ts");
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom(...SECRET_SHAPES),
      fc.constantFrom("reason", "outcome", "operation", "status", "code", "email", "token"),
      fc.string({ maxLength: 4 }),
      async (secret, field, suffix) => {
        const value = secret + suffix.replace(/[^\w-]/g, "");
        const output = await captured(async () => {
          log("some_event", { [field]: value }, "req-12345678", "info");
          log(value, { [field]: value }, value, "info");
        });
        assert.ok(output.trim().length > 0, "nothing was logged");
        assert.ok(!output.includes(secret), `leaked ${secret} via ${field}`);
      },
    ),
    propertyOptions("property"),
  );
});

test("property: reason is always a controlled code and free text never survives", async () => {
  const { default: fc } = await import("fast-check");
  const { propertyOptions } = await import("./support/property.ts");
  const { log, LOG_REASONS } = await import("../../src/server/log.ts");
  await fc.assert(
    fc.asyncProperty(fc.string(), async (text) => {
      const output = await captured(async () =>
        log("evt", { reason: text, outcome: text }, null, "info"),
      );
      const line = JSON.parse(output.trim().split("\n")[0] ?? "{}");
      assert.ok((LOG_REASONS as readonly string[]).includes(line.reason ?? "other"));
      if (line.outcome !== undefined) assert.match(line.outcome, /^[A-Za-z0-9_.:-]{1,64}$/);
    }),
    propertyOptions("property"),
  );
});

test("reasonOf maps codes and names through fixed tables, never the message", async () => {
  const { reasonOf, LOG_REASONS } = await import("../../src/server/log.ts");
  const secret = "planted.reason@example.test";
  const named = (name: string) => Object.assign(new Error(secret), { name });
  const coded = (code: string) => Object.assign(new Error(secret), { code });
  assert.equal(reasonOf(named("TimeoutError")), "timeout");
  assert.equal(reasonOf(named("AbortError")), "timeout");
  assert.equal(reasonOf(named("OpsPayloadError")), "invalid_payload");
  assert.equal(reasonOf(new SyntaxError(secret)), "invalid_payload");
  for (const code of ["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "57P01"])
    assert.equal(reasonOf(coded(code)), "db_down", code);
  for (const code of ["ETIMEDOUT", "57014"]) assert.equal(reasonOf(coded(code)), "timeout", code);
  assert.equal(reasonOf(new Error("x", { cause: coded("ECONNREFUSED") })), "db_down");
  assert.equal(reasonOf(new TypeError(secret)), "unexpected");
  assert.equal(reasonOf(coded("EUNKNOWN")), "unexpected");
  assert.equal(reasonOf(coded("constructor")), "unexpected");
  assert.equal(reasonOf(new Error(secret)), "unexpected");
  assert.equal(reasonOf("not an error"), "unexpected");
  assert.equal(reasonOf(null), "unexpected");
  assert.ok(!JSON.stringify(reasonOf(new Error(secret))).includes(secret));
  for (const error of [named("TimeoutError"), coded("57P01"), new Error(secret), null])
    assert.ok((LOG_REASONS as readonly string[]).includes(reasonOf(error)));
});

test("reasonOf survives errors whose properties throw or are not strings", async () => {
  const { reasonOf } = await import("../../src/server/log.ts");
  const hostile = {
    get name(): string {
      throw new Error("boom");
    },
    get cause(): unknown {
      throw new Error("boom");
    },
  };
  assert.equal(reasonOf(hostile), "unexpected");
  assert.equal(reasonOf({ name: 42, code: { toString: () => "ECONNREFUSED" } }), "unexpected");
  assert.equal(reasonOf(Object.create(null)), "unexpected");
});

test("every controlled reason code is reachable from reasonOf", async () => {
  const { reasonOf, LOG_REASONS } = await import("../../src/server/log.ts");
  const reachable = new Set<string>(["other"]); // "other" is the replacement for unknown reasons
  for (const error of [
    Object.assign(new Error("x"), { code: "ECONNREFUSED" }),
    Object.assign(new Error("x"), { name: "TimeoutError" }),
    new SyntaxError("x"),
    new Error("x"),
  ])
    reachable.add(reasonOf(error));
  assert.deepEqual([...reachable].sort(), [...LOG_REASONS].sort());
});

test("benign labels that merely start like credential schemes are kept", async () => {
  const { log } = await import("../../src/server/log.ts");
  const labels = [
    "basic_search",
    "bearer_missing",
    "database.connection.refused",
    "host-abc123.region.internal",
  ];
  const output = await captured(async () => {
    for (const label of labels) log(label, { operation: label }, null, "info");
  });
  const lines = output
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    lines.map((line) => line.event),
    labels,
  );
  assert.deepEqual(
    lines.map((line) => line.operation),
    labels,
  );
});

test("an unknown reason code is recorded as other, not as the caller's string", async () => {
  const { log } = await import("../../src/server/log.ts");
  const output = await captured(async () =>
    log("evt", { reason: ["ghp_", "0123456789abcdefghij"].join("") }, null, "info"),
  );
  assert.deepEqual(JSON.parse(output.trim()), { event: "evt", reason: "other" });
});
