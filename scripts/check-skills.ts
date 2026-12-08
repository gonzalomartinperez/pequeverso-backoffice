// Portable two-client discovery: one canonical procedure in .agents, one relative link in .claude.
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
} from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const catalog = [
  "implement-task",
  "resume-refactor",
  "review-change",
  "score-repo",
  "update-dependencies",
  "verify-release",
  "write-adr",
];
const secret =
  /\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16})\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;

type Metadata = { name: string; description: string };

function scalar(value: string): string {
  if (value.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed === "string") return parsed;
    } catch {
      // Falls through to the shared error below.
    }
    throw new Error("Invalid quoted metadata");
  }
  if (value.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(value)) throw new Error("Invalid quoted metadata");
    return value.slice(1, -1).replaceAll("''", "'");
  }
  if (/^[[\]{}>&*!|%@`]|:\s|\s#/.test(value))
    throw new Error("Only portable string metadata is supported");
  return value;
}

/** Plain tool names only: no parameterised Bash patterns and no network tools in a skill. */
const ALLOWED_TOOLS = new Set(["Read", "Grep", "Glob", "Bash", "Edit", "Write"]);

function readMetadataField(line: string, nested: Map<string, string>): boolean {
  const child = /^ {2}(owner|last-reviewed|version):[ \t]+(.+)$/.exec(line);
  if (!child?.[1] || !child[2]) return false;
  if (nested.has(child[1])) throw new Error("Duplicate metadata field");
  nested.set(child[1], scalar(child[2]));
  return true;
}

function readSkillField(line: string, fields: Map<string, string>): void {
  const field = /^(name|description|allowed-tools):[ \t]+(.+)$/.exec(line);
  if (!field?.[1] || !field[2] || fields.has(field[1]))
    throw new Error("Frontmatter allows unique single-line fields and one metadata block only");
  fields.set(field[1], scalar(field[2]));
}

// Strict subset: single-line name, description and allowed-tools plus one `metadata:` block
// holding single-line owner, last-reviewed and version strings.
function readFrontmatter(frontmatter: string): {
  fields: Map<string, string>;
  nested: Map<string, string>;
} {
  const fields = new Map<string, string>();
  const nested = new Map<string, string>();
  let inBlock = false;
  for (const line of frontmatter.split(/\r?\n/)) {
    if (inBlock && readMetadataField(line, nested)) continue;
    if (line === "metadata:" && !inBlock && !fields.has("metadata")) {
      inBlock = true;
      fields.set("metadata", "");
      continue;
    }
    inBlock = false;
    readSkillField(line, fields);
  }
  return { fields, nested };
}

function validateAllowedTools(allowedTools: string | undefined): void {
  if (allowedTools === undefined) return;
  for (const tool of allowedTools.split(",")) {
    if (!ALLOWED_TOOLS.has(tool.trim()))
      throw new Error(`allowed-tools may only list ${[...ALLOWED_TOOLS].join(", ")}`);
  }
}

function validateReviewMetadata(nested: Map<string, string>): void {
  const reviewed = nested.get("last-reviewed") ?? "";
  const date = new Date(`${reviewed}T00:00:00Z`);
  if (
    !nested.get("owner") ||
    !nested.get("version") ||
    !/^\d{4}-\d{2}-\d{2}$/.test(reviewed) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== reviewed
  )
    throw new Error("Metadata requires owner, version and last-reviewed (YYYY-MM-DD)");
}

function validateDescription(description: string): void {
  if (description.trim().length < 40 || description.length > 1024)
    throw new Error("Description must contain 40–1024 characters");
  if (!description.includes("Use when") || !description.includes("Not for"))
    throw new Error('Description must contain "Use when" and "Not for"');
}

function metadata(source: string): { meta: Metadata; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/.exec(source);
  if (!match) throw new Error("Missing frontmatter or procedure body");
  const { fields, nested } = readFrontmatter(match[1] ?? "");
  const name = fields.get("name") ?? "";
  const description = fields.get("description") ?? "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64)
    throw new Error("Invalid skill name");
  validateDescription(description);
  validateAllowedTools(fields.get("allowed-tools"));
  validateReviewMetadata(nested);
  const body = match[2] ?? "";
  if (body.split("\n").length - 1 > 120) throw new Error("Procedure body exceeds 120 lines");
  return { meta: { name, description }, body };
}

function readEvaluation(directory: string, file: string): Record<string, unknown> {
  const data: unknown = JSON.parse(readFileSync(path.join(directory, "evals", file), "utf8"));
  if (typeof data !== "object" || data === null || Array.isArray(data))
    throw new Error(`evals/${file} must be a JSON object`);
  return data as Record<string, unknown>;
}

function evaluationList(value: unknown, what: string, minimum: number): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length < minimum)
    throw new Error(`${what} needs at least ${minimum} entries`);
  const entries: Record<string, unknown>[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) throw new Error(`${what} entry invalid`);
    entries.push(entry as Record<string, unknown>);
  }
  return entries;
}

function validateTriggerQuery(query: Record<string, unknown>): void {
  if (
    typeof query.query !== "string" ||
    !query.query ||
    typeof query.should_trigger !== "boolean" ||
    (query.split !== "train" && query.split !== "validation")
  )
    throw new Error("Each trigger query needs query, should_trigger and split");
}

function validateTriggerQueries(queries: Record<string, unknown>[]): void {
  let positive = 0;
  let validation = 0;
  for (const query of queries) {
    validateTriggerQuery(query);
    positive += Number(query.should_trigger);
    validation += Number(query.split === "validation");
  }
  if (positive < 3 || queries.length - positive < 3)
    throw new Error("Triggers need at least 3 positive and 3 negative queries");
  if (validation / queries.length < 0.3 || validation / queries.length > 0.5)
    throw new Error("Validation share of trigger queries must be 30–50%");
}

function invalidAssertion(assertion: unknown): boolean {
  return typeof assertion !== "string" || !assertion;
}

function validateOutputEval(item: Record<string, unknown>): void {
  if (
    typeof item.prompt !== "string" ||
    !item.prompt ||
    !Array.isArray(item.assertions) ||
    item.assertions.length === 0 ||
    item.assertions.some(invalidAssertion)
  )
    throw new Error("Each output eval needs a prompt and non-empty string assertions");
}

function evaluations(directory: string): void {
  const triggers = readEvaluation(directory, "triggers.json");
  validateTriggerQueries(evaluationList(triggers.queries, "evals/triggers.json queries", 10));
  const output = readEvaluation(directory, "evals.json");
  for (const item of evaluationList(output.evals, "evals/evals.json evals", 3))
    validateOutputEval(item);
}

type Inspection = {
  root: string;
  errors: string[];
  scripts: Record<string, string>;
};

function fail({ root, errors }: Inspection, file: string, message: string): void {
  errors.push(`${path.relative(root, file)}: ${message}`);
}

function reportError(inspection: Inspection, file: string, error: unknown): void {
  fail(inspection, file, error instanceof Error ? error.message : String(error));
}

function entries(inspection: Inspection, directory: string): string[] {
  try {
    if (!lstatSync(directory).isDirectory() || realpathSync(directory) !== directory)
      throw new Error("Catalog must be a real directory inside the repository");
    return readdirSync(directory).sort();
  } catch (error) {
    reportError(inspection, directory, error);
    return [];
  }
}

function validateClaudeImport(inspection: Inspection): void {
  const file = path.join(inspection.root, "CLAUDE.md");
  try {
    if (readFileSync(file, "utf8") !== "@AGENTS.md\n")
      throw new Error("CLAUDE.md must import only AGENTS.md");
  } catch (error) {
    reportError(inspection, file, error);
  }
}

function inside(root: string, target: string): boolean {
  return target === root || target.startsWith(root + path.sep);
}

function isLocalReference(root: string, target: string): boolean {
  return inside(root, target) && existsSync(target) && inside(root, realpathSync(target));
}

function reference(inspection: Inspection, file: string, target: string): void {
  try {
    const decoded = decodeURIComponent(target.split("#")[0] ?? "");
    const resolved = path.resolve(path.dirname(file), decoded);
    if (!isLocalReference(inspection.root, resolved))
      throw new Error(`Missing or external reference: ${target}`);
  } catch (error) {
    reportError(inspection, file, error);
  }
}

function inspectMarkdown(inspection: Inspection, file: string, source: string): void {
  for (const [, target = ""] of source.matchAll(/!?\[[^\]]*\]\(([^\s)]+)\)/g)) {
    if (/^(?:https?:|mailto:|#)/.test(target)) continue;
    reference(inspection, file, target);
  }
  for (const [, command = ""] of source.matchAll(/\bnpm run ([a-z][a-z0-9:-]*)/g))
    if (!Object.hasOwn(inspection.scripts, command))
      fail(inspection, file, `Unknown npm command: ${command}`);
  for (const match of source.matchAll(/\bscripts\/[\w./-]+/g)) {
    const target = path.resolve(inspection.root, match[0]);
    if (!isLocalReference(inspection.root, target))
      fail(inspection, file, `Missing or external executable reference: ${match[0]}`);
  }
}

const resourceChecks = [
  [secret, "Secret-like token"],
  [/\b(?:TODO|FIXME|TBD)\b|\[INSERT\b|<skill-name>/, "Unfinished scaffold"],
  [
    /(?:\/home\/|\/Users\/|\/mnt\/[cd]\/|[A-Z]:\\Users\\|~\/|\$HOME\b)/,
    "Machine-specific or global path",
  ],
  [/allow_implicit_invocation\s*:\s*false/, "Automatic discovery must remain enabled"],
] as const;

function inspectFile(inspection: Inspection, file: string): void {
  const source = readFileSync(file, "utf8");
  for (const [pattern, message] of resourceChecks)
    if (pattern.test(source)) fail(inspection, file, message);
  if (file.endsWith(".md")) inspectMarkdown(inspection, file, source);
}

function inspectResource(inspection: Inspection, file: string): void {
  const stat = lstatSync(file);
  if (stat.isSymbolicLink()) {
    fail(inspection, file, "Canonical resources must not be symlinks");
    return;
  }
  if (stat.isDirectory()) {
    inspect(inspection, file);
    return;
  }
  if (stat.isFile()) {
    inspectFile(inspection, file);
    return;
  }
  fail(inspection, file, "Unsupported canonical resource type");
}

function inspect(inspection: Inspection, directory: string): void {
  const children = readdirSync(directory);
  if (!children.length) fail(inspection, directory, "Empty scaffold directory");
  for (const name of children) inspectResource(inspection, path.join(directory, name));
}

function validateCanonicalSkill(
  inspection: Inspection,
  directory: string,
  folder: string,
  names: string[],
): void {
  const file = path.join(directory, "SKILL.md");
  try {
    if (!lstatSync(directory).isDirectory() || !lstatSync(file).isFile())
      throw new Error("Canonical skill and entrypoint must be real directory/file");
    const { meta } = metadata(readFileSync(file, "utf8"));
    if (meta.name !== folder) throw new Error("Directory and skill name differ");
    names.push(meta.name);
    inspect(inspection, directory);
    evaluations(directory);
  } catch (error) {
    reportError(inspection, file, error);
  }
}

function validateDiscoveryLink(
  inspection: Inspection,
  link: string,
  directory: string,
  folder: string,
): void {
  try {
    if (!lstatSync(link).isSymbolicLink())
      throw new Error("Discovery must be a directory symlink, never an editable copy");
    if (readlinkSync(link) !== `../../.agents/skills/${folder}` || realpathSync(link) !== directory)
      throw new Error("Discovery must resolve to its exact canonical folder by a relative link");
    if (!lstatSync(path.join(link, "SKILL.md")).isFile())
      throw new Error("Discovered entrypoint must be the canonical file");
  } catch (error) {
    reportError(inspection, link, error);
  }
}

export function validateSkills(directoryRoot: string): { names: string[]; errors: string[] } {
  const root = realpathSync(directoryRoot);
  const errors: string[] = [];
  const names: string[] = [];
  const scripts = (
    JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    }
  ).scripts;
  const inspection = { root, errors, scripts };
  const canonical = path.join(root, ".agents/skills");
  const discovery = path.join(root, ".claude/skills");
  const folders = entries(inspection, canonical);
  const links = entries(inspection, discovery);
  if (JSON.stringify(folders) !== JSON.stringify(catalog))
    fail(inspection, canonical, "Canonical catalog must preserve the standard seven-skill catalog");
  if (JSON.stringify(folders) !== JSON.stringify(links))
    fail(inspection, discovery, "Client catalogs differ");
  validateClaudeImport(inspection);

  for (const folder of folders) {
    const directory = path.join(canonical, folder);
    validateCanonicalSkill(inspection, directory, folder, names);
    validateDiscoveryLink(inspection, path.join(discovery, folder), directory, folder);
  }
  return { names: names.sort(), errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = validateSkills(process.argv[2] ?? path.resolve(import.meta.dirname, ".."));
  for (const error of result.errors) console.error(error);
  console.log(`Skills: ${result.names.length} canonical entries, ${result.errors.length} errors.`);
  if (result.errors.length) process.exitCode = 1;
}
