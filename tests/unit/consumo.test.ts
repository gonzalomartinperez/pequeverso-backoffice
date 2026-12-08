import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parseOpsSummary } from "../../src/features/operations/adapters/validate.ts";
import type { OpsSummary } from "../../src/features/operations/domain/summary.ts";
import { budgetUse } from "../../src/features/operations/domain/summary.ts";
import { kpis } from "../../src/features/operations/presentation/overview/kpis.ts";
import { reviewItems } from "../../src/features/operations/presentation/overview/review.ts";
import {
  keyLine,
  keyLineText,
  ledgerRows,
  projection,
  ratesText,
  rule,
} from "../../src/features/operations/presentation/usage/budget-model.ts";
import {
  failureBars,
  windowFacts,
} from "../../src/features/operations/presentation/usage/windows-model.ts";
import { tokens } from "../../src/shared/lib/format.ts";

const summary = parseOpsSummary(
  JSON.parse(readFileSync("contracts/ops/summary.fixture.json", "utf8")),
);
const now = new Date("2026-10-06T10:00:00Z");

function withSummary(patch: (draft: OpsSummary) => void): OpsSummary {
  const draft = structuredClone(summary);
  patch(draft);
  return draft;
}

function budgetOf(draft: OpsSummary) {
  assert.ok(draft.budget);
  return draft.budget;
}

describe("key line", () => {
  it("states the remaining amount before the safety cutoff and agrees with the Resumen tile", () => {
    const line = keyLine(summary, now);
    assert.deepEqual(line, { state: "ok", amount: "US$ 8,56", month: null });
    assert.equal(keyLineText(line), "Te quedan US$ 8,56 antes del corte de seguridad");
    assert.equal(kpis(summary).find((k) => k.id === "budget")?.value, "US$ 8,56");
  });

  it("is withheld when the budget or the remaining amount is missing, and says so at zero", () => {
    assert.deepEqual(
      keyLine(
        withSummary((d) => {
          d.budget = null;
        }),
        now,
      ),
      { state: "unavailable" },
    );
    assert.deepEqual(
      keyLine(
        withSummary((d) => {
          budgetOf(d).remainingMonth = null;
        }),
        now,
      ),
      { state: "unavailable" },
    );
    const spent = withSummary((d) => {
      budgetOf(d).remainingMonth = "0.000000";
    });
    assert.deepEqual(keyLine(spent, now), { state: "exhausted", month: null });
    assert.match(keyLineText(keyLine(spent, now)), /corte de seguridad/);
    assert.match(keyLineText({ state: "unavailable" }), /No disponible/);
  });
});

describe("key line month", () => {
  it("names the budget month when it is not the current UTC month", () => {
    const later = new Date("2026-11-02T10:00:00Z");
    const line = keyLine(summary, later);
    assert.deepEqual(line, { state: "ok", amount: "US$ 8,56", month: "2026-10" });
    assert.equal(
      keyLineText(line),
      "Te quedan US$ 8,56 antes del corte de seguridad (presupuesto de 2026-10)",
    );
    const spent = withSummary((d) => {
      budgetOf(d).remainingMonth = "-1";
    });
    assert.match(keyLineText(keyLine(spent, later)), /\(presupuesto de 2026-10\)$/);
  });
});

