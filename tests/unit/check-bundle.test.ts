import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it, mock } from "node:test";
import { gzipSync } from "node:zlib";
import {
  evaluateBundle,
  findViolations,
  main,
  measureBundle,
  RECHARTS_MARKER,
  renderMarkdown,
} from "../../scripts/check-bundle.ts";

// SYNTHETIC fixture: a miniature Next 16 webpack build output, not real build data.
const files: Record<string, string> = {
  "static/chunks/main.js": "m".repeat(2000),
  "static/chunks/shared.js": "s".repeat(3000),
  "static/chunks/charts.js": `x${RECHARTS_MARKER}wrapper`.repeat(500),
  "static/chunks/app/a/page.js": "a".repeat(1000),
  "static/chunks/app/b/page.js": "b".repeat(1500),
  "static/chunks/app/[id]/page.js": "i".repeat(700),
};
const gz = (key: string) => gzipSync(Buffer.from(files[key] ?? ""), { level: 9 }).length;

function clientManifest(route: string, chunks: string[][]): string {
  const clientModules = Object.fromEntries(
    chunks.map((list, index) => [`/src/m${index}.tsx`, { id: index, name: "*", chunks: list }]),
  );
  return `globalThis.__RSC_MANIFEST=(globalThis.__RSC_MANIFEST||{});globalThis.__RSC_MANIFEST[${JSON.stringify(route)}]=${JSON.stringify({ clientModules })}`;
}

