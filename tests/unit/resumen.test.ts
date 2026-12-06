import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parseOpsSummary } from "../../src/features/operations/adapters/validate.ts";
import type { TelemetryReading } from "../../src/features/operations/application/ports.ts";
import { catalogFreshness, type OpsSummary } from "../../src/features/operations/domain/summary.ts";
import { pricesStale } from "../../src/features/operations/presentation/catalog/catalog-model.ts";
import {
  answer,
  marginNote,
  sentenceText,
  stampLabel,
} from "../../src/features/operations/presentation/overview/answer.ts";
import {
  costChartRows,
  lastDays,
  MAX_DAYS,
  runChartRows,
  withGaps,
} from "../../src/features/operations/presentation/overview/chart-rows.ts";
import { kpis } from "../../src/features/operations/presentation/overview/kpis.ts";
import {
  proportion,
  proportionLabel,
} from "../../src/features/operations/presentation/overview/proportion.ts";
import {
  MAX_REVIEW_ITEMS,
  reviewItems,
} from "../../src/features/operations/presentation/overview/review.ts";
import { parseQuery } from "../../src/features/operations/presentation/runs/query.ts";

const raw = JSON.parse(readFileSync("contracts/ops/summary.fixture.json", "utf8"));
const summary = parseOpsSummary(raw);
const now = new Date(summary.generatedAt);
const NO_TELEMETRY: TelemetryReading = {
  status: "unavailable",
  reason: "disabled",
  fetchedAt: now,
};

function withSummary(patch: (draft: OpsSummary) => void): OpsSummary {
  const draft = structuredClone(summary);
  patch(draft);
  return draft;
}

function telemetry(ready: boolean): TelemetryReading {
  return {
    status: "ok",
    fetchedAt: now,
    telemetry: { readiness: { ready, checkedAt: now } } as never,
  };
}

describe("answer: stamp and sentence share one verdict", () => {
  const cases: [string, OpsSummary, string, string][] = [
    ["ok", summary, "ok", "puede responder."],
    [
      "warn",
      withSummary((s) => {
        s.catalog.priceStatus = "unverified";
      }),
      "warn",
      "puede responder, con avisos para revisar",
    ],
    [
      "critical",
      withSummary((s) => {
        s.availability = { status: "unavailable", reason: "assistant_disabled" };
      }),
      "critical",
      "no puede responder ahora",
    ],
    [
      "unknown",
      withSummary((s) => {
        s.windows = [];
      }),
      "unknown",
      "No hay lectura suficiente",
    ],
  ];
  for (const [name, input, status, phrase] of cases)
    it(`${name}: stamp "${status}" and the sentence agree`, () => {
      const result = answer(input, now);
      assert.equal(result.status, status);
      assert.ok(sentenceText(result.sentence).includes(phrase), sentenceText(result.sentence));
      const strong = result.sentence.filter((part) => part.strong);
      assert.equal(strong.length, status === "unknown" ? 0 : 1);
    });

  it("states the activity and the remaining budget from the reading", () => {
    const text = sentenceText(answer(summary, now).sentence);
    assert.match(text, /completó 52 de 58 respuestas y te quedan US\$ 8,56 de US\$ 10,00 este mes/);
  });

  it("never turns a missing reading into zero", () => {
    const text = sentenceText(
      answer(
        withSummary((s) => {
          s.availability = { status: "unavailable", reason: null };
          s.windows = s.windows.filter((w) => w.hours !== 24);
          s.budget = null;
        }),
        now,
      ).sentence,
    );
    assert.match(text, /No disponible/);
    assert.doesNotMatch(text, /\b0\b/);
  });

  it("reads the 24 h window for the stamp whatever order the API lists windows in", () => {
    const reordered = withSummary((s) => {
      s.windows = [...s.windows].reverse();
      const month = s.windows.find((w) => w.hours !== 24);
      if (month) month.runs = { ...month.runs, completed: 1, failed: 99 };
    });
    assert.equal(answer(reordered, now).status, "ok");
    assert.equal(
      sentenceText(answer(reordered, now).sentence),
      sentenceText(answer(summary, now).sentence),
    );
  });

  it("never prints a malformed amount in the sentence", () => {
    const text = sentenceText(
      answer(
        withSummary((s) => {
          if (s.budget) s.budget.remainingMonth = "not-a-number";
        }),
        now,
      ).sentence,
    );
    assert.doesNotMatch(text, /te quedan/);
    assert.equal(
      kpis(
        withSummary((s) => {
          if (s.budget) s.budget.remainingMonth = "x";
        }),
      )[1]?.marker,
      false,
    );
  });

  it("falls back to the remaining amount alone when the limit is unknown", () => {
    const text = sentenceText(
      answer(
        withSummary((s) => {
          if (s.budget) s.budget.monthlyLimit = null;
        }),
        now,
      ).sentence,
    );
    assert.match(text, /te quedan US\$ 8,56 este mes/);
  });

  it("names every stamp status in the dictionary", () => {
    assert.deepEqual((["ok", "warn", "critical", "unknown"] as const).map(stampLabel), [
      "Todo en orden",
      "Atención",
      "Requiere acción",
      "Sin lectura",
    ]);
  });
});

