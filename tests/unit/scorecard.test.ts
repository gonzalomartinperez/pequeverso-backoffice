import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  AXES,
  buildScorecard,
  ciDurations,
  countSuppressions,
  deletedRatchets,
  flakeCount,
  type Inputs,
  loadRatchets,
  loosening,
  measureLocal,
  parseFlags,
  parseRenames,
  type Run,
  rebaselined,
  routesBaselinedSince,
  validate,
} from "../../scripts/scorecard.ts";

const schema = JSON.parse(readFileSync("quality/scorecard.schema.json", "utf8"));
const ratchets = loadRatchets("quality/ratchets");
const local = {
  "guard.violations": 0,
  "types.errors": 0,
  "lint.suppressions": 5,
  "docs.missingLinks": 0,
  "tokens.violations": 0,
  "literals.violations": 0,
  "kit.drift": 0,
};
const meta = { commit: "abc", now: new Date("2026-11-14T00:00:00Z") };
const card = (input: Partial<Inputs> = {}) => buildScorecard({ ratchets, local, ...input }, meta);

test("ratchet files parse and numeric ratchets are finite", () => {
  const files = readdirSync("quality/ratchets").filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 7);
  for (const name of ["guard", "types", "docs", "lint", "security", "coverage"])
    assert.ok(ratchets[name], `${name}.json is missing`);
  for (const [file, key] of [
    ["guard", "violations"],
    ["types", "errors"],
    ["docs", "missingLinks"],
    ["lint", "suppressions"],
  ] as const)
    assert.ok(Number.isInteger(ratchets[file]?.[key]), `${file}.${key}`);
  assert.equal(
    (ratchets.security?.scorecardScore as { status: string } | undefined)?.status,
    "gap",
  );
});

test("scorecard.json validates against its schema and names every axis", () => {
  const result = card();
  assert.deepEqual(validate(schema, result), []);
  const axes = result.axes as Record<string, { metrics: { status: string; plannedIn?: string }[] }>;
  for (const [id] of AXES) {
    const metrics = axes[id]?.metrics ?? [];
    assert.ok(metrics.length > 0, `${id} has no value and no named gap`);
  }
  assert.equal(result.summary.regressions, 0);
});

test("the schema rejects a missing axis, an unplanned gap and an invented status", () => {
  const good = card() as unknown as { axes: Record<string, { metrics: unknown[] }> };
  const missing = structuredClone(good);
  delete missing.axes.D1;
  assert.ok(validate(schema, missing).length > 0);
  const bad = structuredClone(good);
  bad.axes.D3?.metrics.push({ id: "x", status: "gap", reason: "r", plannedIn: "M2.1" });
  assert.deepEqual(validate(schema, bad), []);
  bad.axes.D3?.metrics.pop();
  bad.axes.D3?.metrics.push({ id: "x", status: "gap", reason: "r" });
  const errors = validate(schema, bad);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /oneOf/);
  const invented = structuredClone(good);
  invented.axes.D3?.metrics.push({
    id: "x",
    status: "ok",
    value: 1,
    ratchet: null,
    better: "lower",
  });
  assert.ok(validate(schema, invented).length > 0);
});

test("a measured value worse than its ratchet is a regression", () => {
  const worse = card({ local: { ...local, "lint.suppressions": 6 } });
  assert.equal(worse.summary.regressions, 1);
  assert.equal((worse.axes as Record<string, { status: string }>).D2?.status, "fail");
  assert.deepEqual(validate(schema, worse), []);
  const better = card({ local: { ...local, "lint.suppressions": 4 } });
  assert.equal(better.summary.regressions, 0);
});

test("a coverage artifact is compared as higher-is-better and a lower value fails", () => {
  const file = (covered: number) => ({
    total: {},
    [`${process.cwd()}/src/features/auth/adapters/postgres-access-store.ts`]: {
      branches: { total: 100, covered },
      lines: { total: 100, covered },
    },
  });
  assert.equal(card({ coverage: file(100) }).summary.regressions, 0);
  const low = card({ coverage: file(50) });
  assert.ok(low.summary.regressions >= 1);
});

const bundleArtifact = (gz: number, routes = ["/panel"]) => ({
  routes: routes.map((route) => ({ route, gzBytes: gz })),
  fonts: { bytes: 10 },
  recharts: { gzBytes: 50 },
});
const bundleRatchet = (mode: string, extra: object = {}) => ({
  mode,
  baseline: { routes: { "/panel": 100 }, fontsBytes: 10, rechartsGzBytes: 50, ...extra },
});

test("a bundle route above its baseline fails, and warn mode only warns", () => {
  const withBundle = (mode: string, gz: number): Inputs => ({
    ratchets: { ...ratchets, bundle: bundleRatchet(mode) },
    local,
    bundle: bundleArtifact(gz),
  });
  assert.equal(buildScorecard(withBundle("enforce", 101), meta).summary.regressions, 1);
  const warn = buildScorecard(withBundle("warn", 101), meta);
  assert.equal(warn.summary.regressions, 0);
  assert.equal(warn.summary.warnings, 1);
  assert.equal(buildScorecard(withBundle("enforce", 100), meta).summary.regressions, 0);
});

