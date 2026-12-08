// Scorecard: aggregates the ratchet files, repo-local measurements and optional CI artifacts into
// scorecard.json (docs/master-plan/scorecard.md). A value always comes from a command or an artifact;
// an axis without one is a named gap, never a number. Exits 1 on regression against a ratchet.
//
//   node scripts/scorecard.ts [--out scorecard.json] [--coverage coverage-summary.json]
//     [--bundle bundle-report.json] [--lighthouse lighthouse-summary.json]
//     [--allow-missing-routes]   with --base: a route baselined only in this PR may be absent from a develop artifact (named gap)
//     [--mutation stryker-mutation.json] [--flake results.json[,kit-results.json...]]
//     [--alerts alerts.json]   `{ "openHighCritical": <count> }` from the code-scanning alert API
//     [--ci-runs ci-runs.json]   `gh run list --json startedAt,updatedAt` of recent green PR runs
//     [--check-ratchets <base>]   loosening guard only, no measurements
//     [--base origin/develop]   fail when a ratchet is looser than at that base revision
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { measure, readBaseRatchet, resolveBase, type Summary } from "./check-coverage.ts";
import { score as mutationScore } from "./mutation-gate.ts";

export type AxisId = (typeof AXES)[number][0];
type Better = "lower" | "higher";
type Gap = { axis: AxisId; id: string; reason: string; plannedIn: string };
export type Reading = {
  axis: AxisId;
  id: string;
  value: number;
  ratchet: number | null;
  better: Better;
  mode: "enforce" | "warn";
};
type Json = Record<string, unknown>;
export type Ratchets = Record<string, Json>;
export type Inputs = {
  ratchets: Ratchets;
  local: Record<string, number>;
  coverage?: Json;
  bundle?: Json;
  /** Routes baselined by this change but not at the base revision: only these may be absent from the artifact. */
  newBaselineRoutes?: string[];
  lighthouse?: Json;
  mutation?: Json;
  /** Playwright JSON reports (browser and kit suites, every shard). */
  flake?: Json[];
  /** Recent green pull-request CI runs: `{ startedAt, updatedAt }` each. */
  ciRuns?: Json[];
  /** Open high or critical code-scanning alerts: `{ openHighCritical: number }`. */
  alerts?: Json;
};

export const AXES = [
  ["D1", "Architecture"],
  ["D2", "Code quality"],
  ["D3", "Tests"],
  ["D4", "CI/CD"],
  ["D5", "Security and supply chain"],
  ["D6", "Performance"],
  ["D7", "Observability"],
  ["D8", "Docs and DX"],
  ["P1", "Visual design and system"],
  ["P2", "Interaction and motion"],
  ["P3", "Accessibility"],
  ["P4", "Responsive and cross-browser"],
  ["P5", "Theme parity"],
  ["P6", "Consistency and identity"],
  ["O1", "Answer first"],
  ["O2", "Honesty"],
  ["O3", "Plain language"],
  ["O4", "Safe administration"],
  ["O5", "Speed to task"],
] as const;

/** Repo-local measurements: [axis, metric id, ratchet file, ratchet key]. All lower is better. */
export const LOCAL: [AxisId, string, string, string][] = [
  ["D1", "guard.violations", "guard", "violations"],
  ["D2", "types.errors", "types", "errors"],
  ["D2", "lint.suppressions", "lint", "suppressions"],
  ["D8", "docs.missingLinks", "docs", "missingLinks"],
  ["P1", "tokens.violations", "design-system", "tokenViolations"],
  ["P1", "literals.violations", "design-system", "literalViolations"],
  ["P6", "kit.drift", "design-system", "kitDrift"],
];

const judged = "judgement axis: scored by the independent evaluator, no automatic measurement";
const g = (axis: AxisId, id: string, reason: string, plannedIn: string): Gap => ({
  axis,
  id,
  reason,
  plannedIn,
});
/**
 * Named gaps: measurements with no automatic producer yet. Each leaves this list when it lands.
 * Coverage, mutation, bundle, Lighthouse, tokens, literals and the kit lock are measured readings
 * (a missing artifact becomes a `pending` gap at run time), so they are not listed here.
 */
export const GAPS: Gap[] = [
  g("D2", "complexity.max", "biome's complexity ceiling is not read by the scorecard yet", "M4.8"),
  g(
    "D7",
    "observability.checks",
    "SLO targets and synthetic-series tests do not exist (request-id propagation does)",
    "M4.7",
  ),
  g("P2", "states.coverage", "no route state fixtures or motion-duration lint", "M5.9"),
  g("P3", "a11y.axe", "axe-per-route evidence is not an automatic metric yet", "M5.9"),
  g("P4", "visual.diff", "visual baselines cover only the sign-in screen", "M5.9"),
  g("P5", "parity.delta", "no per-theme evidence", "M5.9"),
  g("O1", "evaluator.answer-first", judged, "M5.3"),
  g("O2", "evaluator.honesty", judged, "M5.10"),
  g("O3", "evaluator.plain-language", judged, "M5.10"),
  g("O4", "evaluator.safe-administration", judged, "M5.5"),
  g("O5", "evaluator.speed-to-task", judged, "M5.2"),
];

/** Gap ids that stay gaps because a person or the independent evaluator scores them. */
const isJudgedReason = (reason: string | undefined): boolean => reason === judged;