describe("margin note", () => {
  it("greets by Buenos Aires hour and only when everything is calm", () => {
    assert.equal(
      marginNote("ok", 0, new Date("2026-12-05T12:00:00Z")),
      "Buen día. Todo tranquilo.",
    );
    assert.equal(
      marginNote("ok", 0, new Date("2026-12-05T18:00:00Z")),
      "Buenas tardes. Todo tranquilo.",
    );
    assert.equal(
      marginNote("ok", 0, new Date("2026-12-05T03:00:00Z")),
      "Buenas noches. Todo tranquilo.",
    );
    assert.equal(
      marginNote("ok", 0, new Date("2026-12-05T02:59:00Z")),
      "Buenas noches. Todo tranquilo.",
    );
  });
  it("stays silent when data does not support it", () => {
    assert.equal(marginNote("warn", 0, now), null);
    assert.equal(marginNote("unknown", 0, now), null);
    assert.equal(marginNote("ok", 2, now), null);
  });
});

describe("kpis", () => {
  it("returns four tiles with the gold marker on the remaining budget only", () => {
    const tiles = kpis(summary);
    assert.deepEqual(
      tiles.map((t) => t.id),
      ["completed", "budget", "failures", "firstText"],
    );
    assert.deepEqual(
      tiles.filter((t) => t.marker).map((t) => t.id),
      ["budget"],
    );
    assert.equal(tiles[0]?.value, "52");
    assert.equal(tiles[1]?.value, "US$ 8,56");
    assert.equal(tiles[2]?.value, "2");
    assert.match(tiles[2]?.note ?? "", /3,4 %/);
    assert.ok(tiles[3]?.meaning?.p95.startsWith("Casi siempre antes de"));
  });

  it("shows No disponible, never 0, for missing readings and no marker without a budget", () => {
    const tiles = kpis(
      withSummary((s) => {
        s.windows = [];
        s.budget = null;
      }),
    );
    for (const tile of tiles) {
      assert.equal(tile.value, "No disponible", tile.id);
      assert.equal(tile.marker, false, tile.id);
    }
    assert.equal(tiles[3]?.meaning?.p95, "No disponible");
  });

  it("keeps a reported zero as zero and says there were no accepted runs", () => {
    const tiles = kpis(
      withSummary((s) => {
        const w = s.windows.find((x) => x.hours === 24);
        if (w) w.runs = { ...w.runs, completed: 0, failed: 0, cancelled: 0, interrupted: 0 };
      }),
    );
    assert.equal(tiles[0]?.value, "0");
    assert.equal(tiles[2]?.value, "0");
    assert.equal(tiles[2]?.note, "Sin ejecuciones aceptadas");
  });
});