test("a bundle route within regressionToleranceBytes of its baseline is not a regression", () => {
  const run = (gz: number): Inputs => ({
    ratchets: {
      ...ratchets,
      bundle: { ...bundleRatchet("enforce"), regressionToleranceBytes: 512 },
    },
    local,
    bundle: bundleArtifact(gz),
  });
  assert.equal(buildScorecard(run(612), meta).summary.regressions, 0);
  assert.equal(buildScorecard(run(613), meta).summary.regressions, 1);
});

test("a bundle artifact without a usable baseline or complete routes throws", () => {
  const run = (bundleRatchetValue: unknown, bundle: Record<string, unknown>) =>
    buildScorecard(
      { ratchets: { ...ratchets, bundle: bundleRatchetValue as never }, local, bundle },
      meta,
    );
  assert.throws(() => run({ mode: "warn" }, bundleArtifact(1)), /no baseline routes/);
  assert.throws(
    () => run(bundleRatchet("warn"), { ...bundleArtifact(1), routes: "x" }),
    /routes array/,
  );
  assert.throws(
    () => run(bundleRatchet("warn"), bundleArtifact(1, ["/other"])),
    /lacks the baseline route/,
  );
  assert.throws(
    () => run(bundleRatchet("warn", { fontsBytes: undefined }), bundleArtifact(1)),
    /fontsBytes/,
  );
});

test("a baselined route missing from the bundle artifact is a named D6 gap only when the PR newly baselines it", () => {
  const input = {
    ratchets: {
      ...ratchets,
      bundle: bundleRatchet("enforce", { routes: { "/panel": 100, "/panel/[...rest]": 100 } }),
    },
    bundle: bundleArtifact(100),
  };
  assert.throws(
    () => card(input),
    /bundle artifact lacks the baseline route \/panel\/\[\.\.\.rest\]/,
  );

  const allowed = card({ ...input, newBaselineRoutes: ["/panel/[...rest]"] });
  const gap = d6(allowed)?.metrics.find((m) => m.id === "bundle.route./panel/[...rest]");
  assert.equal(gap?.status, "gap");
  assert.match(gap?.reason ?? "", /bundle route \/panel\/\[\.\.\.rest\] not in the artifact/);
  assert.match(gap?.reason ?? "", /check-bundle in ci\.yml.*next develop run/);
  assert.equal(d6(allowed)?.status, "partial");
  assert.equal(allowed.summary.regressions, 0);
  assert.deepEqual(validate(schema, allowed), []);

  const regressed = card({
    ...input,
    bundle: bundleArtifact(101),
    newBaselineRoutes: ["/panel/[...rest]"],
  });
  assert.equal(d6(regressed)?.metrics.find((m) => m.id === "bundle.route./panel")?.status, "fail");
  assert.equal(regressed.summary.regressions, 1);
});

test("allowing missing bundle routes still requires a usable baseline and valid measurements", () => {
  const run = (routes: Record<string, unknown>, gz: number) =>
    card({
      ratchets: { ...ratchets, bundle: bundleRatchet("enforce", { routes }) },
      bundle: bundleArtifact(gz, ["/panel"]),
      newBaselineRoutes: ["/missing"],
    });
  assert.throws(() => run({}, 100), /no baseline routes/);
  // A route the base revision already baselines is never waived: a real missing measurement.
  assert.throws(
    () =>
      card({
        ratchets: {
          ...ratchets,
          bundle: bundleRatchet("enforce", { routes: { "/panel": 100, "/old": 100 } }),
        },
        bundle: bundleArtifact(100, ["/panel"]),
        newBaselineRoutes: ["/missing"],
      }),
    /bundle artifact lacks the baseline route \/old/,
  );
  assert.throws(() => run({ "/panel": 100, "/missing": null }, 100), /\/missing is missing/);
  assert.throws(() => run({ "/panel": 100, "/missing": 100 }, NaN), /bundle\.route\.\/panel/);
});

const lhRatchet = { mode: "warn", baseline: { signin: { performance: 0.9, tbtMs: 100, cls: 0 } } };
const lhArtifact = (median: object, complete = true) => ({
  complete,
  results: { signin: { runs: 5, median } },
});
const lh = (ratchet: unknown, artifact: Record<string, unknown>) =>
  buildScorecard(
    { ratchets: { ...ratchets, lighthouse: ratchet as never }, local, lighthouse: artifact },
    meta,
  );