const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const objectOrEmpty = (v: unknown): Json => (isObject(v) ? v : {});
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const need = (v: unknown, label: string): number => {
  const n = num(v);
  if (n === null) throw new Error(`${label} is missing or not a finite number`);
  return n;
};
const modeOf = (file: Json | undefined): Reading["mode"] =>
  file?.mode === "warn" ? "warn" : "enforce";

/** `{status:"gap", reason, plannedIn}` entries of a ratchet file become named gaps of that axis. */
function ratchetGaps(ratchets: Ratchets): Gap[] {
  const out: Gap[] = [];
  for (const [id, value] of Object.entries(ratchets.security ?? {}))
    if (isObject(value) && value.status === "gap")
      out.push(g("D5", `security.${id}`, String(value.reason), String(value.plannedIn)));
  return out;
}

const PENDING = "CI artifact not supplied to this run";
const pending = (axis: AxisId, id: string, plannedIn: string): Gap =>
  g(axis, id, PENDING, plannedIn);

/** Ratchet value that must exist: a missing or non-numeric limit is an error, never "unmeasured". */
const limit = (file: Json | undefined, key: string, label: string): number =>
  need(file?.[key], `ratchet ${label}`);

const LOWER = new Set(["tbtMs", "lcpMs", "fcpMs", "cls"]);
const HIGHER = new Set(["performance", "accessibility", "bestPractices"]);
/** Direction of a Lighthouse metric; an unknown key is an error, not a guess. */
export const lighthouseBetter = (key: string): Better => {
  if (LOWER.has(key)) return "lower";
  if (HIGHER.has(key)) return "higher";
  throw new Error(`unknown Lighthouse metric "${key}": add it to the direction table`);
};

const reading = (
  axis: AxisId,
  id: string,
  value: unknown,
  ratchet: number,
  better: Better,
  file: Json | undefined,
): Reading => ({ axis, id, value: need(value, id), ratchet, better, mode: modeOf(file) });

function bundleReadings(
  artifact: Json,
  ratchet: Json | undefined,
  newBaselineRoutes: ReadonlySet<string>,
): { readings: Reading[]; gaps: Gap[] } {
  const base = ratchet?.baseline;
  if (!isObject(base) || !isObject(base.routes) || Object.keys(base.routes).length === 0)
    throw new Error(
      "--bundle was supplied but quality/ratchets/bundle.json has no baseline routes",
    );
  if (!Array.isArray(artifact.routes)) throw new Error("bundle artifact has no routes array");
  const sizes = new Map<string, unknown>(
    (artifact.routes as Json[]).map((r) => [String(r.route), r.gzBytes]),
  );
  // The CI gate (check-bundle.ts) allows regressionToleranceBytes over a route baseline; the scorecard
  // judges routes by the same rule so a rebuild that differs by a few bytes is not a regression here.
  const tolerance =
    typeof ratchet?.regressionToleranceBytes === "number" ? ratchet.regressionToleranceBytes : 0;
  const out: Reading[] = [];
  const gaps: Gap[] = [];
  for (const [route, max] of Object.entries(base.routes)) {
    const id = `bundle.route.${route}`;
    if (!sizes.has(route)) {
      if (!newBaselineRoutes.has(route))
        throw new Error(`bundle artifact lacks the baseline route ${route}`);
      need(max, route);
      gaps.push(
        g(
          "D6",
          id,
          `bundle route ${route} not in the artifact (the artifact predates this route); gated on the PR by check-bundle in ci.yml, measured on the next develop run`,
          "M2.8",
        ),
      );
      continue;
    }
    out.push(reading("D6", id, sizes.get(route), need(max, route) + tolerance, "lower", ratchet));
  }
  const fonts = isObject(artifact.fonts) ? artifact.fonts.bytes : undefined;
  const recharts = isObject(artifact.recharts) ? artifact.recharts.gzBytes : undefined;
  out.push(
    reading(
      "D6",
      "bundle.fontsBytes",
      fonts,
      limit(base, "fontsBytes", "bundle.fontsBytes"),
      "lower",
      ratchet,
    ),
    reading(
      "D6",
      "bundle.rechartsGzBytes",
      recharts,
      limit(base, "rechartsGzBytes", "bundle.rechartsGzBytes"),
      "lower",
      ratchet,
    ),
  );
  return { readings: out, gaps };
}

/** Routes declared in budgetUnmet that really are over the budget: loud named gaps, not passes. */
function bundleExemptionGaps(artifact: Json, ratchet: Json | undefined): Gap[] {
  const listed = isObject(ratchet?.budgetUnmet) ? ratchet.budgetUnmet.routes : undefined;
  const budget = num(isObject(ratchet?.budgets) ? ratchet.budgets.routeFirstLoadGzBytes : null);
  if (!Array.isArray(listed) || budget === null || !Array.isArray(artifact.routes)) return [];
  const sizes = new Map<string, unknown>(
    (artifact.routes as Json[]).map((r) => [String(r.route), r.gzBytes]),
  );
  return listed.flatMap((route) => {
    const size = num(sizes.get(String(route)));
    return size !== null && size > budget
      ? [
          g(
            "D6",
            `bundle.route.${String(route)}.target`,
            `UNMET rubric target (owner-gated exemption): ${size} B gz against the ${budget} B budget, gated at its baseline`,
            "M5.7",
          ),
        ]
      : [];
  });
}

function lighthouseMedian(results: Json, name: string): Json | null {
  const entry = results[name];
  return isObject(entry) && isObject(entry.median) ? entry.median : null;
}

