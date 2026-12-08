import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync("src/app/globals.css", "utf8");
const nav = readFileSync("src/features/auth/presentation/shell/sidebar-nav.tsx", "utf8");

test("paper canvas is background-image only and switched off for compact and forced colours", () => {
  const block = css.slice(css.indexOf("/* Paper canvas"), css.indexOf("/* Bookmark (S4)"));
  assert.match(block, /radial-gradient/);
  assert.doesNotMatch(block, /animation|transition|transform/);
  assert.match(block, /\[data-density="compact"\] \[data-shell\]\s*\{\s*background-image: none/);
  assert.match(block, /forced-colors: active[\s\S]*background-image: none/);
  assert.doesNotMatch(block, /#[0-9a-f]{3,8}\b|rgb\(|oklch\(/i, "colours come from tokens");
});

test("the current sidebar item uses the clip-path bookmark and keeps aria-current", () => {
  assert.match(css, /\.bookmark::before\s*\{[^}]*clip-path: polygon/);
  assert.match(nav, /aria-current=\{current \? "page" : undefined\}/);
  assert.match(nav, /"bookmark /);
});