test("lighthouse reads the real summary shape with explicit directions and emits every metric", () => {
  const ok = lh(lhRatchet, lhArtifact({ performance: 0.95, tbtMs: 90, cls: 0 }));
  assert.equal(ok.summary.regressions + ok.summary.warnings, 0);
  assert.equal(ok.summary.measured, 7 + 3);
  assert.equal(
    lh(lhRatchet, lhArtifact({ performance: 0.8, tbtMs: 90, cls: 0 })).summary.warnings,
    1,
  );
  assert.equal(
    lh(lhRatchet, lhArtifact({ performance: 0.95, tbtMs: 150, cls: 0 })).summary.warnings,
    1,
  );
  assert.throws(() => lh(lhRatchet, lhArtifact({ performance: 1, tbtMs: 1 })), /cls/);
  assert.throws(() => lh(lhRatchet, lhArtifact({ performance: 1 }, false)), /incomplete/);
  assert.throws(() => lh({ mode: "warn" }, lhArtifact({})), /no baseline/);
  assert.throws(() => lh({ baseline: {} }, lhArtifact({})), /no baseline/);
  assert.throws(
    () => lh({ baseline: { signin: { mystery: 1 } } }, lhArtifact({ mystery: 1 })),
    /unknown Lighthouse metric/,
  );
});

test("the committed lighthouse and bundle ratchets match the artifact shapes", () => {
  const b = ratchets.bundle?.baseline as { routes: Record<string, number> } | undefined;
  const l = ratchets.lighthouse?.baseline as Record<string, Record<string, number>> | undefined;
  if (b) {
    const artifact = bundleArtifact(0, Object.keys(b.routes));
    const base = ratchets.bundle?.baseline as { fontsBytes: number; rechartsGzBytes: number };
    artifact.fonts.bytes = base.fontsBytes;
    artifact.recharts.gzBytes = base.rechartsGzBytes;
    const result = card({ bundle: artifact });
    assert.equal(result.summary.warnings + result.summary.regressions, 0);
    assert.equal(result.summary.measured, 7 + Object.keys(b.routes).length + 2);
  }
  if (l)
    assert.equal(
      card({
        lighthouse: {
          complete: true,
          results: Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { median: v }])),
        },
      }).summary.regressions,
      0,
    );
});

test("ratchet files with a missing or non-numeric limit throw instead of passing", () => {
  assert.throws(() => card({ ratchets: { ...ratchets, lint: {} } }), /lint\.suppressions/);
  assert.throws(() => card({ ratchets: { ...ratchets, types: { errors: "0" } } }), /types\.errors/);
  assert.throws(
    () => card({ ratchets: { ...ratchets, guard: undefined as never } }),
    /guard\.violations/,
  );
});

test("a crashed, killed or contradictory command is an error, never zero", () => {
  const quiet = (args: string[]): Run => {
    const script = args[0] ?? "";
    if (script.includes("check-tokens")) return { status: 0, out: "token contract ok" };
    if (script.includes("check-literals")) return { status: 0, out: "no literals" };
    if (script.includes("sync-kit")) return { status: 0, out: "" };
    return { status: 0, out: "0 violations\n0 missing" };
  };
  const runner = (tsc: Run) => (args: string[]) => (args[0]?.includes("tsc") ? tsc : quiet(args));
  assert.equal(measureLocal(".", runner({ status: 0, out: "" }))["types.errors"], 0);
  assert.equal(
    measureLocal(".", runner({ status: 2, out: "x.ts: error TS1005: y" }))["types.errors"],
    1,
  );
  assert.throws(() => measureLocal(".", runner({ status: 1, out: "boom" })), /no findings/);
  assert.throws(() => measureLocal(".", runner({ status: null, out: "" })), /killed/);
  assert.throws(
    () => measureLocal(".", runner({ status: null, error: new Error("ENOENT"), out: "" })),
    /could not run/,
  );
  assert.throws(
    () => measureLocal(".", () => ({ status: 0, out: "nothing useful" })),
    /could not read/,
  );
});

test("loosening a ratchet against the base revision is reported, tightening is not", () => {
  assert.equal(loosening("lint", { suppressions: 5 }, { suppressions: 6 }).length, 1);
  assert.equal(loosening("lint", { suppressions: 5 }, {}).length, 1);
  assert.equal(loosening("lint", { suppressions: 5 }, { suppressions: 4 }).length, 0);
  assert.equal(loosening("coverage", { branchRepo: 86 }, { branchRepo: 85 }).length, 1);
  assert.equal(loosening("coverage", { branchRepo: 86 }, { branchRepo: 87 }).length, 0);
  const b = { baseline: { s: { performance: 0.9, tbtMs: 100 } } };
  assert.equal(
    loosening("lighthouse", b, { baseline: { s: { performance: 0.8, tbtMs: 100 } } }).length,
    1,
  );
  assert.equal(
    loosening("lighthouse", b, { baseline: { s: { performance: 0.9, tbtMs: 120 } } }).length,
    1,
  );
  assert.equal(
    loosening("lighthouse", b, { baseline: { s: { performance: 1, tbtMs: 90 } } }).length,
    0,
  );
  assert.equal(
    loosening("bundle", { baseline: { fontsBytes: 5 } }, { baseline: { fontsBytes: 6 } }).length,
    1,
  );
});

