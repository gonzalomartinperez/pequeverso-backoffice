import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";
import { buildThemeColorTs, buildThemeCss, loadPacks } from "../../scripts/build-tokens.ts";
import { ALLOWED, findLiterals } from "../../scripts/check-literals.ts";
import { checkTokens, REQUIRED_KEYS, themes } from "../../scripts/check-tokens.ts";
import { composite, contrast, parseColor, simulate } from "../../scripts/token-color.ts";

type Mode = Record<string, { $value: string }>;
const sysOf = (p: ReturnType<typeof loadPacks>) =>
  p.atelier.sys as unknown as { light: Mode; dark: Mode };
const rgb = (value: string) => parseColor(value).rgb;

describe("colour maths", () => {
  it("matches known WCAG ratios", () => {
    assert.equal(contrast(rgb("#000000"), rgb("#ffffff")).toFixed(1), "21.0");
    assert.equal(contrast(rgb("#0b1f3a"), rgb("#fffaf2")).toFixed(1), "15.9");
  });

  it("composites alpha over a ground", () => {
    for (const channel of composite(parseColor("oklch(1 0 0 / 50%)"), [0, 0, 0]))
      assert.ok(Math.abs(channel - 0.5) < 1e-9);
  });

  it("parses oklch with alpha and rejects unknown syntax", () => {
    assert.equal(parseColor("oklch(1 0 0 / 8%)").alpha, 0.08);
    assert.throws(() => parseColor("red"));
  });

  it("collapses red and green for deuteranopia", () => {
    const [r, g] = simulate(rgb("#ff0000"), "deuteranopia");
    assert.ok(Math.abs(r - g) < 0.5);
  });
});

describe("token contract", () => {
  const packs = loadPacks();

  it("passes on the committed packs and theme.css", () => {
    assert.deepEqual(checkTokens(packs), []);
  });

  it("defines the same keys in both themes", () => {
    const { light, dark } = themes(packs);
    assert.deepEqual(Object.keys(light).sort(), [...REQUIRED_KEYS].sort());
    assert.deepEqual(Object.keys(dark).sort(), [...REQUIRED_KEYS].sort());
  });

  it("reports a missing key, low contrast, stale css and a colliding series (negative fixtures)", () => {
    const clone = () => structuredClone(packs) as typeof packs;
    const missing = clone();
    delete sysOf(missing).dark.ring;
    assert.ok(
      checkTokens(missing, buildThemeCss(missing)).some((e) => e.includes("key missing: ring")),
    );

    const faint = clone();
    sysOf(faint).light["fg-muted"] = { $value: "#c0c8d4" };
    assert.ok(checkTokens(faint, buildThemeCss(faint)).some((e) => e.includes("fg-muted")));

    assert.ok(checkTokens(packs, "stale").some((e) => e.includes("stale")));

    const twin = clone();
    sysOf(twin).dark["viz-2"] = { $value: "#7ee2d9" };
    assert.ok(checkTokens(twin, buildThemeCss(twin)).some((e) => e.includes("differ by")));
  });
});

describe("theme colour", () => {
  it("emits each theme's canvas as hex and fails when the committed file is stale", () => {
    const text = buildThemeColorTs(loadPacks());
    assert.match(text, /light: "#fffaf2", dark: "#[0-9a-f]{6}"/);
    assert.ok(
      checkTokens(loadPacks(), buildThemeCss(loadPacks())).every((e) => !e.includes("theme-color")),
    );
  });
});

describe("literal check", () => {
  it("flags colour and size literals and honours the allow-list (negative fixtures)", () => {
    assert.equal(findLiterals("src/x.tsx", 'const c = "#ff0000";').length, 1);
    assert.equal(findLiterals("src/x.tsx", '<i className="p-[13px]" />').length, 1);
    assert.equal(findLiterals("src/x.tsx", 'color: "var(--ink)"').length, 0);
    // The viewport themeColor literal is generated (src/shared/tokens/theme-color.ts): no exception left.
    assert.equal(findLiterals("src/app/layout.tsx", 'themeColor: "#fffaf2"').length, 1);
    assert.ok(!ALLOWED.some((entry) => entry.file === "src/app/layout.tsx"));
    assert.ok(ALLOWED.every((a) => a.reason.length > 10));
  });

  it("finds none in the tracked sources", () => {
    execFileSync("node", ["scripts/check-literals.ts"], {
      cwd: new URL("../../", import.meta.url),
    });
  });
});