function lighthouseTargetGap(
  metric: Reading,
  budget: number | null,
  replacement: number | null,
): Gap | undefined {
  if (replacement === null || budget === null) return;
  const { id, value, better } = metric;
  const missed = better === "lower" ? value > budget : value < budget;
  if (missed)
    return g(
      "D6",
      `${id}.target`,
      `UNMET rubric target (owner-gated exemption): measured ${value} against the ${budget} budget, gated at ${replacement}`,
      "M5.7",
    );
  return undefined;
}

function lighthouseScenarioReadings(
  name: string,
  baseline: unknown,
  results: Json,
  budgets: Json,
  exempt: Json,
  ratchet: Json | undefined,
): { readings: Reading[]; gaps: Gap[] } {
  const median = lighthouseMedian(results, name);
  if (!median || !isObject(baseline)) throw new Error(`lighthouse artifact lacks ${name}`);
  const out: Reading[] = [];
  const gaps: Gap[] = [];
  for (const [key, recorded] of Object.entries(baseline)) {
    const better = lighthouseBetter(key);
    const budget = num(budgets[key]);
    const replacement = num(exempt[key]);
    const limitValue = replacement ?? budget ?? need(recorded, `${name}.${key}`);
    const id = `lighthouse.${name}.${key}`;
    const metric = reading("D6", id, median[key], limitValue, better, ratchet);
    out.push(metric);
    const gap = lighthouseTargetGap(metric, budget, replacement);
    if (gap) gaps.push(gap);
  }
  return { readings: out, gaps };
}

/**
 * Lighthouse medians are gated against the budget of lighthouse.json (the same limit the CI job
 * enforces), not against the recorded baseline: medians move a few percent between identical runs,
 * and the baseline is kept for the loosening guard. A budget the scenario is declared to miss
 * (`unmetBudgets`, owner-gated) is gated at its declared replacement and ALSO reported as a named
 * gap carrying the measured value and the unmet rubric target, so the exemption stays visible.
 */
function lighthouseReadings(
  artifact: Json,
  ratchet: Json | undefined,
): { readings: Reading[]; gaps: Gap[] } {
  const scenarios = ratchet?.baseline;
  if (!isObject(scenarios) || Object.keys(scenarios).length === 0)
    throw new Error(
      "--lighthouse was supplied but quality/ratchets/lighthouse.json has no baseline",
    );
  if (artifact.complete !== true || !isObject(artifact.results))
    throw new Error("lighthouse artifact is incomplete or has no results");
  const { results } = artifact;
  const budgets = objectOrEmpty(ratchet?.budgets);
  const unmet = objectOrEmpty(ratchet?.unmetBudgets);
  const measured = Object.entries(scenarios).map(([name, baseline]) =>
    lighthouseScenarioReadings(
      name,
      baseline,
      results,
      budgets,
      objectOrEmpty(unmet[name]),
      ratchet,
    ),
  );
  return {
    readings: measured.flatMap((scenario) => scenario.readings),
    gaps: measured.flatMap((scenario) => scenario.gaps),
  };
}

function mutationReadings(
  artifact: Json,
  ratchet: Json | undefined,
): { readings: Reading[]; gaps: Gap[] } {
  const files = artifact.files;
  if (!isObject(files)) throw new Error("mutation artifact has no files object");
  const values = Array.isArray(ratchet?.values) ? (ratchet.values as Json[]) : [];
  const globalFloor = need(
    values.find((v) => isObject(v) && v.key === "score")?.value,
    "ratchet mutation.values.score",
  );
  const mutantsOf = (entry: unknown) =>
    isObject(entry) && Array.isArray(entry.mutants) ? (entry.mutants as { status: string }[]) : [];
  const overall = mutationScore(Object.values(files).flatMap(mutantsOf));
  if (overall === undefined) throw new Error("mutation artifact has no countable mutants");
  const out = [reading("D3", "mutation.score", overall, globalFloor, "higher", ratchet)];
  const gaps: Gap[] = [];
  for (const [file, floor] of Object.entries(isObject(ratchet?.files) ? ratchet.files : {})) {
    const value = files[file] === undefined ? undefined : mutationScore(mutantsOf(files[file]));
    // A baselined file absent from the report means a stale report or a scope change: a named gap.
    if (value === undefined)
      gaps.push(
        g(
          "D3",
          `mutation.file.${file}`,
          "not in the supplied mutation report (stale report?)",
          "M6.3",
        ),
      );
    else
      out.push(reading("D3", `mutation.file.${file}`, value, need(floor, file), "higher", ratchet));
  }
  return { readings: out, gaps };
}

type PlaywrightTest = { status?: string; results?: unknown[] };
function collectTests(node: unknown, out: PlaywrightTest[]): void {
  if (!isObject(node)) return;
  for (const spec of Array.isArray(node.specs) ? node.specs : [])
    if (isObject(spec) && Array.isArray(spec.tests)) out.push(...(spec.tests as PlaywrightTest[]));
  for (const child of Array.isArray(node.suites) ? node.suites : []) collectTests(child, out);
}

/**
 * Flaky tests in Playwright JSON reports: a test whose first attempt failed and a retry passed
 * (`status: "flaky"`; the report keeps every attempt). A report without tests is not evidence.
 */
export function flakeCount(reports: Json[]): { flaky: number; tests: number } {
  const tests: PlaywrightTest[] = [];
  for (const report of reports) collectTests(report, tests);
  const ran = tests.filter((t) => t.status !== "skipped");
  if (ran.length === 0) throw new Error("the Playwright reports contain no executed tests");
  return { flaky: ran.filter((t) => t.status === "flaky").length, tests: ran.length };
}