test("a per-file mutation floor follows a renamed file and still binds there", () => {
  const renames = parseRenames(
    "M\tsrc/a.ts\nR100\tsrc/server/parse-config.ts\tsrc/server/env-parse.ts\nD\tsrc/b.ts\n",
  );
  assert.deepEqual([...renames], [["src/server/parse-config.ts", "src/server/env-parse.ts"]]);
  const base = { files: { "src/server/parse-config.ts": 83 } };
  const kept = { files: { "src/server/env-parse.ts": 83 } };
  const lowered = { files: { "src/server/env-parse.ts": 80 } };
  assert.equal(
    loosening("mutation", base, kept).length,
    1,
    "without the rename it reads as removed",
  );
  assert.deepEqual(loosening("mutation", base, kept, renames), []);
  assert.match(
    loosening("mutation", base, lowered, renames).join(),
    /files\.src\/server\/env-parse\.ts: 80 is looser than 83/,
  );
  assert.equal(loosening("mutation", base, { files: {} }, renames).length, 1);
  const collision = { files: { "src/old.ts": 90, "src/new.ts": 70 } };
  const onto = new Map([["src/old.ts", "src/new.ts"]]);
  assert.equal(loosening("mutation", collision, { files: { "src/new.ts": 80 } }, onto).length, 1);
  assert.deepEqual(loosening("mutation", collision, { files: { "src/new.ts": 90 } }, onto), []);
});

test("lowering or removing a mutation score or per-file floor is loosening", () => {
  const base = {
    values: [{ key: "score", value: 76.8 }],
    files: { "a.ts": 82, "b.ts": 70 },
  };
  assert.deepEqual(
    loosening("mutation", base, {
      values: [
        { key: "other", value: 100 },
        { key: "score", value: 76 },
      ],
      files: { "a.ts": 81, "b.ts": 70 },
    }),
    [
      "mutation.values.score: 76 is looser than 76.8 at the base revision",
      "mutation.files.a.ts: 81 is looser than 82 at the base revision",
    ],
  );
  assert.equal(loosening("mutation", base, { values: [], files: { "a.ts": 82 } }).length, 2);
  assert.deepEqual(loosening("mutation", base, base), []);
  assert.deepEqual(
    loosening("mutation", base, {
      values: [{ key: "score", value: 77 }],
      files: { "a.ts": 83, "b.ts": 70, "new.ts": 70 },
    }),
    [],
  );
});

test("switching to warn, moving the warn window or raising a budget is loosening", () => {
  assert.equal(loosening("lint", { suppressions: 5 }, { suppressions: 5, mode: "warn" }).length, 1);
  assert.equal(loosening("lint", { suppressions: 5, mode: "warn" }, { suppressions: 5 }).length, 0);
  const lh = {
    mode: "warn",
    warnSince: "2026-11-14",
    enforceAfterDays: 14,
    budgets: { tbtMs: 200, performance: 0.9 },
  };
  assert.equal(loosening("lighthouse", lh, { ...lh }).length, 0);
  assert.equal(loosening("lighthouse", lh, { ...lh, warnSince: "2026-11-20" }).length, 1);
  assert.equal(loosening("lighthouse", lh, { ...lh, enforceAfterDays: 30 }).length, 1);
  assert.equal(
    loosening("lighthouse", lh, { ...lh, budgets: { tbtMs: 300, performance: 0.9 } }).length,
    1,
  );
  assert.equal(
    loosening("lighthouse", lh, { ...lh, budgets: { tbtMs: 200, performance: 0.8 } }).length,
    1,
  );
  assert.equal(
    loosening("lighthouse", lh, { ...lh, budgets: { tbtMs: 150, performance: 0.95 } }).length,
    0,
  );
  assert.equal(loosening("bundle", { budgets: { fontsBytes: 5 } }, { budgets: {} }).length, 1);
});

test("a ratchet file present at the base revision and gone at HEAD is reported", () => {
  const ls =
    "quality/ratchets/coverage.json\nquality/ratchets/lint.json\nquality/ratchets/README.md\n";
  assert.deepEqual(deletedRatchets(ls, ["lint"]), ["quality/ratchets/coverage.json"]);
  assert.deepEqual(deletedRatchets(ls, ["lint", "coverage", "bundle"]), []);
});

test("flags need a value that does not start with --", () => {
  assert.deepEqual(parseFlags(["--out", "a.json"]), { "--out": "a.json" });
  assert.throws(() => parseFlags(["--out"]), /needs a value/);
  assert.throws(() => parseFlags(["--out", "--bundle"]), /needs a value/);
  assert.throws(() => parseFlags(["--nope", "x"]), /unknown argument/);
});

test("--allow-missing-routes takes no value and can precede a value flag", () => {
  assert.deepEqual(parseFlags(["--allow-missing-routes", "--bundle", "bundle.json"]), {
    "--allow-missing-routes": "true",
    "--bundle": "bundle.json",
  });
  assert.throws(() => parseFlags(["--allow-missing-routes", "false"]), /unknown argument/);
});

test("a missing local measurement throws instead of becoming zero", () => {
  assert.throws(() => card({ local: {} }), /guard.violations/);
});

test("the suppression counter sees real comments only", () => {
  assert.equal(countSuppressions(process.cwd()), ratchets.lint?.suppressions);
});

