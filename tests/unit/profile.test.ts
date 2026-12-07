import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanDisplayName } from "../../src/features/auth/domain/profile.ts";

describe("cleanDisplayName", () => {
  it("keeps ordinary names, including accents and non-Latin scripts", () => {
    assert.equal(cleanDisplayName("Gonzalo Pérez"), "Gonzalo Pérez");
    assert.equal(cleanDisplayName("山田 太郎"), "山田 太郎");
    assert.equal(cleanDisplayName("Zoë 🙂"), "Zoë 🙂");
  });

  it("is null for anything that is not text or has no visible text", () => {
    for (const value of [undefined, null, 5, {}, [], "", "   ", "\u0000\u0007", "‮​"])
      assert.equal(cleanDisplayName(value), null, JSON.stringify(value));
  });

  it("removes control, bidi and zero-width characters at their boundaries", () => {
    assert.equal(cleanDisplayName("a\u001fb"), "ab");
    assert.equal(cleanDisplayName("a b"), "a b");
    assert.equal(cleanDisplayName("a\u007fb"), "ab");
    assert.equal(cleanDisplayName("a\u009fb"), "ab");
    assert.equal(cleanDisplayName("a b"), "a b");
    for (const code of [
      0x00ad, 0x061c, 0x200b, 0x200e, 0x202a, 0x202e, 0x2060, 0x2066, 0x2069, 0xfeff,
    ])
      assert.equal(cleanDisplayName(`a${String.fromCodePoint(code)}b`), "ab", code.toString(16));
    assert.equal(cleanDisplayName("a⁥b"), "a⁥b");
    assert.equal(cleanDisplayName("a⁪b"), "a⁪b");
  });

  it("collapses white space and trims", () => {
    assert.equal(cleanDisplayName("  Ana \t\n  María  "), "Ana María");
  });

  it("caps the length in characters, not code units", () => {
    assert.equal(cleanDisplayName("a".repeat(100)), "a".repeat(100));
    assert.equal(cleanDisplayName("a".repeat(101)), "a".repeat(100));
    assert.equal(Array.from(cleanDisplayName("🙂".repeat(150)) ?? "").length, 100);
    assert.equal(cleanDisplayName(`${"a".repeat(99)} b`), "a".repeat(99));
  });
});