/** Nearest-rank percentile of an ascending list. */
const percentile = (sorted: number[], p: number): number =>
  sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] as number;

/** Wall-clock minutes per run (`updatedAt - startedAt`); a run without valid timestamps is rejected. */
export function ciDurations(runs: Json[]): { p50: number; p95: number; samples: number } {
  const minutes = runs
    .map((run) => {
      const start = Date.parse(String(run.startedAt));
      const end = Date.parse(String(run.updatedAt));
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
        throw new Error("a CI run has no valid startedAt/updatedAt");
      return (end - start) / 60_000;
    })
    .sort((a, b) => a - b);
  if (minutes.length === 0) throw new Error("no CI runs supplied");
  const round = (v: number) => Number(v.toFixed(1));
  return {
    p50: round(percentile(minutes, 0.5)),
    p95: round(percentile(minutes, 0.95)),
    samples: minutes.length,
  };
}

export function readings(input: Inputs): { readings: Reading[]; gaps: Gap[] } {
  const { ratchets, local } = input;
  const out: Reading[] = [];
  const gaps = [...GAPS, ...ratchetGaps(ratchets)];
  for (const [axis, id, file, key] of LOCAL)
    out.push(
      reading(
        axis,
        id,
        local[id],
        limit(ratchets[file], key, `${file}.${key}`),
        "lower",
        ratchets[file],
      ),
    );

  if (input.coverage) {
    const m = measure(input.coverage as Summary, `${process.cwd()}/`);
    for (const key of ["branchRepo", "branchAuth", "linesStore"] as const)
      out.push(
        reading(
          "D3",
          `coverage.${key}`,
          m[key],
          limit(ratchets.coverage, key, `coverage.${key}`),
          "higher",
          ratchets.coverage,
        ),
      );
  } else gaps.push(pending("D3", "coverage", "M2.1"));

  if (input.bundle) {
    const b = bundleReadings(input.bundle, ratchets.bundle, new Set(input.newBaselineRoutes ?? []));
    out.push(...b.readings);
    gaps.push(...b.gaps, ...bundleExemptionGaps(input.bundle, ratchets.bundle));
  } else gaps.push(pending("D6", "bundle", "M2.8"));
  if (input.lighthouse) {
    const l = lighthouseReadings(input.lighthouse, ratchets.lighthouse);
    out.push(...l.readings);
    gaps.push(...l.gaps);
  } else gaps.push(pending("D6", "lighthouse", "M2.8"));
  if (input.mutation) {
    const m = mutationReadings(input.mutation, ratchets.mutation);
    out.push(...m.readings);
    gaps.push(...m.gaps);
  } else gaps.push(pending("D3", "mutation", "M6.3"));
  if (input.flake)
    out.push(
      reading(
        "D3",
        "flake.count",
        flakeCount(input.flake).flaky,
        limit(ratchets.flake, "count", "flake.count"),
        "lower",
        ratchets.flake,
      ),
    );
  else gaps.push(pending("D3", "flake.count", "M2.5"));
  const alertLimit = ratchets.security?.openHighCritical;
  if (input.alerts && isObject(alertLimit))
    out.push(
      reading(
        "D5",
        "security.openHighCritical",
        input.alerts.openHighCritical,
        limit(alertLimit, "limit", "security.openHighCritical.limit"),
        "lower",
        ratchets.security,
      ),
    );
  else if (!isObject(alertLimit) || alertLimit.status !== "gap")
    gaps.push(pending("D5", "security.openHighCritical", "M1.7"));
  if (input.ciRuns) {
    const file = ratchets["ci-duration"];
    const d = ciDurations(input.ciRuns);
    const minSamples = need(file?.minSamples, "ratchet ci-duration.minSamples");
    if (d.samples < minSamples)
      gaps.push(
        g("D4", "ci-duration", `only ${d.samples} CI runs supplied, ${minSamples} needed`, "M6.3"),
      );
    else
      out.push(
        reading(
          "D4",
          "ci-duration.p50",
          d.p50,
          limit(file, "p50Minutes", "ci-duration.p50Minutes"),
          "lower",
          file,
        ),
        reading(
          "D4",
          "ci-duration.p95",
          d.p95,
          limit(file, "p95Minutes", "ci-duration.p95Minutes"),
          "lower",
          file,
        ),
      );
  } else gaps.push(pending("D4", "ci-duration", "M6.3"));
  return { readings: out, gaps };
}

const status = (r: Reading) => {
  if (r.ratchet === null) return "measured";
  const worse = r.better === "lower" ? r.value > r.ratchet : r.value < r.ratchet;
  return worse ? (r.mode === "warn" ? "warn" : "fail") : "pass";
};

export function buildScorecard(input: Inputs, meta: { commit: string | null; now: Date }) {
  const { readings: rs, gaps } = readings(input);
  const axes: Json = {};
  let regressions = 0;
  let warnings = 0;
  for (const [id, name] of AXES) {
    const metrics = [
      ...rs
        .filter((r) => r.axis === id)
        .map((r) => ({
          id: r.id,
          status: status(r),
          value: r.value,
          ratchet: r.ratchet,
          better: r.better,
        })),
      ...gaps
        .filter((x) => x.axis === id)
        .map((x) => ({ id: x.id, status: "gap", reason: x.reason, plannedIn: x.plannedIn })),
    ];
    const has = (s: string) => metrics.some((m) => m.status === s);
    regressions += metrics.filter((m) => m.status === "fail").length;
    warnings += metrics.filter((m) => m.status === "warn").length;
    const axisStatus = has("fail")
      ? "fail"
      : has("warn")
        ? "warn"
        : metrics.every((m) => m.status === "gap")
          ? "gap"
          : // An axis with any named gap is never an unqualified pass: it is measured in part.
            has("gap")
            ? "partial"
            : "pass";
    axes[id] = { name, status: axisStatus, metrics };
  }
  return {
    schemaVersion: 1,
    generatedAt: meta.now.toISOString(),
    commit: meta.commit,
    axes,
    summary: { regressions, warnings, gaps: gaps.length, measured: rs.length },
  };
}