test("every file in quality/ratchets parses to an object with sane leaves", () => {
  const walk = (value: unknown, at: string): void => {
    if (typeof value === "number")
      assert.ok(Number.isFinite(value) && value >= 0, `${at} must be a finite number >= 0`);
    if (typeof value !== "object" || value === null) return;
    const entry = value as Record<string, unknown>;
    if (entry.status === "gap")
      assert.ok(
        entry.reason && /^M\d+\.\d+$/.test(String(entry.plannedIn)),
        `${at} gap needs reason and plannedIn`,
      );
    if ("mode" in entry) assert.ok(["enforce", "warn"].includes(String(entry.mode)), `${at}.mode`);
    for (const [k, v] of Object.entries(entry)) walk(v, `${at}.${k}`);
  };
  for (const file of readdirSync("quality/ratchets")) {
    assert.match(file, /^[a-z][a-z0-9.-]*\.json$/);
    const parsed = JSON.parse(readFileSync(`quality/ratchets/${file}`, "utf8"));
    assert.ok(typeof parsed === "object" && parsed !== null && !Array.isArray(parsed), file);
    walk(parsed, file);
  }
});

test("a bundle or Lighthouse baseline may only rise through a documented CI re-baseline", () => {
  const base = { mode: "warn", baseline: { routes: { "/panel": 100 } } };
  const raised = { mode: "enforce", baseline: { routes: { "/panel": 104 } } };
  assert.equal(loosening("bundle", base, raised).length, 1);
  const documented = { ...raised, rebaseline: { ciRun: "1", reason: "CI value" } };
  assert.deepEqual(loosening("bundle", base, documented), []);
  // The same run id twice, a missing reason or a mode downgrade is not a new re-baseline.
  assert.equal(rebaselined({ rebaseline: { ciRun: "1" } }, documented), false);
  // The run id must be a numeric GitHub run id.
  assert.equal(rebaselined(base, { rebaseline: { ciRun: "see PR", reason: "x" } }), false);
  assert.equal(rebaselined(base, { rebaseline: { ciRun: "1; rm", reason: "x" } }), false);
  assert.equal(rebaselined(base, { rebaseline: { ciRun: "2", reason: "" } }), false);
  assert.equal(
    loosening("bundle", { ...base, mode: "enforce" }, { ...documented, mode: "warn" }).length,
    1,
  );
  // An enforced file has no warn window to extend.
  const window = { mode: "warn", warnSince: "2026-11-14", enforceAfterDays: 14, baseline: {} };
  assert.equal(loosening("lighthouse", window, { mode: "enforce", baseline: {} }).length, 0);
  assert.equal(loosening("lighthouse", window, { mode: "warn", baseline: {} }).length, 2);
});

test("an axis with a named gap is never an unqualified pass", () => {
  const store = `${process.cwd()}/src/features/auth/adapters/postgres-access-store.ts`;
  const full = { branches: { total: 100, covered: 100 }, lines: { total: 100, covered: 100 } };
  const result = card({ coverage: { total: {}, [store]: full } });
  const axes = result.axes as Record<string, { status: string; metrics: { status: string }[] }>;
  // D8 has measured readings only; D3 mixes passing readings with named gaps.
  assert.equal(axes.D8?.status, "pass");
  const d3 = axes.D3;
  assert.ok(d3?.metrics.some((m) => m.status === "gap"));
  assert.ok(d3?.metrics.some((m) => m.status !== "gap"));
  assert.equal(d3?.status, "partial");
  assert.equal(axes.O1?.status, "gap");
  for (const axis of Object.values(axes))
    if (axis.status === "pass") assert.ok(axis.metrics.every((m) => m.status !== "gap"));
  assert.deepEqual(validate(schema, result), []);
});

const mutationReport = (killed: number, survived: number, file = "src/a.ts") => ({
  files: {
    [file]: {
      mutants: [
        ...Array.from({ length: killed }, () => ({ status: "Killed" })),
        ...Array.from({ length: survived }, () => ({ status: "Survived" })),
        { status: "CompileError" },
      ],
    },
  },
});

test("a mutation report is read as higher-is-better; an absent baselined file is a gap", () => {
  const withMutation = (report: Record<string, unknown>) =>
    buildScorecard(
      {
        ratchets: {
          ...ratchets,
          mutation: {
            values: [{ key: "score", value: 80 }],
            files: { "src/a.ts": 80, "src/b.ts": 80 },
          },
        },
        local,
        mutation: report,
      },
      meta,
    );
  const good = withMutation(mutationReport(90, 10));
  const d3 = (good.axes as Record<string, { metrics: { id: string; status: string }[] }>).D3;
  assert.equal(d3?.metrics.find((m) => m.id === "mutation.score")?.status, "pass");
  assert.equal(d3?.metrics.find((m) => m.id === "mutation.file.src/a.ts")?.status, "pass");
  assert.equal(d3?.metrics.find((m) => m.id === "mutation.file.src/b.ts")?.status, "gap");
  assert.equal(good.summary.regressions, 0);
  assert.equal(withMutation(mutationReport(70, 30)).summary.regressions, 2);
  assert.throws(() => withMutation({}), /no files object/);
  assert.throws(() => withMutation({ files: {} }), /no countable mutants/);
});

