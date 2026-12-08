import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { knownReason, readableCode, reason } from "../../src/shared/lib/format.ts";

describe("failure reason copy", () => {
  it("describes every known API code in plain Spanish, without the code itself", () => {
    for (const code of [
      "assistant_disabled",
      "catalog_unavailable",
      "budget_exhausted",
      "provider_unavailable",
      "generation_failed",
      "timeout",
      "busy",
    ]) {
      const text = reason(code);
      assert.notEqual(text, code);
      assert.ok(!text.includes("_"), `${code} -> ${text}`);
      assert.equal(knownReason(code), text);
    }
    assert.equal(reason("budget_exhausted"), "Se alcanzó el presupuesto");
  });

  it("keeps an unknown code readable instead of showing snake_case", () => {
    assert.equal(reason("new_provider_error"), "New provider error");
    assert.equal(readableCode("rate-limit_hit"), "Rate limit hit");
    assert.equal(readableCode("___"), "___");
    assert.equal(reason(null), "Sin motivo informado");
    assert.equal(knownReason("constructor"), null);
  });
});