describe("review list", () => {
  it("lists failures with the filtered deep link and the fixture notice", () => {
    const items = reviewItems(summary, NO_TELEMETRY, now);
    const failed = items.find((i) => i.id === "failed");
    assert.equal(failed?.link?.href, "/panel/ejecuciones?resultado=failed");
    // The Ejecuciones filter must understand the link: an unknown value would silently list every run.
    const params = Object.fromEntries(new URL(failed?.link?.href ?? "", "http://x").searchParams);
    assert.equal(parseQuery(params, { codes: [], slowAvailable: false }).resultado, "failed");
    assert.match(failed?.text ?? "", /^2 respuestas fallaron/);
    assert.ok(items.some((i) => i.id === "fixture"));
  });

  it("covers catalog, expiring prices, budget thresholds and readiness", () => {
    const expiring = withSummary((s) => {
      s.catalog.verifiedAt = new Date(now.getTime() - 168 * 3_600_000 + 5 * 3_600_000);
      s.catalog.priceStatus = null;
    });
    assert.match(
      reviewItems(expiring, NO_TELEMETRY, now).find((i) => i.id === "catalog")?.text ?? "",
      /caducan en 5 h/,
    );
    const stale = withSummary((s) => {
      s.catalog.priceStatus = "unverified";
    });
    assert.match(
      reviewItems(stale, NO_TELEMETRY, now).find((i) => i.id === "catalog")?.text ?? "",
      /vencidos/,
    );
    const elapsed = withSummary((s) => {
      s.catalog.priceStatus = "verified";
      s.catalog.verifiedAt = new Date(
        now.getTime() - (s.catalog.priceMaxAgeHours ?? 168) * 3_600_000 - 1000,
      );
    });
    assert.equal(catalogFreshness(elapsed, now), "fresh");
    assert.equal(pricesStale(elapsed, now), true);
    assert.match(
      reviewItems(elapsed, NO_TELEMETRY, now).find((i) => i.id === "catalog")?.text ?? "",
      /vencidos/,
    );
    const missing = withSummary((s) => {
      s.catalog.status = "missing";
    });
    assert.equal(reviewItems(missing, NO_TELEMETRY, now)[0]?.tone, "critical");
    const budget = (limit: string) =>
      withSummary((s) => {
        if (s.budget) s.budget.monthlyLimit = limit;
      });
    // Fixture spend is 0.4357 USD: 50 % of 0.87, 87 % of 0.5.
    assert.equal(
      reviewItems(budget("0.87"), NO_TELEMETRY, now).find((i) => i.id === "budget")?.tone,
      "info",
    );
    assert.equal(
      reviewItems(budget("0.5"), NO_TELEMETRY, now).find((i) => i.id === "budget")?.tone,
      "warn",
    );
    assert.equal(
      reviewItems(summary, NO_TELEMETRY, now).some((i) => i.id === "budget"),
      false,
    );
    assert.equal(
      reviewItems(summary, telemetry(true), now).some((i) => i.id === "telemetry"),
      false,
    );
    const notReady = reviewItems(summary, telemetry(false), now).find((i) => i.id === "telemetry");
    assert.equal(notReady?.link?.href, "#estado-tecnico");
  });

  it("is empty for a quiet production reading and caps at five, urgent first", () => {
    const quiet = withSummary((s) => {
      s.service.synthetic = false;
      for (const w of s.windows) w.runs.failed = 0;
    });
    assert.deepEqual(reviewItems(quiet, telemetry(true), now), []);
    const noisy = withSummary((s) => {
      s.availability = { status: "unavailable", reason: "budget_exhausted" };
      s.catalog.priceStatus = "unverified";
      if (s.budget) s.budget.monthlyLimit = "0.5";
    });
    const items = reviewItems(noisy, telemetry(false), now);
    assert.equal(items.length, MAX_REVIEW_ITEMS);
    assert.equal(items[0]?.id, "unavailable");
    // The synthetic notice keeps its slot even when the list is full.
    assert.equal(items.at(-1)?.id, "fixture");
  });

  it("flags an exhausted budget as urgent even while the API still accepts questions", () => {
    const exhausted = withSummary((s) => {
      if (s.budget) s.budget.remainingMonth = "0.000000";
    });
    const item = reviewItems(exhausted, NO_TELEMETRY, now).find((i) => i.id === "budget");
    assert.equal(item?.tone, "critical");
    assert.equal(item?.text, "El presupuesto del mes se agotó");
  });
});