function validateReference(ref: string, value: unknown, at: string, root: Json): string[] {
  const target = ref
    .replace("#/", "")
    .split("/")
    .reduce<unknown>((n, k) => (n as Json)?.[k], root);
  return isObject(target) ? validate(target, value, at, root) : [`${at}: unresolved ${ref}`];
}

function schemaTypeError(type: unknown, value: unknown, at: string): string | undefined {
  const actual = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  const ok = (t: string) => t === actual || (t === "integer" && Number.isInteger(value));
  const types = type ? [type as string].flat() : [];
  if (types.length && !types.some(ok)) return `${at}: expected ${types.join("|")}, got ${actual}`;
  return undefined;
}

function schemaValueErrors(schema: Json, value: unknown, at: string, root: Json): string[] {
  const errors: string[] = [];
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) errors.push(`${at}: not in enum`);
  if ("const" in schema && schema.const !== value)
    errors.push(`${at}: must be ${String(schema.const)}`);
  if (Array.isArray(schema.oneOf)) {
    const hits = schema.oneOf.filter(
      (s) => validate(s as Json, value, at, root).length === 0,
    ).length;
    if (hits !== 1) errors.push(`${at}: matches ${hits} of oneOf, expected 1`);
  }
  return errors;
}

function validateProperties(schema: Json, value: Json, at: string, root: Json): string[] {
  const errors: string[] = [];
  const props = objectOrEmpty(schema.properties);
  for (const key of (schema.required as string[] | undefined) ?? [])
    if (!(key in value)) errors.push(`${at}.${key}: required`);
  for (const [key, sub] of Object.entries(props))
    if (key in value) errors.push(...validate(sub as Json, value[key], `${at}.${key}`, root));
  if (schema.additionalProperties !== false) return errors;
  return errors.concat(
    Object.keys(value)
      .filter((key) => !(key in props))
      .map((key) => `${at}.${key}: not allowed`),
  );
}

/** Minimal JSON Schema subset ($ref, type, enum, const, required, properties, items, oneOf, additionalProperties). */
export function validate(schema: Json, value: unknown, at = "$", root: Json = schema): string[] {
  if (typeof schema.$ref === "string") return validateReference(schema.$ref, value, at, root);
  const typeError = schemaTypeError(schema.type, value, at);
  if (typeError) return [typeError];
  const errors = schemaValueErrors(schema, value, at, root);
  if (isObject(value)) return errors.concat(validateProperties(schema, value, at, root));
  if (Array.isArray(value) && isObject(schema.items))
    for (const [i, item] of value.entries())
      errors.push(...validate(schema.items as Json, item, `${at}[${i}]`, root));
  if (
    typeof value === "string" &&
    typeof schema.pattern === "string" &&
    !new RegExp(schema.pattern).test(value)
  )
    errors.push(`${at}: does not match ${schema.pattern}`);
  return errors;
}

export function loadRatchets(dir: string): Ratchets {
  const out: Ratchets = {};
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")))
    out[file.slice(0, -5)] = JSON.parse(readFileSync(path.join(dir, file), "utf8")) as Json;
  return out;
}

const SUPPRESSION = /^\s*(?:\/\/|\{?\/\*)\s*biome-ignore\b/;
export function countSuppressions(root: string): number {
  let count = 0;
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:[cm]?[jt]sx?)$/.test(entry.name))
        count += readFileSync(full, "utf8")
          .split("\n")
          .filter((l) => SUPPRESSION.test(l)).length;
    }
  };
  for (const dir of ["src", "tests", "scripts"]) walk(path.join(root, dir));
  return count;
}

export type Run = { status: number | null; error?: Error | undefined; out: string };
export type Runner = (args: string[]) => Run;
export const run: Runner = (args) => {
  const r = spawnSync(process.execPath, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, error: r.error, out: `${r.stdout}\n${r.stderr}` };
};

/** A command that crashed, was killed, or failed without a countable finding is an error, not 0. */
function counted(r: Run, count: number | null, label: string): number {
  if (r.error) throw new Error(`${label} could not run: ${r.error.message}`);
  if (r.status === null) throw new Error(`${label} was killed or did not exit`);
  if (count === null) throw new Error(`could not read ${label} from the command output`);
  if (r.status !== 0 && count === 0)
    throw new Error(`${label} exited ${r.status} but reported no findings`);
  return count;
}
const grab = (r: Run, re: RegExp) => {
  const m = re.exec(r.out);
  return m ? Number(m[1]) : null;
};

/** Count from a gate's output; status 0 with the "ok" sentence is zero, anything else must be countable. */
function gateCount(r: Run, count: RegExp, ok: RegExp, label: string): number {
  if (r.error) throw new Error(`${label} could not run: ${r.error.message}`);
  if (r.status === null) throw new Error(`${label} was killed or did not exit`);
  if (r.status === 0 && ok.test(r.out)) return 0;
  return counted(r, grab(r, count), label);
}

