import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parseOpsSummary } from "../../src/features/operations/adapters/validate.ts";
import type { OpsSummary } from "../../src/features/operations/domain/summary.ts";
import {
  expiryLine,
  fichaRows,
  formatDuration,
  notices,
  shorten,
  timeline,
} from "../../src/features/operations/presentation/catalog/catalog-model.ts";
import { reviewItems } from "../../src/features/operations/presentation/overview/review.ts";

const summary = parseOpsSummary(
  JSON.parse(readFileSync("contracts/ops/summary.fixture.json", "utf8")),
);
const verified = summary.catalog.verifiedAt;
assert.ok(verified);
const at = (hours: number) => new Date(verified.getTime() + hours * 3_600_000);

function withCatalog(patch: Partial<OpsSummary["catalog"]>): OpsSummary {
  return { ...summary, catalog: { ...summary.catalog, ...patch } };
}

describe("expiry line", () => {
  it("counts verified_at plus the price window down in days and hours", () => {
    // 168 h window, 43 h elapsed: 125 h left = 5 d 5 h.
    assert.deepEqual(expiryLine(summary, at(43)), {
      state: "ok",
      before: "Los precios caducan en",
      duration: "5 d 5 h",
    });
    assert.equal(formatDuration(124.5 * 3_600_000), "5 d 4 h");
    assert.equal(formatDuration(3 * 3_600_000 + 20 * 60_000), "3 h 20 min");
    assert.equal(formatDuration(20_000), "1 min");
  });

  it("says how long ago prices expired, unverified, or that it is not available", () => {
    const past = expiryLine(
      { ...summary, catalog: { ...summary.catalog, priceStatus: null } },
      at(170),
    );
    assert.deepEqual(past, {
      state: "past",
      before: "Los precios caducaron hace",
      duration: "2 h 0 min",
    });
    const unverified = expiryLine(withCatalog({ priceStatus: "unverified" }), at(1));
    assert.equal(unverified.state, "unverified");
    assert.equal(expiryLine(withCatalog({ verifiedAt: null }), at(1)).state, "unavailable");
    assert.equal(expiryLine(withCatalog({ priceMaxAgeHours: null }), at(1)).state, "unavailable");
    // A missing catalogue never shows a countdown, even with dates left over.
    assert.equal(expiryLine(withCatalog({ status: "missing" }), at(1)).state, "missing");
  });

  it("matches the Resumen review item about expiring prices", () => {
    const soon = at(168 - 5);
    const item = reviewItems(
      summary,
      { status: "unavailable", reason: "disabled", fetchedAt: soon },
      soon,
    ).find((i) => i.id === "catalog");
    assert.match(item?.text ?? "", /5 h/);
    assert.equal(expiryLine(summary, soon).state, "ok");
  });
});

describe("notices", () => {
  it("is quiet for a fresh, healthy catalogue", () => {
    assert.deepEqual(notices(summary, at(1)), []);
  });

  it("calls prices stale when the window elapsed even if the API still says verified", () => {
    const elapsed = notices(summary, at(170));
    assert.deepEqual(
      elapsed.map((n) => n.id),
      ["stale"],
    );
    // Same verdict as the key line: both read the elapsed window.
    assert.equal(expiryLine(summary, at(170)).state, "past");
    assert.deepEqual(notices(summary, at(100)), []);
  });

  it("keeps stale prices and a failed sync as two distinct notices", () => {
    const both = notices(
      withCatalog({ priceStatus: "unverified", lastFailure: "HTTPStatusError" }),
      at(1),
    );
    assert.deepEqual(
      both.map((n) => n.id),
      ["stale", "syncFailed"],
    );
    assert.match(both[1]?.body ?? "", /HTTPStatusError/);
    assert.deepEqual(
      notices(withCatalog({ lastFailure: "X" }), at(1)).map((n) => n.id),
      ["syncFailed"],
    );
  });

  it("lets a missing catalogue stand alone, with its last error when known", () => {
    const missing = notices(
      withCatalog({ status: "missing", lastFailure: "HTTPStatusError" }),
      at(1),
    );
    assert.deepEqual(
      missing.map((n) => n.id),
      ["missing"],
    );
    assert.equal(missing[0]?.tone, "danger");
    assert.match(missing[0]?.body ?? "", /HTTPStatusError/);
    assert.doesNotMatch(
      notices(withCatalog({ status: "missing" }), at(1))[0]?.body ?? "",
      /Último error/,
    );
  });
});

