// Diff coverage: changed executable lines must be covered (90% everywhere), and the branches on
// changed auth lines must be covered at 90% too. Reads the merged lcov (DA and BRDA records) and
// `git diff -U0 <base>...HEAD`. Node built-ins only. The audit raised the non-auth floor from 80.
// Usage: node scripts/diff-coverage.ts [coverage/lcov.info] [--base origin/develop]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { isAuthPath, parseCli, resolveBase } from "./check-coverage.ts";

export const DIFF_FLOORS = { auth: 90, authBranch: 90, rest: 90 } as const;

/** file -> (line -> hits) for every executable line (DA record). */
export function parseLcov(text: string, root = ""): Map<string, Map<number, number>> {
  return parseLcovRecords(text, root, "DA:", recordLineHits);
}

export type BranchCount = { covered: number; total: number };

/** file -> (line -> branch counts) from the BRDA records (`line,block,branch,taken|-`). */
export function parseLcovBranches(text: string, root = ""): Map<string, Map<number, BranchCount>> {
  return parseLcovRecords(text, root, "BRDA:", recordBranchCount);
}

function parseLcovRecords<T>(
  text: string,
  root: string,
  prefix: string,
  record: (lines: Map<number, T>, fields: string[]) => void,
): Map<string, Map<number, T>> {
  const files = new Map<string, Map<number, T>>();
  let current: Map<number, T> | undefined;
  for (const line of text.split("\n")) {
    if (line.startsWith("SF:")) {
      current = new Map();
      const file = line.slice(3).trim();
      // Standard lcov only: SF may be relative (c8) or absolute (other producers).
      files.set(root && file.startsWith(root) ? file.slice(root.length) : file, current);
    } else if (line.startsWith(prefix) && current) {
      record(current, line.slice(prefix.length).split(","));
    }
  }
  return files;
}

function recordLineHits(lines: Map<number, number>, [n, hits]: string[]): void {
  lines.set(Number(n), Number(hits));
}

function recordBranchCount(lines: Map<number, BranchCount>, [n, , , taken]: string[]): void {
  const lineNumber = Number(n);
  const entry = lines.get(lineNumber) ?? { covered: 0, total: 0 };
  entry.total++;
  if (taken !== undefined && taken !== "-" && Number(taken) > 0) entry.covered++;
  lines.set(lineNumber, entry);
}

type DiffHunk = { oldLines: number; newLines: number; nextLine: number };

function readHunkHeader(hunk: DiffHunk, line: string): boolean {
  const match = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
  if (!match) return false;
  hunk.oldLines = Number(match[1] ?? 1);
  hunk.newLines = Number(match[3] ?? 1);
  hunk.nextLine = Number(match[2]);
  return true;
}

function parseDiffTarget(line: string): string | undefined {
  const target = line.slice(4).split("\t")[0] ?? "";
  if (target === "/dev/null" || target.startsWith('"')) return undefined;
  return target.slice(2);
}

function recordHunkLine(
  hunk: DiffHunk,
  line: string,
  changed: Map<string, Set<number>>,
  file: string | undefined,
): void {
  if (line.startsWith("-")) {
    hunk.oldLines--;
    return;
  }
  if (!line.startsWith("+")) return;
  hunk.newLines--;
  if (file) {
    let lines = changed.get(file);
    if (!lines) {
      lines = new Set();
      changed.set(file, lines);
    }
    lines.add(hunk.nextLine);
  }
  hunk.nextLine++;
}

/**
 * file -> added line numbers from a zero-context unified diff. Hunk bodies are consumed by their
 * declared line counts, so an added line such as `++ x` is never read as a `+++ ` file header.
 */
export function parseChangedLines(diff: string): Map<string, Set<number>> {
  const changed = new Map<string, Set<number>>();
  let file: string | undefined;
  let previous = "";
  const hunk: DiffHunk = { oldLines: 0, newLines: 0, nextLine: 0 };
  for (const line of diff.split("\n")) {
    if (hunk.oldLines > 0 || hunk.newLines > 0) {
      recordHunkLine(hunk, line, changed, file);
    } else if (line.startsWith("+++ ") && previous.startsWith("--- ")) {
      file = parseDiffTarget(line);
    } else if (line.startsWith("@@") && !readHunkHeader(hunk, line)) {
      continue;
    }
    previous = line;
  }
  return changed;
}

/** True when the module has no runtime statements once types are stripped (types only). */
export function isTypeOnlySource(source: string): boolean {
  let js: string;
  try {
    js = stripTypeScriptTypes(source, { mode: "strip" });
  } catch {
    return false;
  }
  const rest = js
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/^\s*import\b[^;]*;?\s*$/gm, "")
    .replace(/^\s*export\s*(?:\{[^}]*\}|\*[^;]*)[^;]*;?\s*$/gm, "")
    .trim();
  return rest === "";
}

export type DiffResult = {
  group: "auth" | "authBranch" | "rest";
  covered: number;
  total: number;
  percent: number;
};

type DiffTally = Record<DiffResult["group"], BranchCount>;