describe("la regla", () => {
  it("draws settled, estimated and pending against the limit with ticks at 50, 80, 90 and 100", () => {
    const r = rule(summary);
    assert.equal(r.state, "ok");
    if (r.state !== "ok") return;
    assert.deepEqual(
      r.ticks.map((t) => t.pct),
      [50, 80, 90, 100],
    );
    assert.deepEqual(
      r.segments.map((s) => s.kind),
      ["settled", "estimated", "pending"],
    );
    // Segments are contiguous and stay inside the bar.
    let x = 0;
    for (const s of r.segments) {
      assert.equal(s.x, x);
      x += s.width;
    }
    assert.ok(x <= 100);
    assert.equal(r.over, false);
    assert.match(r.label, /^Comprometido 4,4 % del límite mensual\./);
  });

  it("reports the same percentage as the Resumen review item", () => {
    const hot = withSummary((d) => {
      budgetOf(d).monthSpend.confirmed = "8.5";
    });
    const r = rule(hot);
    assert.equal(r.state === "ok" && r.percent, budgetUse(hot));
    const item = reviewItems(
      hot,
      { status: "unavailable", reason: "disabled", fetchedAt: now },
      now,
    ).find((i) => i.id === "budget");
    assert.ok(item?.text.includes(r.state === "ok" ? (r.label.match(/\d+,\d %/)?.[0] ?? "") : "x"));
  });

  it("moves the cutoff tick with the contract and drops duplicates", () => {
    const early = withSummary((d) => {
      budgetOf(d).monthlyCutoff = "8.00";
    });
    const r = rule(early);
    assert.equal(r.state === "ok" && r.ticks.map((t) => t.pct).join(), "50,80,100");
    const cut = withSummary((d) => {
      budgetOf(d).monthlyCutoff = "6.50";
    });
    const c = rule(cut);
    assert.equal(c.state === "ok" && c.ticks.map((t) => t.pct).join(), "50,65,80,100");
    const none = withSummary((d) => {
      budgetOf(d).monthlyCutoff = null;
    });
    assert.equal(rule(none).state === "ok" && (rule(none) as { ticks: unknown[] }).ticks.length, 3);
  });

  it("clamps over-limit spend, keeps tiny segments visible and never overflows 100", () => {
    const over = withSummary((d) => {
      const spend = budgetOf(d).monthSpend;
      spend.confirmed = "12.00";
      spend.pending = "1.00";
    });
    const r = rule(over);
    assert.ok(r.state === "ok" && r.over && r.percent > 100);
    if (r.state !== "ok") return;
    assert.ok(r.segments.reduce((sum, s) => sum + s.width, 0) <= 100);
    const tiny = rule(
      withSummary((d) => {
        budgetOf(d).monthSpend.pending = "0.000001";
      }),
    );
    assert.ok(tiny.state === "ok" && (tiny.segments.at(-1)?.width ?? 0) >= 0.5);
    const none = rule(
      withSummary((d) => {
        const spend = budgetOf(d).monthSpend;
        spend.confirmed = "0";
        spend.estimated = "0";
        spend.pending = "0";
      }),
    );
    assert.ok(none.state === "ok" && none.segments.length === 0 && none.percent === 0);
  });

  it("hides the percentage for a zero limit and withholds unknown inputs", () => {
    assert.deepEqual(
      rule(
        withSummary((d) => {
          budgetOf(d).monthlyLimit = "0.00";
        }),
      ),
      { state: "zero" },
    );
    assert.deepEqual(
      rule(
        withSummary((d) => {
          budgetOf(d).monthlyLimit = null;
        }),
      ),
      { state: "unavailable" },
    );
    assert.deepEqual(
      rule(
        withSummary((d) => {
          d.budget = null;
        }),
      ),
      { state: "unavailable" },
    );
    assert.deepEqual(
      rule(
        withSummary((d) => {
          budgetOf(d).monthSpend.estimated = null;
        }),
      ),
      { state: "unavailable" },
    );
  });
});

describe("el libro", () => {
  it("lists the six rows with month and day columns and a total on the remaining row", () => {
    const rows = ledgerRows(summary);
    assert.deepEqual(
      rows.map((r) => r.id),
      ["settled", "estimated", "pending", "limit", "cutoff", "remaining"],
    );
    assert.deepEqual(rows.find((r) => r.id === "settled")?.cells, ["US$ 0,4123", "US$ 0,0612"]);
    assert.deepEqual(rows.find((r) => r.id === "limit")?.cells, ["US$ 10,00", "US$ 1,00"]);
    // The contract has no daily cutoff or remaining amount: no value, never zero.
    assert.deepEqual(rows.find((r) => r.id === "cutoff")?.cells, ["US$ 9,00", null]);
    assert.deepEqual(
      rows.filter((r) => r.total).map((r) => r.id),
      ["remaining"],
    );
    assert.deepEqual(
      ledgerRows(
        withSummary((d) => {
          d.budget = null;
        }),
      ),
      [],
    );
  });

  it("reconciles with the Resumen tile and keeps unknown amounts as not available", () => {
    const remaining = ledgerRows(summary).find((r) => r.id === "remaining")?.cells[0];
    assert.equal(remaining, kpis(summary).find((k) => k.id === "budget")?.value);
    const line = keyLine(summary, now);
    assert.equal(line.state === "ok" && line.amount, remaining);
    const partial = ledgerRows(
      withSummary((d) => {
        budgetOf(d).monthSpend.pending = null;
      }),
    );
    assert.equal(partial.find((r) => r.id === "pending")?.cells[0], "No disponible");
  });

  it("names the pricing revision, or says it is not available", () => {
    assert.match(ratesText(summary), /fixture-rates/);
    assert.match(
      ratesText(
        withSummary((d) => {
          d.pricing = null;
        }),
      ),
      /No disponible/,
    );
  });
});

describe("projection", () => {
  const current = new Date("2026-10-06T10:00:00Z");

  it("needs the current budget month and seven complete daily points", () => {
    assert.match(projection(summary, current) ?? "", /^US\$ /);
    assert.equal(projection(summary, new Date("2026-11-06T10:00:00Z")), null);
    assert.equal(
      projection(
        withSummary((d) => {
          d.daily = d.daily.slice(1);
        }),
        current,
      ),
      null,
    );
    assert.equal(
      projection(
        withSummary((d) => {
          d.budget = null;
        }),
        current,
      ),
      null,
    );
    assert.equal(projection(summary, new Date(Number.NaN)), null);
  });
});