function fixture(): { dist: string; publicDir: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), "bundle-"));
  const dist = join(root, ".next");
  const publicDir = join(root, "public");
  const put = (path: string, body: string | Buffer) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
  };
  for (const [key, body] of Object.entries(files)) put(join(dist, key), body);
  put(
    join(dist, "build-manifest.json"),
    JSON.stringify({
      rootMainFiles: ["static/chunks/main.js"],
      polyfillFiles: ["static/chunks/polyfills.js"],
    }),
  );
  put(
    join(dist, "server/app-paths-manifest.json"),
    JSON.stringify({
      "/a/page": "app/a/page.js",
      "/b/page": "app/b/page.js",
      "/page": "app/page.js",
      "/healthz/route": "app/healthz/route.js",
    }),
  );
  put(
    join(dist, "server/app/a/page_client-reference-manifest.js"),
    clientManifest("/a/page", [
      ["1", "static/chunks/shared.js", "2", "static/chunks/app/a/page.js"],
      ["1", "static/chunks/shared.js"],
      [],
    ]),
  );
  put(
    join(dist, "server/app/b/page_client-reference-manifest.js"),
    clientManifest("/b/page", [
      ["1", "static/chunks/shared.js", "3", "static/chunks/charts.js"],
      ["4", "static/chunks/app/b/page.js"],
      ["5", "static/chunks/app/%5Bid%5D/page.js"],
    ]),
  );
  put(join(dist, "server/app/page_client-reference-manifest.js"), clientManifest("/page", []));
  put(join(publicDir, "fonts/a.woff2"), Buffer.alloc(1000));
  put(join(publicDir, "fonts/OFL.txt"), "licence");
  return { dist, publicDir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

describe("check-bundle", () => {
  it("sums each route's first-load JS as shared main chunks plus its client manifest", () => {
    const { dist, publicDir, cleanup } = fixture();
    try {
      const report = measureBundle(dist, publicDir);
      const byRoute = Object.fromEntries(report.routes.map((r) => [r.route, r]));
      assert.deepEqual(Object.keys(byRoute).sort(), ["/", "/a", "/b"]);
      assert.equal(byRoute["/"]?.gzBytes, gz("static/chunks/main.js"));
      assert.equal(
        byRoute["/a"]?.gzBytes,
        gz("static/chunks/main.js") +
          gz("static/chunks/shared.js") +
          gz("static/chunks/app/a/page.js"),
      );
      assert.equal(byRoute["/a"]?.chunks, 3);
      assert.equal(
        byRoute["/b"]?.rawBytes,
        2000 + 3000 + (files["static/chunks/charts.js"] ?? "").length + 1500 + 700,
      );
      assert.deepEqual(report.fonts, { files: report.fonts.files, bytes: 1000 });
      assert.equal(report.fonts.files.length, 1);
    } finally {
      cleanup();
    }
  });

  it("fails closed: a missing build or ratchet is an error, never a pass", () => {
    const quiet = mock.method(console, "log", () => {});
    try {
      assert.equal(main(["--dist", "/nonexistent-dist"]), 1);
      assert.equal(main(["--dist", "/nonexistent-dist", "--ratchet", "/nonexistent.json"]), 1);
    } finally {
      quiet.mock.restore();
    }
  });

  it("records the chunk that contains Recharts and the routes that load it", () => {
    const { dist, publicDir, cleanup } = fixture();
    try {
      const { recharts } = measureBundle(dist, publicDir);
      assert.deepEqual(
        recharts.chunks.map((c) => c.path),
        ["static/chunks/charts.js"],
      );
      assert.equal(recharts.gzBytes, gz("static/chunks/charts.js"));
      assert.deepEqual(recharts.routes, ["/b"]);
    } finally {
      cleanup();
    }
  });

  it("reports budget overruns and regressions, and stays quiet within budget", () => {
    const { dist, publicDir, cleanup } = fixture();
    try {
      const report = measureBundle(dist, publicDir);
      assert.deepEqual(findViolations(report), []);
      const tight = { budgets: { routeFirstLoadGzBytes: 100, fontsBytes: 10 } };
      const messages = findViolations(report, tight);
      assert.equal(messages.filter((m) => m.includes("exceeds budget")).length, 3);
      const regressed = findViolations(report, {
        baseline: { routes: { "/a": 1 }, fontsBytes: 1, rechartsGzBytes: 1 },
      });
      // /a regressed, fonts, recharts; "/" and "/b" have no baseline.
      assert.equal(regressed.filter((m) => m.includes("regressed")).length, 3);
      assert.equal(regressed.filter((m) => m.includes("no baseline")).length, 2);
      assert.match(
        renderMarkdown(report, messages),
        /Recharts chunk\(s\): static\/chunks\/charts\.js/,
      );
    } finally {
      cleanup();
    }
  });

  it("enforces a partial measurement, the tolerance and documented unmet budgets", () => {
    const { dist, publicDir, cleanup } = fixture();
    try {
      const report = measureBundle(dist, publicDir);
      const sizes = Object.fromEntries(report.routes.map((r) => [r.route, r.gzBytes]));
      const exact = {
        baseline: { routes: sizes, fontsBytes: report.fonts.bytes, rechartsGzBytes: 1e9 },
      };
      assert.deepEqual(evaluateBundle(report, exact), { violations: [], unmet: [] });
      // One byte over the baseline fails with no tolerance and passes inside one.
      const lower = {
        ...exact,
        baseline: { ...exact.baseline, routes: { ...sizes, "/a": (sizes["/a"] ?? 0) - 1 } },
      };
      assert.equal(evaluateBundle(report, lower).violations.length, 1);
      assert.deepEqual(
        evaluateBundle(report, { ...lower, regressionToleranceBytes: 1 }).violations,
        [],
      );
      // A baselined route the build no longer contains is a partial measurement.
      const missing = { baseline: { routes: { ...sizes, "/gone": 1 } } };
      assert.match(
        evaluateBundle(report, missing).violations.join("\n"),
        /\/gone: baselined route is missing/,
      );
      // A route over budget fails unless it is a documented unmet route; it still cannot grow.
      const budget = { budgets: { routeFirstLoadGzBytes: 100 }, ...exact };
      const over = report.routes.filter((r) => r.gzBytes > 100).length;
      assert.ok(over >= 2);
      assert.equal(evaluateBundle(report, budget).violations.length, over);
      const accepted = evaluateBundle(report, {
        ...budget,
        budgetUnmet: { routes: ["/", "/a", "/b"] },
      });
      assert.deepEqual(accepted.violations, []);
      assert.equal(accepted.unmet.length, over);
      assert.match(accepted.unmet[0] ?? "", /documented unmet target/);
      const grown = {
        ...budget,
        budgetUnmet: { routes: ["/", "/a", "/b"] },
        baseline: { ...exact.baseline, routes: { ...sizes, "/b": 1 } },
      };
      assert.match(
        evaluateBundle(report, grown).violations.join("\n"),
        /\/b: first-load JS .* regressed/,
      );
    } finally {
      cleanup();
    }
  });
});