function tallyChangedLines(
  lines: Set<number>,
  executable: Map<number, number>,
  lineTally: BranchCount,
  branchTally: BranchCount,
  branchLines: Map<number, BranchCount> | undefined,
): void {
  for (const n of lines) {
    const hits = executable.get(n);
    if (hits !== undefined) {
      lineTally.total++;
      if (hits > 0) lineTally.covered++;
    }
    const branch = branchLines?.get(n);
    if (branch) {
      branchTally.total += branch.total;
      branchTally.covered += branch.covered;
    }
  }
}

function tallyFile(
  tally: DiffTally,
  errors: string[],
  file: string,
  lines: Set<number>,
  lcov: Map<string, Map<number, number>>,
  branches: Map<string, Map<number, BranchCount>> | undefined,
): void {
  const executable = lcov.get(file);
  if (!executable) {
    errors.push(`${file} changed but is not in lcov (unmeasured)`);
    return;
  }
  const auth = isAuthPath(file);
  const group = auth ? tally.auth : tally.rest;
  const branchLines = branches?.get(file);
  // Fail closed: branch data was supplied but this changed auth file has none, so a 0/0 branch
  // tally would pass vacuously (a report without BRDA records, or a stale or mismatched file).
  if (branches && auth && (!branchLines || branchLines.size === 0))
    errors.push(`${file} changed but has no branch (BRDA) records in lcov (authBranch unmeasured)`);
  tallyChangedLines(lines, executable, group, tally.authBranch, auth ? branchLines : undefined);
}

function summarizeGroup(group: DiffResult["group"], { covered, total }: BranchCount): DiffResult {
  return { group, covered, total, percent: total === 0 ? 100 : (covered / total) * 100 };
}

function reportMissedFloors(results: DiffResult[], errors: string[]): void {
  for (const r of results)
    if (!(r.percent >= DIFF_FLOORS[r.group]))
      errors.push(
        `diff coverage ${r.group} ${r.percent.toFixed(1)}% (${r.covered}/${r.total}) is below ${DIFF_FLOORS[r.group]}%`,
      );
}

export function evaluateDiff(
  lcov: Map<string, Map<number, number>>,
  changed: Map<string, Set<number>>,
  typeOnly: (file: string) => boolean = () => false,
  branches?: Map<string, Map<number, BranchCount>>,
): { results: DiffResult[]; errors: string[]; unmeasuredTsxLines: number } {
  const tally: DiffTally = {
    auth: { covered: 0, total: 0 },
    authBranch: { covered: 0, total: 0 },
    rest: { covered: 0, total: 0 },
  };
  const errors: string[] = [];
  let unmeasuredTsxLines = 0;
  for (const [file, lines] of changed) {
    if (!file.startsWith("src/")) continue;
    if (file.endsWith(".tsx")) {
      unmeasuredTsxLines += lines.size;
      continue;
    }
    if (!file.endsWith(".ts") || file.endsWith(".d.ts")) continue;
    // A type-only module has no runtime lines; `c8 --all` still lists it with zero hits.
    if (typeOnly(file)) continue;
    tallyFile(tally, errors, file, lines, lcov, branches);
  }
  const results = [
    summarizeGroup("auth", tally.auth),
    summarizeGroup("authBranch", tally.authBranch),
    summarizeGroup("rest", tally.rest),
  ];
  reportMissedFloors(results, errors);
  return { results, errors, unmeasuredTsxLines };
}

const COVERAGE_UNITS: Record<DiffResult["group"], string> = {
  auth: "executable lines",
  authBranch: "auth branches",
  rest: "executable lines",
};

function isTypeOnlyFile(file: string): boolean {
  return isTypeOnlySource(readFileSync(file, "utf8"));
}

function main(): void {
  const { positional, flags } = parseCli(process.argv.slice(2), ["--base"]);
  try {
    const base = resolveBase(flags["--base"] ?? "origin/develop");
    const diff = execFileSync(
      "git",
      [
        "-c",
        "core.quotepath=false",
        "diff",
        "-U0",
        "--no-color",
        "--no-ext-diff",
        "--no-renames",
        base,
        "HEAD",
        "--",
        "src",
      ],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
    const lcovText = readFileSync(positional ?? "coverage/lcov.info", "utf8");
    const { results, errors, unmeasuredTsxLines } = evaluateDiff(
      parseLcov(lcovText, `${process.cwd()}/`),
      parseChangedLines(diff),
      isTypeOnlyFile,
      parseLcovBranches(lcovText, `${process.cwd()}/`),
    );
    for (const r of results)
      console.log(
        `Diff coverage ${r.group}: ${r.percent.toFixed(1)}% (${r.covered}/${r.total} changed ${COVERAGE_UNITS[r.group]})`,
      );
    console.log(`Diff coverage: ${unmeasuredTsxLines} changed .tsx lines are not measured`);
    for (const e of errors) console.error(`Diff coverage gate: ${e}`);
    if (errors.length) process.exitCode = 1;
  } catch (error) {
    console.error(`Diff coverage gate: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (import.meta.main) main();
