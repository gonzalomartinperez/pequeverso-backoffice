import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decidePreference,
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
        keys: "on",
      },
    );
    const jar: Record<string, string> = {
      pv_theme: "dark",
      pv_density: "<script>",
      pv_tz: "UTC",
      pv_nav: "rail",
      pv_keys: "off",
    };
    assert.deepEqual(
      readPreferences((name) => jar[name]),
      { theme: "dark", density: "comfortable", timeZone: "UTC", nav: "rail", keys: "off" },
    );
  });

  it("uses distinct cookie names", () => {
    const names = Object.values(PREFERENCES).map((spec) => spec.cookie);
    assert.equal(new Set(names).size, names.length);
  });
});

describe("decidePreference", () => {
  const ok = {
    origin: "https://panel.example",
    expectedOrigin: "https://panel.example",
    contentType: "application/json",
    body: { name: "theme", value: "dark" },
    secure: true,
  };

  it("sets an HttpOnly, SameSite=Lax cookie, Secure on https only", () => {
    const secure = decidePreference(ok);
    assert.equal(secure.status, 204);
    assert.match(
      secure.setCookie ?? "",
      /^pv_theme=dark; Path=\/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure$/,
    );
    assert.doesNotMatch(decidePreference({ ...ok, secure: false }).setCookie ?? "", /Secure/);
  });

  it("stores the single-key shortcuts choice and refuses other values", () => {
    const off = decidePreference({ ...ok, body: { name: "keys", value: "off" } });
    assert.equal(off.status, 204);
    assert.match(off.setCookie ?? "", /^pv_keys=off; Path=\/;/);
    assert.equal(decidePreference({ ...ok, body: { name: "keys", value: "on" } }).status, 204);
    assert.equal(decidePreference({ ...ok, body: { name: "keys", value: "maybe" } }).status, 400);
    assert.equal(decidePreference({ ...ok, body: { name: "keys", value: true } }).status, 400);
  });

  it("refuses a missing or foreign origin first, then a non-JSON body, then bad names and values", () => {
    assert.equal(decidePreference({ ...ok, origin: null }).status, 403);
    assert.equal(decidePreference({ ...ok, origin: "https://evil.example" }).status, 403);
    assert.equal(decidePreference({ ...ok, contentType: "text/plain" }).status, 415);
    assert.equal(decidePreference({ ...ok, contentType: null }).status, 415);
    for (const body of [
      null,
      "x",
      {},
      { name: "theme" },
      { name: "theme", value: "pink" },
      { name: "x", value: "dark" },
    ])
      assert.equal(decidePreference({ ...ok, body }).status, 400, JSON.stringify(body));
    assert.equal(decidePreference({ ...ok, origin: null, body: null }).status, 403);
    assert.equal(
      decidePreference({ ...ok, body: { name: "theme", value: "dark" } }).setCookie !== undefined,
      true,
    );
    assert.equal(decidePreference({ ...ok, contentType: "text/plain" }).setCookie, undefined);
  });

  it("writes the cookie name and value of each preference", () => {
    for (const [name, spec] of Object.entries(PREFERENCES))
      for (const value of spec.values)
        assert.match(
          decidePreference({ ...ok, body: { name, value } }).setCookie ?? "",
          new RegExp(`^${spec.cookie}=${value};`),
        );
  });
});