describe("ficha", () => {
  it("lists the ten rows, shortens the hash and keeps the full value to copy", () => {
    const rows = fichaRows(withCatalog({ sha256: "a".repeat(64) }), at(1));
    assert.deepEqual(
      rows.map((r) => r.term),
      [
        "Estado",
        "Origen",
        "Revisión",
        "Huella (sha256)",
        "Verificado",
        "Activado",
        "Último intento",
        "Último error",
        "Productos",
        "Documentos",
      ],
    );
    const sha = rows.find((r) => r.term.startsWith("Huella"));
    assert.equal(sha?.text, `${"a".repeat(12)}…`);
    assert.equal(sha?.copy, "a".repeat(64));
    assert.equal(rows.find((r) => r.term === "Revisión")?.copy, summary.catalog.revision);
    assert.equal(shorten("abc"), "abc");
    assert.equal(shorten(null), "No disponible");
  });

  it("says no error was recorded, never leaves it blank, and never offers copy for missing values", () => {
    const rows = fichaRows(withCatalog({ revision: null, sha256: null, verifiedAt: null }), at(1));
    assert.equal(rows.find((r) => r.term === "Último error")?.text, "Ninguno registrado");
    assert.equal(rows.find((r) => r.term === "Revisión")?.copy, undefined);
    assert.equal(rows.find((r) => r.term.startsWith("Huella"))?.text, "No disponible");
    assert.equal(rows.find((r) => r.term === "Verificado")?.hint, undefined);
    const failed = fichaRows(withCatalog({ lastFailure: "Boom", lastFailureAt: at(0) }), at(1));
    assert.equal(failed.find((r) => r.term === "Último error")?.text, "Boom");
    assert.ok(failed.find((r) => r.term === "Último error")?.hint);
  });
});

describe("timeline", () => {
  it("gives every event its own lane on a shared axis and a text twin", () => {
    const t = timeline(
      withCatalog({
        generatedAt: at(0),
        verifiedAt: at(10),
        activatedAt: at(20),
        lastAttemptAt: at(30),
      }),
      at(40),
    );
    assert.deepEqual(
      t.points.map((p) => p.lane),
      [0, 1, 2, 3],
    );
    const xs = t.points.map((p) => p.x);
    assert.deepEqual(
      xs,
      xs.toSorted((a, b) => a - b),
    );
    assert.ok(xs.every((x) => x >= 3 && x <= 97));
    assert.ok(t.nowX !== null && t.nowX > (xs[3] ?? 0) && t.nowX <= 97);
    assert.match(t.label, /^Línea de tiempo del catálogo: Generado: /);
    assert.deepEqual(t.missing, []);
  });

  it("centres equal timestamps and lists undated events in words", () => {
    const same = timeline(
      withCatalog({
        generatedAt: at(0),
        verifiedAt: at(0),
        activatedAt: null,
        lastAttemptAt: null,
      }),
      at(0),
    );
    assert.deepEqual(
      same.points.map((p) => p.x),
      [50, 50],
    );
    assert.deepEqual(same.missing, ["Activado", "Último intento"]);
  });

  it("draws nothing when no event is dated and ignores an invalid clock", () => {
    const none = timeline(
      withCatalog({ generatedAt: null, verifiedAt: null, activatedAt: null, lastAttemptAt: null }),
      at(0),
    );
    assert.deepEqual(none.points, []);
    assert.equal(none.nowX, null);
    assert.match(none.label, /No disponible/);
    assert.equal(timeline(summary, new Date(Number.NaN)).nowX, null);
  });
});