const pwTest = (status: string) => ({
  status,
  results: [{ status: "failed" }, { status: "passed" }],
});
const pwReport = (...statuses: string[]) => ({
  suites: [
    {
      specs: [{ tests: statuses.slice(0, 1).map(pwTest) }],
      suites: [{ specs: [{ tests: statuses.slice(1).map(pwTest) }] }],
    },
  ],
});

test("a flaky Playwright test is counted from the report and fails the ratchet of zero", () => {
  assert.deepEqual(flakeCount([pwReport("expected", "flaky", "skipped", "expected")]), {
    flaky: 1,
    tests: 3,
  });
  assert.deepEqual(flakeCount([pwReport("expected"), pwReport("flaky")]), { flaky: 1, tests: 2 });
  assert.throws(() => flakeCount([pwReport("skipped")]), /no executed tests/);
  assert.throws(() => flakeCount([{}]), /no executed tests/);
  const ratchetOf = (count: number) => ({ ...ratchets, flake: { count } });
  const run = (report: Record<string, unknown>) =>
    buildScorecard({ ratchets: ratchetOf(0), local, flake: [report] }, meta);
  assert.equal(run(pwReport("expected", "expected")).summary.regressions, 0);
  assert.equal(run(pwReport("expected", "flaky")).summary.regressions, 1);
  assert.equal(loosening("flake", { count: 0 }, { count: 2 }).length, 1);
  assert.equal(loosening("flake", { count: 2 }, { count: 0 }).length, 0);
  assert.equal(ratchets.flake?.count, 0);
});

const run = (minutes: number) => ({
  startedAt: "2026-12-01T10:00:00Z",
  updatedAt: new Date(Date.parse("2026-12-01T10:00:00Z") + minutes * 60_000).toISOString(),
});

