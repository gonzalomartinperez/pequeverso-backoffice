import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

test("the Better Auth browser client is only ever imported dynamically", () => {
  const offenders = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((rel) => /\.tsx?$/.test(rel))
    .filter((rel) => {
      const source = readFileSync(join("src", rel), "utf8");
      return /^\s*import[^;]*from\s+["'][^"']*auth-client\.ts["']/m.test(source);
    });
  assert.deepEqual(
    offenders,
    [],
    "use await import('./auth-client.ts') so it stays out of first-load JS",
  );
});