describe("window facts", () => {
  it("covers outcomes, latency pairs and tokens for both windows", () => {
    const [day, month] = summary.windows.map(windowFacts);
    assert.equal(day?.tab, "24 h");
    assert.equal(month?.tab, "30 días");
    assert.equal(day?.outcomes.find((o) => o.term === "Completada")?.value, "52");
    assert.equal(day?.outcomes[0]?.value, "58");
    assert.equal(day?.latency[0]?.value, "1,8 s / 4,2 s");
    assert.equal(day?.latencyTechnical[0]?.value, "p50 1,8 s · p95 4,2 s");
    assert.equal(day?.tokens[2]?.value, tokens(61200));
  });

  it("shows a missing count or latency as not available and a missing window as hours", () => {
    const w = structuredClone(summary.windows[0]);
    assert.ok(w);
    w.runs.failed = null;
    w.latency.firstDelta = null;
    w.tokens.input = null;
    w.hours = 6;
    const facts = windowFacts(w);
    assert.equal(facts.tab, "6 h");
    assert.equal(facts.outcomes[0]?.value, "No disponible");
    assert.equal(facts.latency[0]?.value, "No disponible");
    assert.equal(facts.tokens[0]?.value, "No disponible");
  });

  it("orders failure codes by count, shares them and ignores zero counts", () => {
    const bars = failureBars({ timeout: 1, budget_exhausted: 2, busy: 1, nothing: 0 });
    assert.deepEqual(
      bars.map((b) => b.id),
      ["budget_exhausted", "busy", "timeout"],
    );
    assert.equal(bars[0]?.share, 50);
    assert.match(bars[0]?.label ?? "", /^budget_exhausted · /);
    assert.match(bars[0]?.text ?? "", /^2 \(50 %\)$/);
    assert.deepEqual(failureBars({}), []);
  });

  it("words the empty failures panel by failed runs: zero, unknown, one and many without reasons", () => {
    const facts = (failed: number | null) => {
      const w = structuredClone(summary.windows[0]);
      assert.ok(w);
      w.runs.failed = failed;
      w.failures = {};
      return windowFacts(w).failuresEmpty;
    };
    assert.equal(facts(0), "Sin fallos registrados en esta ventana.");
    assert.equal(facts(null), "No hay detalle de fallos disponible para esta ventana.");
    assert.equal(facts(1), "1 ejecución fallida, sin el motivo desglosado.");
    assert.equal(facts(4), "4 ejecuciones fallidas, sin el motivo desglosado.");
  });
});

describe("la regla beyond the limit", () => {
  it("names every positive part and warns when the cutoff is not below the limit", () => {
    const over = withSummary((d) => {
      const spend = budgetOf(d).monthSpend;
      spend.confirmed = "12.00";
      spend.estimated = "0.50";
      spend.pending = "1.00";
    });
    const r = rule(over);
    assert.ok(r.state === "ok");
    if (r.state !== "ok") return;
    // Geometry stops at the limit; words do not.
    assert.deepEqual(
      r.segments.map((s) => s.kind),
      ["settled"],
    );
    assert.deepEqual(
      r.parts.map((p) => p.kind),
      ["settled", "estimated", "pending"],
    );
    assert.match(r.label, /Estimado: US\$ 0,5000, Pendiente: US\$ 1,00/);
    assert.equal(r.cutoffBeyondLimit, false);
    const flat = withSummary((d) => {
      budgetOf(d).monthlyCutoff = "10.00";
    });
    const f2 = rule(flat);
    assert.ok(f2.state === "ok" && f2.cutoffBeyondLimit);
  });

  it("moves a crowded tick label below the bar and keeps every legend entry", () => {
    const r = rule(summary);
    assert.ok(r.state === "ok");
    if (r.state !== "ok") return;
    // 80, 90 and 100 are closer than the label gap: the cutoff label drops to the second row.
    assert.deepEqual(
      r.ticks.map((t) => [t.pct, t.row]),
      [
        [50, 0],
        [80, 0],
        [90, 1],
        [100, 0],
      ],
    );
    assert.equal(r.ticks.length, 4);
    const crowded = withSummary((d) => {
      budgetOf(d).monthlyCutoff = "9.50";
    });
    const c = rule(crowded);
    assert.ok(c.state === "ok");
    if (c.state !== "ok") return;
    // 95 fits on row 0 after 80, so the limit label (100) is the one that drops below.
    assert.deepEqual(c.ticks.map((t) => [t.pct, t.row]).slice(2), [
      [95, 0],
      [100, 1],
    ]);
    const both = withSummary((d) => {
      budgetOf(d).monthlyCutoff = "8.50";
    });
    const b = rule(both);
    assert.ok(b.state === "ok" && b.ticks.find((t) => t.pct === 85)?.row === 1);
  });
});