/** `sync-kit --check` prints one line per drift and a trailing hint; exit 0 means no drift. */
function kitDrift(r: Run): number {
  if (r.error) throw new Error(`kit lock check could not run: ${r.error.message}`);
  if (r.status === null) throw new Error("kit lock check was killed or did not exit");
  if (r.status === 0) return 0;
  const lines = r.out.split("\n").filter((l) => l.trim() && !l.startsWith("run `"));
  if (lines.length === 0) throw new Error(`kit lock check exited ${r.status} with no findings`);
  return lines.length;
}

export function measureLocal(root: string, runner: Runner = run): Record<string, number> {
  const guard = runner(["scripts/check-boundaries.ts"]);
  const docs = runner(["scripts/check-docs.ts"]);
  const tsc = runner(["node_modules/typescript/bin/tsc", "--noEmit"]);
  const tokens = runner(["scripts/check-tokens.ts"]);
  const literals = runner(["scripts/check-literals.ts"]);
  const kit = runner(["scripts/sync-kit.ts", "--check"]);
  return {
    "tokens.violations": gateCount(tokens, /(\d+) token violation/, /token contract ok/, "tokens"),
    "literals.violations": gateCount(literals, /(\d+) literal/, /no literals/, "literals"),
    "kit.drift": kitDrift(kit),
    "guard.violations": counted(guard, grab(guard, /(\d+) violations/), "guard"),
    "docs.missingLinks": counted(docs, grab(docs, /(\d+) missing/), "docs:check"),
    "types.errors": counted(tsc, (tsc.out.match(/error TS\d+/g) ?? []).length, "tsc"),
    "lint.suppressions": countSuppressions(root),
  };
}

const VALUE_FLAGS = [
  "--out",
  "--coverage",
  "--bundle",
  "--lighthouse",
  "--mutation",
  "--flake",
  "--ci-runs",
  "--alerts",
  "--base",
  "--check-ratchets",
];
/** Routes baselined in the current bundle ratchet but not at the base revision (new routes only). */
export function routesBaselinedSince(base: unknown, current: unknown): string[] {
  const routes = (r: unknown): string[] => {
    const baseline = isObject(r) ? r.baseline : undefined;
    return isObject(baseline) && isObject(baseline.routes) ? Object.keys(baseline.routes) : [];
  };
  const before = new Set(routes(base));
  return routes(current).filter((route) => !before.has(route));
}

