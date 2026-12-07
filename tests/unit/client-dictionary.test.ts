import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { test } from "node:test";

const files = new Map<string, string>();
for (const rel of readdirSync("src", { recursive: true, encoding: "utf8" })) {
  if (/\.tsx?$/.test(rel)) files.set(join("src", rel), readFileSync(join("src", rel), "utf8"));
}

const importsOf = (source: string): string[] =>
  [...source.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1] as string);

function resolve(from: string, spec: string): string | null {
  const target = spec.startsWith("#")
    ? spec.replace(/^#(shared|features)\//, "src/$1/")
    : spec.startsWith(".")
      ? normalize(join(dirname(from), spec))
      : null;
  return target && files.has(target) ? target : null;
}

test("modules reachable from a client component never import the whole dictionary", () => {
  const roots = [...files].filter(([, source]) =>
    /^\s*["']use client["']/m.test(source.slice(0, 400)),
  );
  assert.ok(roots.length > 10, "client roots are found");
  const seen = new Set<string>();
  const stack = roots.map(([file]) => file);
  while (stack.length > 0) {
    const file = stack.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of importsOf(files.get(file) as string)) {
      const next = resolve(file, spec);
      if (next) stack.push(next);
    }
  }
  const offenders = [...seen].filter((file) =>
    importsOf(files.get(file) as string).some((spec) => /i18n\/es\.ts$/.test(spec)),
  );
  assert.deepEqual(
    offenders,
    [],
    `import src/shared/i18n/messages/client.ts from client-reachable modules: ${offenders.join(", ")}`,
  );
});
