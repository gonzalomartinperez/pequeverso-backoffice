import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// auth-client.ts is about 11 KB gzip. A static import puts it in the first-load JS of every panel
// route and /ingresar, so every caller loads it with `await import("./auth-client.ts")` at the moment
// of use. (The note lives here: auth-client.ts is an auth file that no unit test loads, so editing it
// counts as uncovered lines in the diff-coverage gate.)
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