test("CI duration percentiles use nearest rank over wall-clock minutes and reject bad runs", () => {
  const runs = Array.from({ length: 20 }, (_, i) => run(i + 1));
  assert.deepEqual(ciDurations(runs), { p50: 10, p95: 19, samples: 20 });
  assert.throws(() => ciDurations([]), /no CI runs/);
  assert.throws(() => ciDurations([{ startedAt: "x", updatedAt: "y" }]), /valid startedAt/);
  assert.throws(
    () => ciDurations([{ startedAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T09:00:00Z" }]),
    /valid/,
  );
  const card = (n: number, p95: number) =>
    buildScorecard(
      {
        ratchets: {
          ...ratchets,
          "ci-duration": { mode: "warn", minSamples: 20, p50Minutes: 10, p95Minutes: p95 },
        },
        local,
        ciRuns: Array.from({ length: n }, (_, i) => run(i + 1)),
      },
      meta,
    );
  const d4 = (c: ReturnType<typeof card>) =>
    (c.axes as Record<string, { metrics: { id: string; status: string }[] }>).D4?.metrics ?? [];
  assert.equal(d4(card(20, 19)).find((m) => m.id === "ci-duration.p95")?.status, "pass");
  // Warn mode: a slower p95 is reported as a warning, never a failure.
  assert.equal(d4(card(20, 15)).find((m) => m.id === "ci-duration.p95")?.status, "warn");
  assert.equal(card(20, 15).summary.regressions, 0);
  // Too few runs is a named gap, not a measurement.
  assert.equal(d4(card(5, 19)).find((m) => m.id === "ci-duration")?.status, "gap");
  assert.equal(loosening("ci-duration", { p95Minutes: 15 }, { p95Minutes: 17 }).length, 1);
  assert.equal(typeof ratchets["ci-duration"]?.p95Minutes, "number");
});

test("every input flag the nightly workflow passes is a known value flag", () => {
  const flags = [
    "--coverage",
    "--bundle",
    "--lighthouse",
    "--mutation",
    "--flake",
    "--ci-runs",
    "--alerts",
    "--base",
  ];
  for (const flag of flags) assert.deepEqual(parseFlags([flag, "x"]), { [flag]: "x" });
  assert.throws(() => parseFlags(["--nope", "x"]), /unknown argument/);
});

test("open high or critical alerts are a lower-is-better reading; without a feed they stay a named gap", () => {
  const d5 = (c: ReturnType<typeof buildScorecard>) =>
    (c.axes as Record<string, { metrics: { id: string; status: string }[] }>).D5?.metrics ?? [];
  const withAlerts = (count: number) =>
    buildScorecard({ ratchets, local, alerts: { openHighCritical: count } }, meta);
  const limit = Number(
    (ratchets.security?.openHighCritical as { limit?: number } | undefined)?.limit,
  );
  assert.equal(typeof limit, "number");
  assert.equal(
    d5(withAlerts(limit)).find((m) => m.id === "security.openHighCritical")?.status,
    "pass",
  );
  assert.equal(
    d5(withAlerts(limit + 1)).find((m) => m.id === "security.openHighCritical")?.status,
    "fail",
  );
  assert.throws(
    () => buildScorecard({ ratchets, local, alerts: {} }, meta),
    /not a finite number|missing/,
  );
  assert.equal(d5(card()).find((m) => m.id === "security.openHighCritical")?.status, "gap");
  assert.equal(
    loosening("security", { openHighCritical: { limit: 3 } }, { openHighCritical: { limit: 4 } })
      .length,
    1,
  );
});

const lhResults = (median: Record<string, number>) => ({
  complete: true,
  results: { dashboard_mobile: { median } },
});
const lhFile = (extra: Record<string, unknown> = {}) => ({
  mode: "enforce",
  budgets: { performance: 0.9, tbtMs: 200, lcpMs: 2000 },
  baseline: { dashboard_mobile: { performance: 1, tbtMs: 38, lcpMs: 1800 } },
  ...extra,
});
const lhCard = (file: Record<string, unknown>, median: Record<string, number>) =>
  buildScorecard(
    { ratchets: { ...ratchets, lighthouse: file }, local, lighthouse: lhResults(median) },
    meta,
  );
const d6 = (c: ReturnType<typeof buildScorecard>) =>
  (
    c.axes as Record<
      string,
      { status: string; metrics: { id: string; status: string; reason?: string }[] }
    >
  ).D6;

test("Lighthouse is gated on the budget, so run-to-run noise against the baseline is not a failure", () => {
  const noisy = lhCard(lhFile(), { performance: 0.95, tbtMs: 60, lcpMs: 1900 });
  assert.equal(noisy.summary.regressions, 0);
  assert.equal(d6(noisy)?.metrics.find((m) => m.id.endsWith("tbtMs"))?.status, "pass");
  const over = lhCard(lhFile(), { performance: 0.95, tbtMs: 60, lcpMs: 2100 });
  assert.equal(over.summary.regressions, 1);
});

test("a declared owner-gated exemption is a loud named gap, an undeclared miss still fails", () => {
  const file = lhFile({ unmetBudgets: { dashboard_mobile: { lcpMs: 2500 } } });
  const declared = lhCard(file, { performance: 0.95, tbtMs: 60, lcpMs: 2316 });
  assert.equal(declared.summary.regressions, 0);
  const gap = d6(declared)?.metrics.find(
    (m) => m.id === "lighthouse.dashboard_mobile.lcpMs.target",
  );
  assert.equal(gap?.status, "gap");
  assert.match(gap?.reason ?? "", /UNMET rubric target.*2316.*2000.*2500/);
  assert.equal(d6(declared)?.status, "partial");
  // Beyond the declared replacement is a regression; within the budget there is no gap at all.
  assert.equal(lhCard(file, { performance: 0.95, tbtMs: 60, lcpMs: 2600 }).summary.regressions, 1);
  const fine = lhCard(file, { performance: 0.95, tbtMs: 60, lcpMs: 1900 });
  assert.equal(
    d6(fine)?.metrics.some((m) => m.id.endsWith(".target")),
    false,
  );
  // A bundle route over the budget but declared in budgetUnmet reads as a gap, not a pass or fail.
  const bundle = {
    mode: "enforce",
    budgets: { routeFirstLoadGzBytes: 100 },
    budgetUnmet: { routes: ["/panel"] },
    baseline: { routes: { "/panel": 150 }, fontsBytes: 10, rechartsGzBytes: 50 },
  };
  const b = buildScorecard(
    { ratchets: { ...ratchets, bundle }, local, bundle: bundleArtifact(150) },
    meta,
  );
  assert.equal(b.summary.regressions, 0);
  assert.ok(
    d6(b)?.metrics.some((m) => m.id === "bundle.route./panel.target" && m.status === "gap"),
  );
});

test("a documented re-baseline may raise a value by at most 5 percent", () => {
  const base = { mode: "enforce", baseline: { routes: { "/panel": 100000 } } };
  const next = (bytes: number) => ({
    mode: "enforce",
    rebaseline: { ciRun: "5", reason: "CI value" },
    baseline: { routes: { "/panel": bytes } },
  });
  assert.deepEqual(loosening("bundle", base, next(105000)), []);
  assert.match(loosening("bundle", base, next(105001)).join(), /by more than 5%/);
  const lh = { baseline: { s: { performance: 1, lcpMs: 1000 } } };
  const lhNext = (performance: number, lcpMs: number) => ({
    rebaseline: { ciRun: "5", reason: "CI value" },
    baseline: { s: { performance, lcpMs } },
  });
  assert.deepEqual(loosening("lighthouse", lh, lhNext(0.96, 1040)), []);
  assert.equal(loosening("lighthouse", lh, lhNext(0.9, 1040)).length, 1);
  assert.equal(loosening("lighthouse", lh, lhNext(1, 1100)).length, 1);
});

test("new exemptions and a larger tolerance count as loosening", () => {
  const base = {
    mode: "enforce",
    regressionToleranceBytes: 512,
    budgetUnmet: { routes: ["/panel"] },
    baseline: { routes: {} },
  };
  assert.deepEqual(loosening("bundle", base, structuredClone(base)), []);
  assert.match(
    loosening("bundle", base, { ...base, budgetUnmet: { routes: ["/panel", "/ingresar"] } }).join(),
    /\/ingresar is a new exemption/,
  );
  assert.equal(loosening("bundle", base, { ...base, regressionToleranceBytes: 2048 }).length, 1);
  assert.equal(loosening("bundle", base, { ...base, regressionToleranceBytes: 0 }).length, 0);
  const lh = { unmetBudgets: { dashboard_mobile: { lcpMs: 2500 } }, baseline: {} };
  assert.equal(loosening("lighthouse", lh, structuredClone(lh)).length, 0);
  assert.equal(
    loosening("lighthouse", lh, {
      unmetBudgets: { dashboard_mobile: { lcpMs: 3000 } },
      baseline: {},
    }).length,
    1,
  );
  assert.equal(
    loosening("lighthouse", lh, {
      unmetBudgets: { dashboard_mobile: { lcpMs: 2500, tbtMs: 900 } },
      baseline: {},
    }).length,
    1,
  );
});

test("exemption edge cases: undeclared miss, absent key, higher-is-better replacement, route under budget", () => {
  // An undeclared miss is a regression and never an owner-gated gap.
  const undeclared = lhCard(lhFile(), { performance: 0.95, tbtMs: 60, lcpMs: 2100 });
  assert.equal(
    d6(undeclared)?.metrics.some((m) => m.id.endsWith(".target")),
    false,
  );
  // A replacement for a metric absent from the baseline is ignored (nothing is read for it).
  const absent = lhFile({ unmetBudgets: { dashboard_mobile: { cls: 0.5 } } });
  const ignored = lhCard(absent, { performance: 0.95, tbtMs: 60, lcpMs: 1900 });
  assert.equal(ignored.summary.regressions, 0);
  assert.equal(
    d6(ignored)?.metrics.some((m) => m.id.endsWith(".target")),
    false,
  );
  // A higher-is-better key: performance 0.85 misses the 0.9 budget, passes the 0.8 replacement.
  const higher = lhFile({ unmetBudgets: { dashboard_mobile: { performance: 0.8 } } });
  const within = lhCard(higher, { performance: 0.85, tbtMs: 60, lcpMs: 1900 });
  assert.equal(within.summary.regressions, 0);
  assert.ok(
    d6(within)?.metrics.some((m) => m.id === "lighthouse.dashboard_mobile.performance.target"),
  );
  assert.equal(
    lhCard(higher, { performance: 0.75, tbtMs: 60, lcpMs: 1900 }).summary.regressions,
    1,
  );
  // A budgetUnmet route that now fits the budget makes no gap.
  const fits = {
    mode: "enforce",
    budgets: { routeFirstLoadGzBytes: 200 },
    budgetUnmet: { routes: ["/panel"] },
    baseline: { routes: { "/panel": 150 }, fontsBytes: 10, rechartsGzBytes: 50 },
  };
  const b = buildScorecard(
    { ratchets: { ...ratchets, bundle: fits }, local, bundle: bundleArtifact(150) },
    meta,
  );
  assert.equal(
    d6(b)?.metrics.some((m) => m.id.endsWith(".target")),
    false,
  );
});

test("a documented re-baseline may accompany a new exemption; without it the exemption is loosening", () => {
  const base = { mode: "enforce", budgetUnmet: { routes: [] }, baseline: { routes: {} } };
  const withRoute = { ...base, budgetUnmet: { routes: ["/new"] } };
  assert.equal(loosening("bundle", base, withRoute).length, 1);
  const documented = {
    ...withRoute,
    rebaseline: { ciRun: "9", reason: "new route measured in CI" },
  };
  assert.deepEqual(loosening("bundle", base, documented), []);
  const lhBase = { unmetBudgets: {}, baseline: {} };
  const lhNew = { unmetBudgets: { s: { lcpMs: 99999 } }, baseline: {} };
  assert.equal(loosening("lighthouse", lhBase, lhNew).length, 1);
  assert.deepEqual(
    loosening("lighthouse", lhBase, { ...lhNew, rebaseline: { ciRun: "9", reason: "measured" } }),
    [],
  );
  // A raised higher-is-better replacement direction: lowering performance's floor is loosening.
  const perf = (floor: number) => ({ unmetBudgets: { s: { performance: floor } }, baseline: {} });
  assert.equal(loosening("lighthouse", perf(0.8), perf(0.7)).length, 1);
  assert.equal(loosening("lighthouse", perf(0.8), perf(0.9)).length, 0);
});

test("routesBaselinedSince lists only routes that the change newly baselines", () => {
  const baseline = (routes: Record<string, number>) => ({ baseline: { routes } });
  assert.deepEqual(
    routesBaselinedSince(baseline({ "/a": 1, "/b": 2 }), baseline({ "/a": 1, "/b": 2, "/c": 3 })),
    ["/c"],
  );
  assert.deepEqual(routesBaselinedSince(baseline({ "/a": 1 }), baseline({ "/a": 5 })), []);
  assert.deepEqual(routesBaselinedSince(undefined, baseline({ "/a": 1 })), ["/a"]);
  assert.deepEqual(routesBaselinedSince(baseline({ "/a": 1 }), undefined), []);
});
