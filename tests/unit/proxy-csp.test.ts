import assert from "node:assert/strict";
import { it } from "node:test";
import { backofficeCsp } from "../../src/server/csp.ts";

it("backoffice CSP is nonce-based, unframable and has no unsafe script sources in production", () => {
  const csp = backofficeCsp("abc123", false);
  assert.match(csp, /script-src 'self' 'nonce-abc123' 'strict-dynamic'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.doesNotMatch(
    csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "",
    /unsafe-inline/,
  );
  assert.match(backofficeCsp("abc123", true), /'unsafe-eval'/);
});

const NONCE = "n0nce-Value_1";
const DIRECTIVES = {
  "default-src": "'self'",
  "style-src-attr": "'unsafe-inline'",
  "img-src": "'self' data:",
  "font-src": "'self'",
  "connect-src": "'self'",
  "object-src": "'none'",
  "base-uri": "'self'",
  "form-action": "'self'",
  "frame-ancestors": "'none'",
} as const;

/** Directive name to value, in policy order, so a reordered or duplicated directive is visible. */
function parse(csp: string): [string, string][] {
  return csp.split("; ").map((part) => {
    const space = part.indexOf(" ");
    return [part.slice(0, space), part.slice(space + 1)];
  });
}

it("production policy is exactly this, directive by directive", () => {
  const entries = parse(backofficeCsp(NONCE, false));
  assert.deepEqual(entries, [
    ["default-src", DIRECTIVES["default-src"]],
    ["script-src", `'self' 'nonce-${NONCE}' 'strict-dynamic'`],
    ["style-src", `'self' 'nonce-${NONCE}'`],
    ["style-src-attr", DIRECTIVES["style-src-attr"]],
    ["img-src", DIRECTIVES["img-src"]],
    ["font-src", DIRECTIVES["font-src"]],
    ["connect-src", DIRECTIVES["connect-src"]],
    ["object-src", DIRECTIVES["object-src"]],
    ["base-uri", DIRECTIVES["base-uri"]],
    ["form-action", DIRECTIVES["form-action"]],
    ["frame-ancestors", DIRECTIVES["frame-ancestors"]],
  ]);
});

it("development differs only by allowing eval in script-src", () => {
  const production = parse(backofficeCsp(NONCE, false));
  const development = parse(backofficeCsp(NONCE, true));
  assert.equal(development.length, production.length);
  for (const [index, [name, value]] of development.entries()) {
    const [prodName, prodValue] = production[index] as [string, string];
    assert.equal(name, prodName);
    if (name === "script-src") assert.equal(value, `${prodValue} 'unsafe-eval'`);
    else assert.equal(value, prodValue, name);
  }
});

it("the policy is a single header value with no empty or trailing directive", () => {
  for (const development of [false, true]) {
    const csp = backofficeCsp(NONCE, development);
    assert.ok(!csp.endsWith(";") && !csp.includes(";;") && !csp.includes("\n"));
    assert.equal(new Set(parse(csp).map(([name]) => name)).size, parse(csp).length);
  }
});

it("each request's nonce reaches script-src and style-src only", () => {
  const first = backofficeCsp("first-nonce", false);
  const second = backofficeCsp("second-nonce", false);
  assert.notEqual(first, second);
  assert.equal(first.split("first-nonce").length - 1, 2);
  assert.ok(!first.includes("second-nonce"));
  for (const [name, value] of parse(first))
    assert.equal(value.includes("nonce-"), name === "script-src" || name === "style-src", name);
});

it("never allows inline or remote sources where they would run code", () => {
  for (const development of [false, true]) {
    const entries = new Map(parse(backofficeCsp(NONCE, development)));
    for (const name of ["script-src", "style-src", "default-src", "connect-src", "object-src"])
      assert.doesNotMatch(entries.get(name) ?? "", /unsafe-inline|https?:|\*/, name);
    assert.doesNotMatch(entries.get("script-src") ?? "", /data:/);
    assert.equal(entries.get("style-src-attr"), "'unsafe-inline'");
  }
  assert.doesNotMatch(backofficeCsp(NONCE, false), /unsafe-eval/);
});
