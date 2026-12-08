/**
 * Evidence pack for an independent re-scorer (docs/master-plan/rubrics.md), per rubric axis, so the
 * final report's per-axis table is produced from artifacts rather than from memory.
 *
 *   node scripts/rescore-pack.ts --scorecard <scorecard.json> [--prs <merged-prs.json>]
 *                                [--out <pack.md>] [--json <pack.json>]
 *
 * - `--scorecard`: the scorecard.json artifact (quality-nightly). Its commit and timestamp head the
 *   pack; every metric is listed per axis with its ratchet and status; every gap is listed with its
 *   reason, planned milestone and an owner-gate flag.
 * - ratchets: quality/ratchets/*.json are read from the working tree: mode, numeric values, and the
 *   CI run ids cited in their comments (`$comment`, `source`, `rebaseline`).
 * - `--prs`: output of `gh pr list --state merged --json number,title,mergedAt,url --limit 300`.
 *   PRs are matched to axes by keywords in the title (heuristic: a PR can appear on several axes).
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

type Json = Record<string, unknown>;
export type Metric = {
  id: string;
  status: string;
  value?: number;
  ratchet?: number | null;
  better?: string;
  reason?: string;
  plannedIn?: string;
};
export type AxisPack = {
  id: string;
  name: string;
  status: string;
  metrics: Metric[];
  gaps: (Metric & { ownerGated: boolean })[];
  ratchets: string[];
  prs: Pr[];
};
export type Pr = { number: number; title: string; mergedAt?: string; url?: string };
export type RatchetSummary = {
  file: string;
  mode: string | null;
  numbers: Record<string, number>;
  runIds: string[];
};
export type Pack = {
  commit: string | null;
  generatedAt: string;
  scorecardSha256: string;
  axes: AxisPack[];
  ratchets: RatchetSummary[];
};

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Metric id prefixes that name a ratchet file other than their own prefix. */
const RATCHET_ALIASES: Record<string, string> = {
  tokens: "design-system",
  literals: "design-system",
  "kit-lock": "design-system",
  alerts: "security",
};

/** Heuristic title keywords per axis (case-insensitive). */
const AXIS_KEYWORDS: Record<string, RegExp> = {
  D1: /boundar|architecture|authz|composition|guard/i,
  D2: /lint|complexity|knip|types?\b|refactor/i,
  D3: /test|coverage|mutation|flake|property|fuzz/i,
  D4: /\bci\b|workflow|shard|gate|dependabot|node|runner/i,
  D5: /secur|zizmor|attest|sbom|provenance|csp|redact|secret|supply/i,
  D6: /perf|bundle|lighthouse|budget/i,
  D7: /\blogs?\b|request-id|health|observab|slo|metrics/i,
  D8: /docs?\b|adr|readme|skills?|changelog/i,
  P1: /token|design-system|kit\b|style|theme-color/i,
  P2: /motion|loading|empty state|skeleton|states?\b/i,
  P3: /a11y|accessib|axe|aria|contrast|keyboard/i,
  P4: /responsive|viewport|webkit|firefox|overflow|visual|mobile/i,
  P5: /theme|dark/i,
  P6: /primitive|consisten|identity|polish/i,
  O1: /answer|summary|resumen/i,
  O2: /honest|no disponible|synthetic|withheld/i,
  O3: /copy|spanish|plain|voseo/i,
  O4: /access|invit|role|admin|session/i,
  O5: /speed|route|navigation|shortcut/i,
};

/** CI run ids (10 to 12 digits) cited in free text. */
export function runIds(text: string): string[] {
  return [...new Set(text.match(/\b\d{10,12}\b/g) ?? [])];
}

function citedText(ratchet: Json): string {
  const parts = [ratchet.$comment, ratchet.source, ratchet.rebaseline];
  return parts
    .map((part) => (typeof part === "string" ? part : JSON.stringify(part ?? "")))
    .join(" ");
}

function numbersOf(ratchet: Json): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(ratchet))
    if (typeof value === "number") out[key] = value;
  if (Array.isArray(ratchet.values))
    for (const entry of ratchet.values)
      if (isObject(entry) && typeof entry.key === "string" && typeof entry.value === "number")
        out[entry.key] = entry.value;
  return out;
}

export function ratchetSummary(file: string, ratchet: Json): RatchetSummary {
  return {
    file,
    mode: typeof ratchet.mode === "string" ? ratchet.mode : null,
    numbers: numbersOf(ratchet),
    runIds: runIds(citedText(ratchet)),
  };
}

/** The ratchet file a metric id belongs to, or null when none matches. */
export function ratchetFor(metricId: string, files: readonly string[]): string | null {
  const prefix = metricId.split(".")[0] ?? metricId;
  const name = RATCHET_ALIASES[prefix] ?? prefix;
  return files.includes(name) ? name : null;
}

const OWNER_GATE = /owner|gated/i;

function toMetric(raw: unknown): Metric | null {
  if (!isObject(raw) || typeof raw.id !== "string" || typeof raw.status !== "string") return null;
  return raw as Metric;
}

export function matchPrs(axis: string, prs: readonly Pr[]): Pr[] {
  const keywords = AXIS_KEYWORDS[axis];
  return keywords ? prs.filter((pr) => keywords.test(pr.title)) : [];
}