/** Value flags require a value that does not start with `--`. Unknown flags throw. */
export function parseFlags(args: string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const name = args[i] ?? "";
    if (name === "--allow-missing-routes") {
      flags[name] = "true";
      continue;
    }
    const value = args[i + 1];
    if (!VALUE_FLAGS.includes(name)) throw new Error(`unknown argument ${name}`);
    if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value`);
    flags[name] = value;
    i++;
  }
  return flags;
}

/**
 * Renamed paths between the base revision and HEAD, from `git diff --name-status -M`. A per-file
 * ratchet follows its file to the new path, so a move keeps its floor instead of reading as a
 * deleted entry.
 */
export function parseRenames(nameStatus: string): Map<string, string> {
  const renames = new Map<string, string>();
  for (const line of nameStatus.split("\n")) {
    const [status, from, to] = line.split("\t");
    if (status?.startsWith("R") && from && to) renames.set(from, to);
  }
  return renames;
}

/**
 * A bundle or Lighthouse baseline may be re-recorded from CI, never from a local run: the file then
 * carries `rebaseline: { ciRun, reason }` with a numeric GitHub run id that differs from the one at
 * the base. Even then no single baseline value may rise more than REBASELINE_SLACK.
 */
export const REBASELINE_SLACK = 0.05;
export function rebaselined(base: Json, current: Json): boolean {
  const run = (file: Json) =>
    isObject(file.rebaseline) &&
    typeof file.rebaseline.ciRun === "string" &&
    /^\d+$/.test(file.rebaseline.ciRun)
      ? file.rebaseline.ciRun
      : undefined;
  const reason = isObject(current.rebaseline) ? current.rebaseline.reason : undefined;
  return (
    run(current) !== undefined &&
    run(current) !== run(base) &&
    typeof reason === "string" &&
    reason.length > 0
  );
}

function isLooser(base: number, current: unknown, better: Better, slack: number): boolean {
  if (typeof current !== "number") return true;
  return better === "lower" ? current > base * (1 + slack) : current < base * (1 - slack);
}

type CompareRatchet = (
  base: unknown,
  current: unknown,
  at: string,
  key: string,
  better: Better,
  slack?: number,
) => void;

function walkRatchet(
  name: string,
  out: string[],
  base: unknown,
  current: unknown,
  at: string,
  key: string,
  better: Better,
  slack = 0,
): void {
  if (isObject(base)) {
    const currentEntries = isObject(current) ? current : undefined;
    for (const [k, v] of Object.entries(base))
      walkRatchet(name, out, v, currentEntries?.[k], `${at}.${k}`, k, better, slack);
    return;
  }
  if (typeof base !== "number") return;
  const direction = name === "lighthouse" ? lighthouseBetter(key) : better;
  if (!isLooser(base, current, direction, slack)) return;
  const allowance = slack ? ` by more than ${slack * 100}%` : "";
  out.push(
    `${name}.${at}: ${String(current)} is looser than ${base}${allowance} at the base revision`,
  );
}

function warnWindowLoosening(name: string, base: Json, current: Json): string[] {
  // Switching an enforced file to warn, restarting or lengthening the warn window silences regressions.
  if (modeOf(current) !== "warn") return [];
  const out: string[] = [];
  if (modeOf(base) === "enforce")
    out.push(`${name}.mode: "warn" is looser than "enforce" at the base revision`);
  if (typeof base.warnSince === "string" && current.warnSince !== base.warnSince)
    out.push(`${name}.warnSince: ${String(current.warnSince)} differs from ${base.warnSince}`);
  if (
    typeof base.enforceAfterDays === "number" &&
    !(
      typeof current.enforceAfterDays === "number" &&
      current.enforceAfterDays <= base.enforceAfterDays
    )
  )
    out.push(
      `${name}.enforceAfterDays: ${String(current.enforceAfterDays)} is looser than ${base.enforceAfterDays}`,
    );
  return out;
}

function compareEntries(
  base: unknown,
  current: unknown,
  at: string,
  compare: CompareRatchet,
  slack = 0,
): void {
  if (!isObject(base)) return;
  const currentEntries = isObject(current) ? current : undefined;
  for (const [key, value] of Object.entries(base))
    compare(value, currentEntries?.[key], `${at}.${key}`, key, "lower", slack);
}

function mutationScoreValue(values: unknown): unknown {
  const entry = Array.isArray(values)
    ? values.find((value: unknown) => isObject(value) && value.key === "score")
    : undefined;
  return isObject(entry) ? entry.value : undefined;
}

function compareMutation(
  base: Json,
  current: Json,
  renames: ReadonlyMap<string, string>,
  compare: CompareRatchet,
): void {
  compare(
    mutationScoreValue(base.values),
    mutationScoreValue(current.values),
    "values.score",
    "score",
    "higher",
  );
  // Two base floors landing on one path keep the stricter one.
  const files: Json = {};
  for (const [key, value] of Object.entries(objectOrEmpty(base.files))) {
    const to = renames.get(key) ?? key;
    const seen = files[to];
    files[to] =
      typeof seen === "number" && typeof value === "number" ? Math.max(seen, value) : value;
  }
  compare(files, current.files, "files", "files", "higher");
}

function bundleExemptionRoutes(file: Json): readonly unknown[] {
  return isObject(file.budgetUnmet) && Array.isArray(file.budgetUnmet.routes)
    ? file.budgetUnmet.routes
    : [];
}

function compareBundleExemptions(
  base: Json,
  current: Json,
  compare: CompareRatchet,
  out: string[],
): void {
  const before = bundleExemptionRoutes(base);
  for (const route of bundleExemptionRoutes(current))
    if (!before.includes(route))
      out.push(`bundle.budgetUnmet.routes: ${String(route)} is a new exemption from the budget`);
  compare(
    typeof base.regressionToleranceBytes === "number" ? base.regressionToleranceBytes : 0,
    typeof current.regressionToleranceBytes === "number" ? current.regressionToleranceBytes : 0,
    "regressionToleranceBytes",
    "regressionToleranceBytes",
    "lower",
  );
}

function compareLighthouseExemptions(
  base: Json,
  current: Json,
  compare: CompareRatchet,
  out: string[],
): void {
  if (!isObject(current.unmetBudgets)) return;
  const before = objectOrEmpty(base.unmetBudgets);
  for (const [scenario, metrics] of Object.entries(current.unmetBudgets)) {
    if (!isObject(metrics)) continue;
    compareLighthouseScenarioExemptions(
      scenario,
      objectOrEmpty(before[scenario]),
      metrics,
      compare,
      out,
    );
  }
}

function compareLighthouseScenarioExemptions(
  scenario: string,
  base: Json,
  current: Json,
  compare: CompareRatchet,
  out: string[],
): void {
  for (const [metric, value] of Object.entries(current)) {
    const old = base[metric];
    const at = `unmetBudgets.${scenario}.${metric}`;
    if (typeof value !== "number" || typeof old !== "number")
      out.push(`lighthouse.${at}: is a new exemption from the budget`);
    else compare(old, value, at, metric, "lower");
  }
}

function comparePerformance(
  name: "bundle" | "lighthouse",
  base: Json,
  current: Json,
  compare: CompareRatchet,
  out: string[],
): void {
  // A documented CI re-baseline also permits exemptions and tolerance changes.
  const hasRebaseline = rebaselined(base, current);
  compareEntries(
    base.baseline,
    current.baseline,
    "baseline",
    compare,
    hasRebaseline ? REBASELINE_SLACK : 0,
  );
  if (hasRebaseline) return;
  if (name === "bundle") compareBundleExemptions(base, current, compare, out);
  else compareLighthouseExemptions(base, current, compare, out);
}

function compareKeys(
  keys: string[],
  base: Json,
  current: Json,
  better: Better,
  compare: CompareRatchet,
): void {
  for (const key of keys) compare(base[key], current[key], key, key, better);
}

function alertLimit(file: Json): unknown {
  return isObject(file.openHighCritical) ? file.openHighCritical.limit : undefined;
}

/** Ratchets that got looser than at the base revision; a file new at the base is not compared. */
export function loosening(
  name: string,
  base: Json,
  current: Json,
  renames: ReadonlyMap<string, string> = new Map(),
): string[] {
  const out = warnWindowLoosening(name, base, current);
  const compare: CompareRatchet = walkRatchet.bind(undefined, name, out);
  compareEntries(base.budgets, current.budgets, "budgets", compare);
  switch (name) {
    case "coverage":
      compareKeys(Object.keys(base), base, current, "higher", compare);
      break;
    case "mutation":
      compareMutation(base, current, renames, compare);
      break;
    case "bundle":
    case "lighthouse":
      comparePerformance(name, base, current, compare, out);
      break;
    case "flake":
      compareKeys(["count"], base, current, "lower", compare);
      break;
    case "ci-duration":
      compareKeys(["p50Minutes", "p95Minutes"], base, current, "lower", compare);
      break;
    case "security":
      compare(alertLimit(base), alertLimit(current), "openHighCritical.limit", "limit", "lower");
      break;
    default:
      compareKeys(
        LOCAL.filter(([, , file]) => file === name).map(([, , , key]) => key),
        base,
        current,
        "lower",
        compare,
      );
  }
  return out;
}

/** Ratchet files listed at the base revision (`git ls-tree --name-only`) that HEAD no longer has. */
export function deletedRatchets(lsTree: string, current: string[]): string[] {
  return lsTree
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.endsWith(".json"))
    .filter((line) => !current.includes(path.basename(line, ".json")));
}

/** Compares every ratchet file with its state at `baseRef`; sets a failing exit code on loosening. */
export function checkLoosening(baseRef: string, ratchets: Ratchets): void {
  const rev = resolveBase(baseRef);
  const listed = spawnSync("git", ["ls-tree", "--name-only", rev, "quality/ratchets/"], {
    encoding: "utf8",
  });
  if (listed.status !== 0) throw new Error(`cannot list quality/ratchets at ${rev}`);
  for (const file of deletedRatchets(listed.stdout, Object.keys(ratchets))) {
    console.error(`Scorecard: ratchet loosened: ${file} exists at the base revision only`);
    process.exitCode = 1;
  }
  const diff = spawnSync("git", ["diff", "--name-status", "-M", rev, "HEAD"], {
    encoding: "utf8",
  });
  if (diff.status !== 0) throw new Error(`cannot list renames since ${rev}`);
  const renames = parseRenames(diff.stdout);
  for (const [name, current] of Object.entries(ratchets)) {
    const base = readBaseRatchet(rev, `quality/ratchets/${name}.json`);
    if (isObject(base))
      for (const line of loosening(name, base, current, renames)) {
        console.error(`Scorecard: ratchet loosened: ${line}`);
        process.exitCode = 1;
      }
  }
}

if (import.meta.main) {
  try {
    const flags = parseFlags(process.argv.slice(2));
    const root = process.cwd();
    if (flags["--check-ratchets"]) {
      // Loosening guard only (no measurements): cheap enough for the required static job.
      checkLoosening(flags["--check-ratchets"], loadRatchets(path.join(root, "quality/ratchets")));
      if (!process.exitCode)
        console.log("Scorecard: no ratchet is looser than at the base revision.");
      process.exit(process.exitCode ?? 0);
    }
    const read = (name: string): Json | undefined => {
      const file = flags[name];
      return file ? (JSON.parse(readFileSync(file, "utf8")) as Json) : undefined;
    };
    const input: Inputs = {
      ratchets: loadRatchets(path.join(root, "quality/ratchets")),
      local: measureLocal(root),
    };
    if (flags["--allow-missing-routes"] === "true") {
      if (!flags["--base"]) throw new Error("--allow-missing-routes needs --base");
      input.newBaselineRoutes = routesBaselinedSince(
        readBaseRatchet(flags["--base"], "quality/ratchets/bundle.json"),
        input.ratchets.bundle,
      );
    }
    for (const key of ["coverage", "bundle", "lighthouse", "mutation"] as const) {
      const value = read(`--${key}`);
      if (value) input[key] = value;
    }
    if (flags["--flake"])
      input.flake = flags["--flake"]
        .split(",")
        .filter(Boolean)
        .map((file) => JSON.parse(readFileSync(file, "utf8")) as Json);
    const alerts = read("--alerts");
    if (alerts) input.alerts = alerts;
    const ciRuns = read("--ci-runs");
    if (ciRuns) input.ciRuns = ciRuns as unknown as Json[];
    const commit =
      process.env.GITHUB_SHA ??
      spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
    const card = buildScorecard(input, { commit: commit || null, now: new Date() });
    const schema = JSON.parse(readFileSync("quality/scorecard.schema.json", "utf8")) as Json;
    const problems = validate(schema, card);
    if (problems.length)
      throw new Error(`scorecard does not match its schema: ${problems.join("; ")}`);
    writeFileSync(flags["--out"] ?? "scorecard.json", `${JSON.stringify(card, null, 2)}\n`);
    for (const [id, axis] of Object.entries(card.axes as Record<string, { status: string }>))
      console.log(`${id} ${axis.status}`);
    for (const [id, axis] of Object.entries(
      card.axes as Record<string, { metrics: { id: string; status: string; reason?: string }[] }>,
    ))
      for (const m of axis.metrics)
        if (m.status === "gap")
          console.log(
            `  gap ${id} ${m.id}: ${m.reason}${m.reason === PENDING ? " (automatable: supply the artifact)" : isJudgedReason(m.reason) ? " (judged)" : ""}`,
          );
    if (input.flake) {
      const f = flakeCount(input.flake);
      console.log(`Flaky tests: ${f.flaky} of ${f.tests} executed (passed only on retry).`);
    }
    const s = card.summary;
    console.log(
      `Scorecard: ${s.measured} measured, ${s.gaps} named gaps, ${s.warnings} warnings, ${s.regressions} regressions.`,
    );
    if (s.regressions) process.exitCode = 1;
    if (flags["--base"]) checkLoosening(flags["--base"], input.ratchets);
  } catch (error) {
    console.error(`Scorecard: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}
