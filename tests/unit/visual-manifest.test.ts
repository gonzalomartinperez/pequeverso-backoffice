import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import {
  BASELINES_COMMITTED,
  expectedBaselines,
  ROUTES,
  STATE_ROUTES,
  STATE_VIEWPORTS,
  STATES,
  shots,
  THEMES,
  VIEWPORTS,
} from "../visual/matrix.ts";

const FOLDER = "tests/visual/baselines";
const present = () => (existsSync(FOLDER) ? readdirSync(FOLDER).sort() : []);

describe("visual matrix definition", () => {
  it("covers every route in both themes at three widths", () => {
    assert.equal(ROUTES.length, 10);
    assert.deepEqual([...THEMES], ["light", "dark"]);
    assert.deepEqual(
      VIEWPORTS.map((v) => v.width),
      [320, 768, 1280],
    );
    const loaded = shots().filter((s) => s.state === "loaded");
    assert.equal(loaded.length, ROUTES.length * THEMES.length * VIEWPORTS.length);
  });

  it("adds the data states for the operations screens in both themes at the extreme widths", () => {
    const states = shots().filter((s) => STATES.some((state) => state.id === s.state));
    assert.equal(
      states.length,
      STATE_ROUTES.length * STATES.length * THEMES.length * STATE_VIEWPORTS.length,
    );
    for (const state of STATES)
      assert.ok(
        states.some((s) => s.state === state.id && s.variant === state.variant),
        state.id,
      );
  });

  it("has at least sixty unique, well-formed baseline names", () => {
    const names = expectedBaselines();
    assert.ok(names.length >= 60, String(names.length));
    assert.equal(new Set(names).size, names.length, "names are unique");
    for (const name of names)
      assert.match(name, /^[a-z]+(-[a-z]+)?-(light|dark)-(320|768|1280)\.png$/);
  });
});

describe("visual baselines on disk", () => {
  it("are exactly the matrix once committed; none may exist before", () => {
    const found = present();
    const expected = expectedBaselines().sort();
    if (!BASELINES_COMMITTED) {
      assert.deepEqual(
        found,
        [],
        "no baseline may be committed while BASELINES_COMMITTED is false",
      );
      return;
    }
    const missing = expected.filter((name) => !found.includes(name));
    const extra = found.filter((name) => !expected.includes(name));
    assert.deepEqual({ missing, extra }, { missing: [], extra: [] });
  });
});
