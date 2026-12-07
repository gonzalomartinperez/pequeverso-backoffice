import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { findLiterals } from "../../scripts/check-literals.ts";

const tracked = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" })
  .split("\n")
  .filter((file) => /\.(ts|tsx|css)$/.test(file));
const text = (file: string) => readFileSync(file, "utf8");

test("the legacy primitives and their roles are gone", () => {
  for (const file of ["button", "callout", "badge"])
    assert.equal(existsSync(`src/shared/ui/${file}.tsx`), false, `${file} must stay retired`);
  const css = text("src/app/globals.css");
  assert.doesNotMatch(css, /--pv-/, "no raw brand values in globals.css");
  assert.doesNotMatch(css, /--color-(surface|ink|copy|action|chip|notice|danger|purchase)\b/);
  for (const file of tracked.filter((f) => f.endsWith("x"))) {
    assert.doesNotMatch(
      text(file),
      /#shared\/ui\/(button|callout|badge)\.tsx/,
      `${file} imports a retired primitive`,
    );
    assert.doesNotMatch(
      text(file),
      /(?<![\w-])(?:text|bg|border|ring|outline)-(?:ink|copy|muted|surface|surface-raised|surface-sunken|line|action|danger|notice|chip|link|icon)(?![\w-])/,
      `${file} uses a legacy role utility`,
    );
  }
});

test("the literal lint reads CSS too", () => {
  assert.equal(findLiterals("src/app/globals.css", "  color: oklch(0.3 0.1 256);").length, 1);
  assert.equal(findLiterals("src/app/globals.css", "  color: var(--sys-fg);").length, 0);
});