function axisPack(
  id: string,
  raw: Json,
  ratchetFiles: readonly string[],
  prs: readonly Pr[],
): AxisPack {
  const metrics = (Array.isArray(raw.metrics) ? raw.metrics : [])
    .map(toMetric)
    .filter((metric): metric is Metric => metric !== null);
  const gaps = metrics
    .filter((metric) => metric.status === "gap")
    .map((metric) => ({ ...metric, ownerGated: OWNER_GATE.test(metric.reason ?? "") }));
  const used = metrics.map((metric) => ratchetFor(metric.id, ratchetFiles));
  return {
    id,
    name: typeof raw.name === "string" ? raw.name : id,
    status: typeof raw.status === "string" ? raw.status : "unknown",
    metrics,
    gaps,
    ratchets: [...new Set(used.filter((file): file is string => file !== null))].sort(),
    prs: matchPrs(id, prs),
  };
}

export type PackInputs = {
  scorecardText: string;
  ratchets: Record<string, Json>;
  prs?: readonly Pr[];
};

export function buildPack(input: PackInputs): Pack {
  const scorecard: unknown = JSON.parse(input.scorecardText);
  if (!isObject(scorecard) || !isObject(scorecard.axes))
    throw new Error("scorecard.json has no axes object");
  const files = Object.keys(input.ratchets).sort();
  const axes = Object.entries(scorecard.axes).map(([id, raw]) =>
    axisPack(id, isObject(raw) ? raw : {}, files, input.prs ?? []),
  );
  return {
    commit: typeof scorecard.commit === "string" ? scorecard.commit : null,
    generatedAt: String(scorecard.generatedAt ?? ""),
    scorecardSha256: createHash("sha256").update(input.scorecardText).digest("hex"),
    axes,
    ratchets: files.map((file) => ratchetSummary(file, input.ratchets[file] ?? {})),
  };
}

const cell = (value: unknown) => String(value ?? "").replaceAll("|", "\\|");

function metricLine(metric: Metric): string {
  if (metric.status === "gap")
    return `- gap \`${metric.id}\`: ${metric.reason} (${metric.plannedIn})`;
  return `- \`${metric.id}\` ${metric.status}: ${metric.value} (ratchet ${metric.ratchet ?? "none"}, ${metric.better} is better)`;
}

function axisSection(axis: AxisPack): string[] {
  const lines = [`### ${axis.id} ${axis.name}: ${axis.status}`, ""];
  lines.push(...axis.metrics.map(metricLine));
  const gated = axis.gaps.filter((gap) => gap.ownerGated).length;
  lines.push(
    "",
    `Ratchet files: ${axis.ratchets.join(", ") || "none"}. Open gaps: ${axis.gaps.length} (${gated} owner-gated).`,
  );
  if (axis.prs.length > 0) {
    lines.push("", "Merged PRs matched by title keywords (heuristic):");
    lines.push(
      ...axis.prs.map((pr) => `- #${pr.number} ${pr.title}${pr.url ? ` (${pr.url})` : ""}`),
    );
  }
  return [...lines, ""];
}

export function renderPack(pack: Pack): string {
  const lines = [
    "# Re-score evidence pack",
    "",
    `Commit: ${pack.commit ?? "unknown"}. Scorecard generated: ${pack.generatedAt}. scorecard.json sha256: ${pack.scorecardSha256}.`,
    "",
    "## Ratchets and the CI runs that set them",
    "",
    "| File | Mode | Values | CI runs cited |",
    "| --- | --- | --- | --- |",
    ...pack.ratchets.map(
      (r) =>
        `| ${cell(r.file)} | ${cell(r.mode ?? "n/a")} | ${cell(JSON.stringify(r.numbers))} | ${cell(r.runIds.join(", ") || "none")} |`,
    ),
    "",
    "## Axes",
    "",
    ...pack.axes.flatMap(axisSection),
  ];
  return `${lines.join("\n")}\n`;
}

function loadRatchets(root: string): Record<string, Json> {
  const dir = join(root, "quality", "ratchets");
  const out: Record<string, Json> = {};
  for (const name of readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()) {
    const data: unknown = JSON.parse(readFileSync(join(dir, name), "utf8"));
    if (isObject(data)) out[basename(name, ".json")] = data;
  }
  return out;
}

function option(argv: readonly string[], name: string): string | undefined {
  const at = argv.indexOf(name);
  const value = at >= 0 ? argv[at + 1] : undefined;
  return value === undefined || value.startsWith("--") ? undefined : value;
}

function readPrs(path: string | undefined): Pr[] {
  if (path === undefined) return [];
  const data: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(data)) throw new Error("--prs must be a JSON array of merged pull requests");
  return data.filter(
    (pr): pr is Pr => isObject(pr) && typeof pr.number === "number" && typeof pr.title === "string",
  );
}

export function main(argv: readonly string[], root = process.cwd()): number {
  const scorecard = option(argv, "--scorecard");
  if (scorecard === undefined || !existsSync(scorecard)) {
    console.error(
      "usage: node scripts/rescore-pack.ts --scorecard <scorecard.json> [--prs <file>] [--out <md>] [--json <file>]",
    );
    return 2;
  }
  const pack = buildPack({
    scorecardText: readFileSync(scorecard, "utf8"),
    ratchets: loadRatchets(root),
    prs: readPrs(option(argv, "--prs")),
  });
  const markdown = renderPack(pack);
  const out = option(argv, "--out");
  if (out) writeFileSync(out, markdown);
  else process.stdout.write(markdown);
  const json = option(argv, "--json");
  if (json) writeFileSync(json, `${JSON.stringify(pack, null, 2)}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = main(process.argv.slice(2));
