import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// The alert rules are proven offline by promtool (observability/backoffice-alerts.test.yml). Node
// cannot evaluate PromQL, so this guard only keeps the proof from rotting: every alert must have
// a good, a breached and an insufficient-data case, and the SLO documentation must match the rule.
const rules = readFileSync("observability/backoffice-alerts.yml", "utf8");
const cases = readFileSync("observability/backoffice-alerts.test.yml", "utf8");
const docs = readFileSync("docs/reference/observability.md", "utf8");

const alerts = [...rules.matchAll(/^\s*- alert: (\w+)/gm)].map((m) => m[1] as string);

/** Test cases (`- name:` blocks) that exercise one alert. */
function casesFor(alert: string): string[] {
  return cases
    .split(/^ {2}- name: /m)
    .slice(1)
    .filter((block) => block.includes(`alertname: ${alert}`))
    .map((block) => block.split("\n", 1)[0] as string);
}

describe("backoffice alert rules are tested offline", () => {
  it("finds the rules", () => {
    assert.ok(alerts.length >= 3, `alerts found: ${alerts.join(", ")}`);
  });

  for (const alert of alerts)
    it(`${alert} has good, breached and insufficient-data cases`, () => {
      const names = casesFor(alert);
      for (const kind of ["good", "breached", "insufficient data"])
        assert.ok(
          names.some((name) => name.includes(kind)),
          `${alert}: missing a "${kind}" case (found: ${names.join(" | ")})`,
        );
    });

  it("every tested alert exists", () => {
    const tested = [...cases.matchAll(/alertname: (\w+)/g)].map((m) => m[1]);
    for (const name of tested) assert.ok(alerts.includes(name as string), `${name} is not a rule`);
  });
});

describe("SLO documentation matches the rule", () => {
  it("documents the objective, window, minimum sample and the alert", () => {
    assert.match(docs, /Summary availability SLO/);
    assert.match(docs, /99 % of reads good over a rolling 28 days/);
    assert.match(docs, /100 reads in the 28-day window/);
    assert.match(docs, /PequeversoBackofficeSummarySloFastBurn/);
  });

  it("the fast-burn threshold is 14.4 times the 1 % budget over one hour with 20 reads minimum", () => {
    const expr = rules
      .split(/^\s*- alert: /m)
      .find((block) => block.startsWith("PequeversoBackofficeSummarySloFastBurn"));
    assert.ok(expr, "fast-burn alert present");
    assert.match(expr, /\[1h\]/);
    assert.match(expr, /> 0\.144\b/);
    assert.match(expr, />= 20\b/);
    assert.equal(Math.round(14.4 * 0.01 * 1000) / 1000, 0.144);
    assert.match(docs, /more than 14\.4 % bad over one hour/);
    // The documented numbers are read back from the rule, not repeated here.
    const reads = /sum\(increase\([^)]*\[1h\]\)\) >= (\d+)/.exec(expr)?.[1];
    assert.ok(reads, "minimum reads in the rule");
    assert.match(docs, new RegExp(`at least ${reads} reads in that hour`));
    const ratio = /> (0\.\d+) and/.exec(expr)?.[1];
    assert.match(docs, new RegExp(`more than ${(Number(ratio) * 100).toFixed(1)} % bad`));
  });

  it("states that promtool is not yet a CI gate", () => {
    assert.match(docs, /not yet a CI gate/);
  });
});
