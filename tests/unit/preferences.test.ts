import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isPreferenceName,
  PREFERENCES,
  parsePreference,
  readPreferences,
} from "#shared/lib/preferences.ts";

describe("interface preferences", () => {
  it("accepts exactly the listed values of each preference", () => {
    for (const [name, spec] of Object.entries(PREFERENCES)) {
      assert.ok(isPreferenceName(name));
      for (const value of spec.values) assert.equal(parsePreference(name, value), value);
    }
  });

  it("rejects anything else, whatever its type or shape", () => {
    for (const bad of [
      "",
      "Dark",
      "dark ",
      "dark; Path=/",
      "light\r\nSet-Cookie: a=b",
      "../dark",
      "Europe/Paris",
      "constructor",
      null,
      undefined,
      1,
      {},
      ["dark"],
    ])
      assert.equal(parsePreference("theme", bad), null, JSON.stringify(bad));
    assert.equal(parsePreference("timeZone", "dark"), null);
    assert.equal(parsePreference("density", "rail"), null);
  });

  it("knows only its own names (no prototype keys)", () => {
    for (const bad of ["__proto__", "constructor", "toString", "Theme", "", 3, null])
      assert.equal(isPreferenceName(bad), false, String(bad));
    assert.equal(isPreferenceName("nav"), true);
  });

  it("reads defaults when cookies are missing and ignores tampered ones", () => {
    assert.deepEqual(
      readPreferences(() => undefined),
      {
        theme: "system",
        density: "comfortable",
        timeZone: "America/Argentina/Buenos_Aires",
        nav: "expanded",
      },
    );
    const jar: Record<string, string> = {
      pv_theme: "dark",
      pv_density: "<script>",
      pv_tz: "UTC",
      pv_nav: "rail",
    };
    assert.deepEqual(
      readPreferences((name) => jar[name]),
      { theme: "dark", density: "comfortable", timeZone: "UTC", nav: "rail" },
    );
  });

  it("uses distinct cookie names", () => {
    const names = Object.values(PREFERENCES).map((spec) => spec.cookie);
    assert.equal(new Set(names).size, names.length);
  });
});
