import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

type CopyString = { line: number; text: string };
type CopyContext = { kind: "literal" | "jsxText"; offset: number };
type Finding = { file: string; line: number; word: string };
type BaselineEntry = { file: string; word: string; count: number };

const denylist: string[] = JSON.parse(
  readFileSync(new URL("../quality/copy/voseo-denylist.json", import.meta.url), "utf8"),
);
const words = new Set(denylist.map((word) => word.normalize("NFC").toLowerCase()));

export function findVoseo(text: string): string[] {
  return (
    text
      .normalize("NFC")
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}_]+/gu) ?? []
  ).filter((word) => words.has(word));
}

type Select = (copy: CopyString, context: CopyContext) => boolean;
type CodeState = { braces: number; previous: string };

const REGEX_PREVIOUS = /^(?:|=|\(|\[|\{|:|,|;|!|\?|return|=>)$/;
const JSX_PREVIOUS = /^(?:|=|\(|\[|\{|:|,|;|\?|>|return|&|\|)$/;
const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", "\n": "" };

/** Small lexer state machine behind `extractCopyStrings`; one method per token kind. */
class CopyLexer {
  private i = 0;
  private line = 1;
  private readonly result: CopyString[] = [];
  private readonly source: string;
  private readonly select: Select | undefined;

  constructor(source: string, select?: Select) {
    this.source = source;
    this.select = select;
  }

  run(): CopyString[] {
    this.code();
    return this.result;
  }

  private get more(): boolean {
    return this.i < this.source.length;
  }

  private get current(): string {
    return this.source[this.i] ?? "";
  }

  private take(): string {
    const char = this.source[this.i++] ?? "";
    if (char === "\n") this.line++;
    return char;
  }

  private add(text: string, startLine: number, context: CopyContext): void {
    const leading = text.match(/^\s*/)?.[0] ?? "";
    const copy = { line: startLine + (leading.match(/\n/g)?.length ?? 0), text: text.trim() };
    if (copy.text && (!this.select || this.select(copy, context))) this.result.push(copy);
  }

  private escaped(): string {
    const char = this.take();
    const rest = this.source.slice(this.i);
    const unicode = char === "u" ? rest.match(/^(?:\{([\da-f]+)\}|([\da-f]{4}))/i) : null;
    const hex = char === "x" ? rest.match(/^([\da-f]{2})/i) : null;
    const match = unicode ?? hex;
    if (match) {
      this.i += match[0].length;
      const point = Number.parseInt(match[1] ?? match[2] ?? "", 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : "";
    }
    return ESCAPES[char] ?? char;
  }

  private literal(quote: string, skip = false): void {
    this.take();
    let startLine = this.line;
    let offset = this.i;
    let text = "";
    const emit = () => {
      if (!skip) this.add(text, startLine, { kind: "literal", offset });
    };
    while (this.more) {
      if (this.current === quote) {
        this.take();
        break;
      }
      if (this.current === "\\") {
        this.take();
        text += this.escaped();
      } else if (quote === "`" && this.source.startsWith("${", this.i)) {
        emit();
        text = "";
        this.take();
        this.take();
        this.code(true);
        startLine = this.line;
        offset = this.i;
      } else text += this.take();
    }
    emit();
  }

  /** Consumes an opening, closing or self-closing tag; true when no children follow. */
  private jsxTag(): boolean {
    this.take(); // <
    const closing = this.current === "/";
    if (closing) this.take();
    let selfClosing = false;
    while (this.more && this.current !== ">") {
      if (this.current === '"' || this.current === "'") this.literal(this.current);
      else if (this.current === "{") {
        this.take();
        this.code(true);
      } else {
        selfClosing = this.current === "/";
        this.take();
      }
    }
    if (this.current === ">") this.take();
    return closing || selfClosing;
  }

  private jsxText(): void {
    const startLine = this.line;
    const offset = this.i;
    let text = "";
    while (this.more && this.current !== "<" && this.current !== "{") text += this.take();
    this.add(text, startLine, { kind: "jsxText", offset });
  }

  private jsx(): void {
    if (this.jsxTag()) return;
    while (this.more) {
      if (this.source.startsWith("</", this.i)) {
        this.jsx();
        return;
      }
      if (this.current === "<") this.jsx();
      else if (this.current === "{") {
        this.take();
        this.code(true);
      } else this.jsxText();
    }
  }

  /** Skips a line or block comment; false when none starts here. */
  private skipComment(): boolean {
    if (this.source.startsWith("//", this.i)) {
      while (this.more && this.current !== "\n") this.take();
      return true;
    }
    if (!this.source.startsWith("/*", this.i)) return false;
    this.take();
    this.take();
    while (this.more && !this.source.startsWith("*/", this.i)) this.take();
    if (this.more) {
      this.take();
      this.take();
    }
    return true;
  }

  /** Ignores a regex body, including escaped slashes and character classes, and its flags. */
  private skipRegex(): void {
    this.take();
    let characterClass = false;
    while (this.more) {
      const part = this.take();
      if (part === "\\") this.take();
      else if (part === "[") characterClass = true;
      else if (part === "]") characterClass = false;
      else if (part === "/" && !characterClass) break;
    }
    while (/[a-z]/i.test(this.current)) this.take();
  }

  private startsJsx(char: string, previous: string): boolean {
    const rest = this.source.slice(this.i);
    return (
      char === "<" &&
      JSX_PREVIOUS.test(previous) &&
      /^<(?:[A-Za-z][\w.:-]*(?:\s|\/?>)|>)/.test(rest) &&
      !/^<[\w,\s]+>\s*\([^)]*\)\s*(?::[^=]+)?=>/.test(rest)
    );
  }

  private word(): string {
    let token = "";
    while (this.more && /[\w$]/.test(this.current)) token += this.take();
    return token;
  }

  /** True when a `}` closes the template or JSX expression this call started in. */
  private brace(state: CodeState, char: string, expression: boolean): boolean {
    if (char === "{") {
      state.braces++;
      this.take();
      state.previous = "{";
      return false;
    }
    this.take();
    if (expression && state.braces === 0) return true;
    state.braces--;
    state.previous = "}";
    return false;
  }

  /** One token of code; true when the enclosing expression ended. */
  private codeStep(state: CodeState, expression: boolean): boolean {
    const char = this.current;
    if (this.skipComment()) return false;
    if (char === "/" && REGEX_PREVIOUS.test(state.previous)) {
      this.skipRegex();
      state.previous = "regex";
    } else if (char === '"' || char === "'" || char === "`") {
      // A module specifier follows import/from, or import( (including import types).
      const specifier = state.previous === "from" || state.previous === "import";
      this.literal(char, specifier || state.previous === "import(");
      state.previous = "literal";
    } else if (this.startsJsx(char, state.previous)) {
      this.jsx();
      state.previous = "jsx";
    } else if (char === "{" || char === "}") return this.brace(state, char, expression);
    else if (/[\w$]/.test(char)) state.previous = this.word();
    else {
      this.take();
      if (!/\s/.test(char))
        state.previous = char === "(" && state.previous === "import" ? "import(" : char;
    }
    return false;
  }

  private code(expression = false): void {
    const state: CodeState = { braces: 0, previous: "" };
    while (this.more) if (this.codeStep(state, expression)) return;
  }
}

/** Conservative copy candidates: all literals and JSX text, without language guessing.
 * Small lexer, not a TS parser: JSX is recognized by an opening tag/fragment.
 * Template expressions recurse into code; only their literal segments become copy.
 */
export function extractCopyStrings(source: string, select?: Select): CopyString[] {
  return new CopyLexer(source, select).run();
}

const isCopyFile = (name: string) => /\.(?:ts|tsx)$/.test(name) && !/\.(?:test|spec)\./.test(name);

function findingsIn(root: string, path: string): Finding[] {
  const file = relative(root, path).split("\\").join("/");
  const found: Finding[] = [];
  for (const copy of extractCopyStrings(readFileSync(path, "utf8")))
    for (const [offset, text] of copy.text.split("\n").entries())
      for (const word of findVoseo(text)) found.push({ file, line: copy.line + offset, word });
  return found;
}

export function scanRepository(root: string): Finding[] {
  const findings: Finding[] = [];
  function walk(directory: string): void {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!/^(?:tests?|__tests__)$/.test(entry.name)) walk(path);
      } else if (entry.isFile() && isCopyFile(entry.name)) findings.push(...findingsIn(root, path));
    }
  }
  walk(join(root, "src"));
  return findings.sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.word.localeCompare(b.word),
  );
}

export function baselineFor(findings: Finding[]): BaselineEntry[] {
  const entries = new Map<string, BaselineEntry>();
  for (const { file, word } of findings) {
    const key = JSON.stringify([file, word]);
    const entry = entries.get(key) ?? { file, word, count: 0 };
    entry.count++;
    entries.set(key, entry);
  }
  return [...entries.values()].sort(
    (a, b) => a.file.localeCompare(b.file) || a.word.localeCompare(b.word),
  );
}

export function checkBaseline(findings: Finding[], baseline: BaselineEntry[]): string[] {
  const current = baselineFor(findings);
  const key = (entry: BaselineEntry) => JSON.stringify([entry.file, entry.word]);
  const allowed = new Map(baseline.map((entry) => [key(entry), entry.count]));
  const actual = new Map(current.map((entry) => [key(entry), entry.count]));
  const errors: string[] = [];
  for (const entry of current) {
    if (entry.count > (allowed.get(key(entry)) ?? 0)) {
      for (const finding of findings.filter((f) => f.file === entry.file && f.word === entry.word))
        errors.push(
          `${finding.file}:${finding.line}: ${finding.word} (count ${entry.count}, baseline ${allowed.get(key(entry)) ?? 0})`,
        );
    }
  }
  for (const entry of baseline) {
    if (entry.count > (actual.get(key(entry)) ?? 0))
      errors.push(
        `${entry.file}: stale baseline for ${entry.word} (${entry.count} → ${actual.get(key(entry)) ?? 0})`,
      );
  }
  return errors;
}

export function shrinkBaseline(
  findings: Finding[],
  baseline: BaselineEntry[],
  init = false,
): BaselineEntry[] {
  const current = baselineFor(findings);
  if (!init) {
    for (const entry of current) {
      const previous = baseline.find((b) => b.file === entry.file && b.word === entry.word);
      if (entry.count > (previous?.count ?? 0))
        throw new Error("Baseline additions require --init; existing baselines may only shrink.");
    }
  }
  return current;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const path = join(root, "quality/copy/voseo-baseline.json");
  const exists = existsSync(path);
  const baseline: BaselineEntry[] = exists ? JSON.parse(readFileSync(path, "utf8")) : [];
  const findings = scanRepository(root);
  if (process.argv.includes("--write-baseline")) {
    const next = shrinkBaseline(findings, baseline, !exists || process.argv.includes("--init"));
    writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`Copy baseline: ${next.length} file/word entries.`);
  } else {
    const errors = checkBaseline(findings, baseline);
    if (!exists)
      errors.push("Missing copy baseline; run node scripts/copy-lint.ts --write-baseline.");
    for (const error of errors) console.error(error);
    console.log(`Copy lint: ${errors.length} errors.`);
    if (errors.length) process.exitCode = 1;
  }
}
