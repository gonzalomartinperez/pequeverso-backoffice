import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { findMotion, findMotionTokens } from "../../scripts/check-literals.ts";

describe("motion duration lint (150-300 ms)", () => {
  it("rejects durations outside the range, in every notation (negative fixture)", () => {
    const fixture = [
      'className="transition-colors duration-100"',
      'className="duration-500"',
      'className="motion-safe:animate-[kit-slide-in_120ms_ease-out]"',
      "  animation: marker-draw 0.4s ease-out both;",
      "  transition: opacity 1s;",
    ].join("\n");
    const hits = findMotion("fixture.tsx", fixture);
    assert.equal(hits.length, 5);
    assert.match(hits[0] ?? "", /fixture\.tsx:1 motion duration duration-100 outside 150-300 ms/);
  });

  it("accepts the range edges, the reduced-motion collapse and endless loops", () => {
    const ok = [
      'className="duration-150"',
      'className="animate-[kit-slide-in_300ms_ease-out]"',
      "  animation: marker-draw 220ms ease-out both;",
      "    animation-duration: 0.01ms;",
      'className="motion-safe:animate-[pulse_1.2s_ease-in-out_infinite]"',
      "  line-height: 1.5s unrelated",
    ].join("\n");
    assert.deepEqual(findMotion("ok.tsx", ok), []);
  });

  it("checks the duration tokens of the structure pack", () => {
    const tokens = (fast: string) =>
      JSON.stringify({ motion: { fast: { $type: "duration", $value: fast } } });
    assert.deepEqual(findMotionTokens("t.json", tokens("150ms")), []);
    assert.equal(findMotionTokens("t.json", tokens("120ms")).length, 1);
    assert.equal(findMotionTokens("t.json", tokens("320ms")).length, 1);
  });

  it("holds for the committed structure tokens", () => {
    const file = "src/shared/tokens/structure.tokens.json";
    assert.deepEqual(findMotionTokens(file, readFileSync(file, "utf8")), []);
  });
});
