import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

// Confirmation sections of ADRs 0011, 0013 and 0014 (docs/decisions): each decision is checked
// against the repository so it cannot lapse silently.

const read = (file: string) => readFileSync(file, "utf8");

function sources(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe("ADR 0011: no server cache for operations reads", () => {
  it("src has no cache directive, unstable_cache or revalidate option", () => {
    for (const file of sources("src")) {
      const text = read(file);
      assert.doesNotMatch(text, /["']use cache["']/, file);
      assert.doesNotMatch(text, /unstable_cache/, file);
      assert.doesNotMatch(text, /\brevalidate\s*:/, file);
      assert.doesNotMatch(text, /export const revalidate\b/, file);
    }
  });

  it("every HTTP read adapter fetches with no-store", () => {
    for (const file of [
      "src/features/operations/adapters/ops-http.ts",
      "src/features/operations/adapters/telemetry-http.ts",
      "src/features/analytics/adapters/analytics-http.ts",
    ])
      assert.match(read(file), /cache: "no-store"/, file);
  });
});

describe("ADR 0013: no UI kit dependency", () => {
  const pkg = JSON.parse(read("package.json")) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });

  it("package.json has no headless or styled UI kit", () => {
    const banned =
      /^(@radix-ui\/|radix-ui$|@base-ui|@headlessui\/|@react-aria\/|react-aria|@ariakit\/|@mui\/|@chakra-ui\/|@mantine\/|antd$|@ark-ui\/|cmdk$|vaul$|sonner$)/;
    assert.deepEqual(
      names.filter((name) => banned.test(name)),
      [],
    );
  });

  it("the kit builds dialogs and menus on native elements", () => {
    assert.match(read("src/shared/kit/dialog.tsx"), /<dialog/);
    assert.match(read("src/shared/kit/menu.tsx"), /popover/i);
  });
});

describe("ADR 0014: the pull_request_target exception stays read-only", () => {
  const workflow = read(".github/workflows/dependency-policy.yml");
  const code = workflow
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

  it("never checks out or runs the pull request head", () => {
    assert.match(code, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
    assert.doesNotMatch(code, /github\.event\.pull_request\.head\.(sha|ref)/);
    assert.doesNotMatch(code, /github\.head_ref/);
    assert.match(code, /sparse-checkout:/);
    assert.match(code, /persist-credentials: false/);
  });

  it("is limited to Dependabot and to read permissions", () => {
    assert.match(code, /^permissions: \{\}$/m);
    assert.match(code, /github\.event\.pull_request\.user\.login == 'dependabot\[bot\]'/);
    const granted = [...code.matchAll(/^\s+([a-z-]+): (read|write)$/gm)].map(
      (m) => `${m[1]}:${m[2]}`,
    );
    assert.deepEqual(granted.sort(), ["contents:read", "pull-requests:read"]);
  });

  it("keeps its zizmor justification", () => {
    assert.match(workflow, /zizmor: ignore\[dangerous-triggers\] -- \S/);
  });
});