describe("proportion", () => {
  it("sizes slices on a 0-100 scale and spells each out", () => {
    const runs = summary.windows.find((w) => w.hours === 24)?.runs;
    assert.ok(runs);
    const result = proportion(runs);
    assert.equal(result.total, 60);
    const last = result.parts.at(-1);
    assert.ok(last);
    assert.ok(Math.abs(last.x + last.width - 100) < 1e-9);
    assert.match(proportionLabel(result), /Completada 52 \(86,7 %\)/);
  });

  it("leaves unreported outcomes out of the bar and lists them", () => {
    const result = proportion({
      completed: 3,
      failed: null,
      cancelled: 0,
      interrupted: 1,
      refused: null,
    });
    assert.deepEqual(result.missing, ["failed", "refused"]);
    assert.match(proportionLabel(result), /Sin lectura de: Fallida, Rechazada\./);
    assert.deepEqual(
      result.parts.map((p) => p.outcome),
      ["completed", "interrupted"],
    );
    assert.equal(result.total, 4);
  });

  it("has no parts when nothing ran", () => {
    const result = proportion({
      completed: 0,
      failed: 0,
      cancelled: 0,
      interrupted: 0,
      refused: 0,
    });
    assert.equal(result.total, 0);
    assert.deepEqual(result.parts, []);
  });
});

describe("chart rows", () => {
  const day = (offset: number, patch: Partial<OpsSummary["daily"][number]> = {}) => ({
    ...(summary.daily[0] as OpsSummary["daily"][number]),
    day: `2026-10-${String(1 + offset).padStart(2, "0")}`,
    ...patch,
  });

  it("keeps null as a gap and converts money to numbers", () => {
    const [run] = runChartRows([day(0, { completed: null })]);
    assert.equal(run?.values[0], null);
    const [cost] = costChartRows([day(0, { confirmed: null, estimated: "0.5" })]);
    assert.deepEqual(cost?.values, [null, 0.5]);
  });

  it("turns a calendar day without a record into an all-null row, never zeros", () => {
    const rows = runChartRows([day(0), day(3)]);
    assert.deepEqual(
      rows.map((row) => row.key),
      ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"],
    );
    assert.deepEqual(rows[1]?.values, [null, null, null, null]);
    assert.deepEqual(rows[2]?.values, [null, null, null, null]);
  });

  it("takes the last seven calendar days ending at the last reading, not seven rows", () => {
    // days 01, 02, 11, 13, 14 of the month: the window is 08..14
    const rows = [day(0), day(1), day(10), day(12), day(13)];
    assert.deepEqual(
      lastDays(rows, 7).map((row) => row.day),
      ["2026-10-11", "2026-10-13", "2026-10-14"],
    );
    assert.deepEqual(lastDays([], 7), []);
  });

  it("orders the days and keeps only the latest 45", () => {
    assert.deepEqual(
      withGaps([day(1), day(0)]).map((row) => row.day),
      ["2026-10-01", "2026-10-02"],
    );
    assert.deepEqual(withGaps([]), []);
    const long = withGaps([
      { ...day(0), day: "2026-08-01" },
      { ...day(0), day: "2026-10-01" },
    ]);
    assert.equal(long.length, MAX_DAYS);
    assert.equal(long.at(-1)?.day, "2026-10-01");
    assert.equal(long[0]?.day, "2026-08-18");
  });
});
