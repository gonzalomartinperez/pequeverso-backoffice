// Static source policy, not an authorization sandbox. TS6's official compatibility API is
// dev-only; the application continues to typecheck with the root TypeScript7 compiler.

import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "@typescript/typescript6";

const LAYERS = ["domain", "application", "adapters", "presentation"] as const;
type Layer = (typeof LAYERS)[number] | "shared" | "server" | "app";
type Place = { layer: Layer; feature: string | null };
type Edge = { specifier: string | null; typeOnly: boolean; names: string[] | null };
type Module = {
  file: ts.SourceFile;
  place: Place | null;
  edges: Edge[];
  client: boolean;
  action: boolean;
};
const ALLOWED: Record<Layer, Layer[]> = {
  domain: ["domain"],
  application: ["domain", "application"],
  adapters: ["domain", "application", "adapters"],
  presentation: ["domain", "application", "presentation", "shared"],
  shared: ["shared"],
  server: ["domain", "application", "adapters", "server", "shared"],
  app: ["domain", "application", "presentation", "shared", "server", "app"],
};
const IMPURE = new Set([
  "window",
  "document",
  "fetch",
  "localStorage",
  "sessionStorage",
  "AbortController",
  "AbortSignal",
  "setTimeout",
  "setInterval",
  "process",
  "globalThis",
  "ReadableStream",
  "TextDecoder",
]);
const CODE = /\.(?:[cm]?[jt]sx?)$/;
/** Target-state rule 10: a presentation module stays small enough to review (M4.4/M4.8). */
const PRESENTATION_MAX_LINES = 250;
const LEAF = /\.(?:css|json|svg|png|webp|avif|woff2)$/;
const ROOT = path.resolve(import.meta.dirname, "..");
const manifest = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  imports?: Record<string, string>;
};
/** Node subpath imports (`#shared/*` -> `./src/shared/*`): the only non-relative local form. */
const SUBPATHS = Object.entries(manifest.imports ?? {}).flatMap(([key, target]) =>
  key.endsWith("/*") && target.startsWith("./") && target.endsWith("/*")
    ? [{ prefix: key.slice(0, -1), target: target.slice(2, -1) }]
    : [],
);
function subpath(root: string, specifier: string): string | null {
  const entry = SUBPATHS.find(({ prefix }) => specifier.startsWith(prefix));
  const rest = entry ? specifier.slice(entry.prefix.length) : "";
  // No `.` or `..` segments: `#server/../features/x.ts` must not leave its namespace.
  if (
    !entry ||
    !rest ||
    rest.split("/").some((part) => part === "" || part === "." || part === "..")
  )
    return null;
  return path.join(root, entry.target, rest);
}
const PACKAGES = new Set([
  ...Object.keys(manifest.dependencies),
  ...Object.keys(manifest.devDependencies),
]);
const BUILTINS = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
const posix = (value: string) => value.split(path.sep).join("/");
const packageRoot = (specifier: string) =>
  specifier.startsWith("@")
    ? specifier.split("/").slice(0, 2).join("/")
    : (specifier.split("/")[0] ?? "");
const privatePackage = (specifier: string) =>
  ["pg", "server-only"].includes(packageRoot(specifier)) ||
  specifier.startsWith("node:") ||
  BUILTINS.has(specifier);

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : CODE.test(full) || LEAF.test(full) ? [full] : [];
  });
}
function place(src: string, file: string): Place | null {
  const rel = posix(path.relative(src, file));
  const feature =
    /^features\/(auth|operations|analytics)\/(domain|application|adapters|presentation)\//.exec(
      rel,
    );
  if (feature) return { feature: feature[1] ?? null, layer: feature[2] as Layer };
  if (/^shared\/(?:ui|kit|lib|i18n|tokens)\//.test(rel)) return { feature: null, layer: "shared" };
  if (rel.startsWith("server/")) return { feature: null, layer: "server" };
  if (rel.startsWith("app/") || rel === "proxy.ts" || rel === "instrumentation.ts")
    return { feature: null, layer: "app" };
  return null;
}
function directive(file: ts.SourceFile, name: string): boolean {
  for (const statement of file.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    if (statement.expression.text === name) return true;
  }
  return false;
}
const has = (node: ts.Node, kind: ts.SyntaxKind) =>
  ts.canHaveModifiers(node) && Boolean(ts.getModifiers(node)?.some((item) => item.kind === kind));
function asyncExportName(statement: ts.Statement): string | null {
  if (
    !ts.isFunctionDeclaration(statement) ||
    !statement.name ||
    !has(statement, ts.SyntaxKind.AsyncKeyword) ||
    has(statement, ts.SyntaxKind.DefaultKeyword)
  )
    return null;
  return statement.name.text;
}

function actionExports(file: ts.SourceFile): Set<string> | null {
  if (!directive(file, "use server")) return null;
  const names = new Set<string>();
  for (const statement of file.statements) {
    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) return null;
    if (!has(statement, ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) continue;
    const name = asyncExportName(statement);
    if (name === null) return null;
    names.add(name);
  }
  return names.size ? names : null;
}
function literal(node: ts.Node | undefined): string | null {
  return node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    ? node.text
    : null;
}
function visitNodes(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => visitNodes(child, visit));
}

function importEdge(node: ts.ImportDeclaration): Edge {
  const clause = node.importClause;
  const bindings = clause?.namedBindings;
  const named = bindings && ts.isNamedImports(bindings) && !clause?.name ? bindings.elements : null;
  return {
    specifier: literal(node.moduleSpecifier),
    typeOnly: Boolean(
      clause?.isTypeOnly || (named?.length && named.every((item) => item.isTypeOnly)),
    ),
    names:
      named
        ?.filter((item) => !item.isTypeOnly)
        .map((item) => item.propertyName?.text ?? item.name.text) ?? null,
  };
}

function exportEdge(node: ts.ExportDeclaration): Edge {
  const clause = node.exportClause;
  const named = clause && ts.isNamedExports(clause) ? clause.elements : null;
  return {
    specifier: literal(node.moduleSpecifier),
    typeOnly: node.isTypeOnly || Boolean(named?.length && named.every((item) => item.isTypeOnly)),
    names: null,
  };
}

function isModuleCall(node: ts.Node): node is ts.CallExpression {
  if (!ts.isCallExpression(node)) return false;
  const { expression } = node;
  return (
    expression.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isIdentifier(expression) && expression.text === "require")
  );
}

function moduleEdge(node: ts.Node): Edge | null {
  if (ts.isImportDeclaration(node)) return importEdge(node);
  if (ts.isExportDeclaration(node) && node.moduleSpecifier) return exportEdge(node);
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))
    return {
      specifier: literal(node.moduleReference.expression),
      typeOnly: node.isTypeOnly,
      names: null,
    };
  if (ts.isImportTypeNode(node)) {
    const argument = ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined;
    return { specifier: literal(argument), typeOnly: true, names: null };
  }
  if (isModuleCall(node))
    return { specifier: literal(node.arguments[0]), typeOnly: false, names: null };
  return null;
}

function collectEdge(result: Edge[], node: ts.Node): void {
  const edge = moduleEdge(node);
  if (edge) result.push(edge);
}

function edges(file: ts.SourceFile): Edge[] {
  const result: Edge[] = [];
  visitNodes(file, collectEdge.bind(null, result));
  return result;
}
function reference(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    ts.isImportSpecifier(parent) ||
    ts.isExportSpecifier(parent) ||
    ts.isImportClause(parent) ||
    ts.isNamespaceImport(parent) ||
    (ts.isBindingElement(parent) && parent.propertyName === node)
  )
    return false;
  if ("name" in parent && parent.name === node && !ts.isShorthandPropertyAssignment(parent))
    return false;
  return true;
}

// The single reader of process.env (M4.1); validation stays in env-parse.ts. Elsewhere `process` may
// be used only through a direct, named, non-environment member, so aliases, computed keys and
// module imports cannot smuggle an environment read. instrumentation.ts may also read (never
// write) NEXT_RUNTIME, which Next.js inlines per runtime before any server module loads.
const ENV_READER = "server/env.ts";
const PROCESS_MEMBERS = new Set(["exit", "uptime", "memoryUsage"]);
const ENV_EXCEPTIONS: Record<string, readonly string[]> = {
  "instrumentation.ts": ["NEXT_RUNTIME"],
};
const ASSIGNMENTS = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
]);
function namedMember(parent: ts.Node, node: ts.Node): string | null {
  return ts.isPropertyAccessExpression(parent) && parent.expression === node
    ? parent.name.text
    : null;
}

function written(node: ts.Node): boolean {
  const parent = node.parent;
  return (
    (ts.isBinaryExpression(parent) &&
      parent.left === node &&
      (ASSIGNMENTS.has(parent.operatorToken.kind) ||
        (parent.operatorToken.kind >= ts.SyntaxKind.FirstCompoundAssignment &&
          parent.operatorToken.kind <= ts.SyntaxKind.LastCompoundAssignment))) ||
    ts.isDeleteExpression(parent) ||
    ts.isPrefixUnaryExpression(parent) ||
    ts.isPostfixUnaryExpression(parent)
  );
}

function processUse(node: ts.Identifier, rel: string): string | null {
  const member = namedMember(node.parent, node);
  if (member !== null && PROCESS_MEMBERS.has(member)) return null;
  if (member !== "env") return `process.${member ?? "*"}`;
  const variable = namedMember(node.parent.parent, node.parent);
  if (
    variable !== null &&
    ENV_EXCEPTIONS[rel]?.includes(variable) === true &&
    !written(node.parent.parent)
  )
    return null;
  return `process.env.${variable ?? "*"}`;
}

function collectEnvironmentUse(
  uses: string[],
  rel: string,
  ambient: (node: ts.Identifier) => boolean,
  node: ts.Node,
): void {
  if (!ts.isIdentifier(node) || !reference(node) || !ambient(node)) return;
  if (node.text === "process") {
    const use = processUse(node, rel);
    if (use !== null) uses.push(use);
  }
  if (node.text === "globalThis") {
    const member = namedMember(node.parent, node);
    if (member === null || member === "process") uses.push(`globalThis.${member ?? "*"}`);
  }
}

/** Each forbidden use of the process environment in a module, as a short description. */
function environmentUses(
  file: ts.SourceFile,
  rel: string,
  edges: readonly Edge[],
  ambient: (node: ts.Identifier) => boolean,
): string[] {
  const uses: string[] = [];
  for (const edge of edges)
    if (edge.specifier === "process" || edge.specifier === "node:process")
      uses.push(`import ${edge.specifier}`);
  visitNodes(file, collectEnvironmentUse.bind(null, uses, rel, ambient));
  return uses;
}

/** Presentation and kit modules over the line budget; dictionary data (shared/i18n) is exempt. */
function lengthProblems(parsed: ReadonlyMap<string, Module>, src: string, root: string): string[] {
  return [...parsed].flatMap(([file, module]) => {
    const rel = posix(path.relative(src, file));
    const layer = module.place?.layer;
    if (layer !== "presentation" && !/^shared\/(?:ui|kit)\//.test(rel)) return [];
    const lines = module.file.getLineStarts().length;
    return lines > PRESENTATION_MAX_LINES
      ? [
          `${posix(path.relative(root, file))}: ${layer} module has ${lines} lines (max ${PRESENTATION_MAX_LINES})`,
        ]
      : [];
  });
}

type Report = (message: string) => void;
type GraphEdge = { target: string; runtime: boolean; rpc: boolean };
type Graph = ReadonlyMap<string, GraphEdge[]>;
type Parsed = ReadonlyMap<string, Module>;
type Snapshot = {
  root: string;
  src: string;
  modules: ReadonlyMap<string, string>;
  parsed: Parsed;
  graph: Graph;
  checker: ts.TypeChecker;
};

function reportProblem(problems: string[], root: string, file: string, message: string): void {
  problems.push(`${posix(path.relative(root, file))}: ${message}`);
}

function parseModule(file: string, source: string, src: string, report: Report): Module {
  const ast = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const classification = place(src, file);
  if (!classification)
    report("feature modules must belong to a recognized layer; unknown source placement");
  const diagnostics = (ast as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] })
    .parseDiagnostics;
  for (const diagnostic of diagnostics)
    report(
      `invalid source syntax: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`,
    );
  if (/NEXT_PUBLIC_/.test(source)) report("NEXT_PUBLIC_* configuration is not used by this app");
  return {
    file: ast,
    place: classification,
    action: /\/app\/.+\/actions\.ts$/.test(posix(file)) && actionExports(ast) !== null,
    edges: edges(ast),
    client: directive(ast, "use client"),
  };
}

function typeChecker(modules: ReadonlyMap<string, string>, parsed: Parsed): ts.TypeChecker {
  const host = ts.createCompilerHost({ noResolve: true, noLib: true });
  host.getSourceFile = (file) => parsed.get(file)?.file;
  host.fileExists = (file) => parsed.has(file);
  host.readFile = (file) => modules.get(file);
  return ts
    .createProgram(
      [...parsed.keys()],
      { noResolve: true, noLib: true, target: ts.ScriptTarget.Latest },
      host,
    )
    .getTypeChecker();
}

function isLocalSymbol(parsed: Parsed, symbol: ts.Symbol | undefined): boolean {
  return (
    symbol?.declarations?.some((declaration) => parsed.has(declaration.getSourceFile().fileName)) ??
    false
  );
}

function isAmbient(snapshot: Snapshot, node: ts.Identifier): boolean {
  return !isLocalSymbol(snapshot.parsed, snapshot.checker.getSymbolAtLocation(node));
}

function pureLayer(layer: Layer): boolean {
  return layer === "domain" || layer === "application";
}

// Reject acquiring a global method as well as calling it through an alias.
const AMBIENT_METHODS = new Map([
  ["Date", "now"],
  ["performance", "now"],
  ["Math", "random"],
]);

function matchesAmbientBinding(owner: string, element: ts.BindingElement): boolean {
  if (element.dotDotDotToken) return false;
  const property = element.propertyName ?? element.name;
  if (ts.isIdentifier(property)) return AMBIENT_METHODS.get(owner) === property.text;
  const member = ts.isComputedPropertyName(property)
    ? literal(property.expression)
    : literal(property);
  return AMBIENT_METHODS.get(owner) === member;
}

function ambientBindingOwner(
  node: ts.VariableDeclaration | ts.ParameterDeclaration,
): ts.Identifier | null {
  const owner = node.initializer;
  if (!ts.isObjectBindingPattern(node.name) || !owner || !ts.isIdentifier(owner)) return null;
  if (node.name.elements.some(matchesAmbientBinding.bind(null, owner.text))) return owner;
  return null;
}

function ambientAccessOwner(
  node: ts.PropertyAccessExpression | ts.ElementAccessExpression,
): ts.Identifier | null {
  const owner = node.expression;
  if (!ts.isIdentifier(owner)) return null;
  const member = ts.isPropertyAccessExpression(node)
    ? node.name.text
    : literal(node.argumentExpression);
  return AMBIENT_METHODS.get(owner.text) === member ? owner : null;
}

function ambientClockOwner(node: ts.Node): ts.Identifier | null {
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
    return ambientAccessOwner(node);
  if (ts.isVariableDeclaration(node) || ts.isParameter(node)) return ambientBindingOwner(node);
  if (
    ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "Date" &&
    (node.arguments?.length ?? 0) === 0
  )
    return node.expression;
  return null;
}

function reportPurity(snapshot: Snapshot, layer: Layer, report: Report, node: ts.Node): void {
  if (ts.isIdentifier(node) && IMPURE.has(node.text) && reference(node)) {
    const symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? snapshot.checker.getShorthandAssignmentValueSymbol(node.parent)
      : snapshot.checker.getSymbolAtLocation(node);
    if (!isLocalSymbol(snapshot.parsed, symbol)) report(`${layer} must stay pure (${node.text})`);
  }
  const owner = ambientClockOwner(node);
  if (owner && isAmbient(snapshot, owner))
    report(`${layer} must stay pure (ambient clock or randomness)`);
}

function checkPackage(layer: Layer, specifier: string, report: Report): void {
  if (!BUILTINS.has(specifier) && !PACKAGES.has(packageRoot(specifier)))
    report(`undeclared package ${specifier}`);
  if (pureLayer(layer)) report(`${layer} may not import package ${specifier}`);
  if (layer === "presentation" && privatePackage(specifier))
    report(`presentation may not import ${specifier}`);
}

const MODULE_SUFFIXES = [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts"];

function resolveLocal(
  snapshot: Snapshot,
  file: string,
  specifier: string,
  report: Report,
): string | null {
  const isSubpath = specifier.startsWith("#");
  const mapped = isSubpath ? subpath(snapshot.root, specifier) : null;
  if (isSubpath && !mapped) {
    report(`unknown subpath import (${specifier})`);
    return null;
  }
  const target = mapped ?? path.resolve(path.dirname(file), specifier);
  if (path.isAbsolute(specifier) || !target.startsWith(`${snapshot.src}${path.sep}`)) {
    report(`imports outside src (${specifier})`);
    return null;
  }
  // A subpath import names its file exactly (Node and TypeScript add no extension).
  const candidates = mapped
    ? [target]
    : [
        target,
        ...MODULE_SUFFIXES.map((suffix) => `${target}${suffix}`),
        path.join(target, "index.ts"),
        path.join(target, "index.tsx"),
      ];
  const matches = candidates.filter((candidate) => snapshot.modules.has(candidate));
  if (matches.length === 1) return matches[0] ?? null;
  report(`${matches.length ? "ambiguous" : "unresolved"} local target (${specifier})`);
  return null;
}

function checkResource(
  src: string,
  resolved: string,
  layer: Layer,
  specifier: string,
  report: Report,
): void {
  if (!LEAF.test(resolved)) report(`unsupported local resource (${specifier})`);
  const resourcePlace = place(src, resolved);
  if (!resourcePlace || !ALLOWED[layer].includes(resourcePlace.layer))
    report(`resource violates layer boundary (${specifier})`);
}

function isActionRpc(layer: Layer, edge: Edge, target: Module): boolean {
  if (layer !== "presentation" && layer !== "app") return false;
  if (edge.typeOnly || !target.action || edge.names === null || edge.names.length === 0)
    return false;
  const exported = actionExports(target.file);
  return edge.names.every((name) => exported?.has(name));
}

function checkLayers(
  from: Place,
  to: Place,
  specifier: string,
  typeOnly: boolean,
  rpc: boolean,
  report: Report,
): void {
  if (!rpc && !ALLOWED[from.layer].includes(to.layer))
    report(`${from.layer} may not import ${to.layer} (${specifier})`);
  else if (from.feature && to.feature && from.feature !== to.feature)
    report(`feature ${from.feature} may not import feature ${to.feature} (${specifier})`);
  if (from.layer === "presentation" && to.layer === "application" && !typeOnly)
    report("presentation may only import application types");
}

function checkEdge(
  snapshot: Snapshot,
  file: string,
  from: Place,
  edge: Edge,
  report: Report,
): void {
  const { specifier, typeOnly } = edge;
  if (!specifier) {
    report("computed module specifier is not allowed");
    return;
  }
  if (!specifier.startsWith("#") && !specifier.startsWith(".") && !path.isAbsolute(specifier)) {
    checkPackage(from.layer, specifier, report);
    return;
  }
  const resolved = resolveLocal(snapshot, file, specifier, report);
  if (!resolved) return;
  const outgoing = snapshot.graph.get(file);
  if (!CODE.test(resolved)) {
    checkResource(snapshot.src, resolved, from.layer, specifier, report);
    outgoing?.push({ target: resolved, runtime: !typeOnly, rpc: false });
    return;
  }
  const to = snapshot.parsed.get(resolved);
  if (!to?.place) {
    report(`dependency has unknown source placement (${specifier})`);
    return;
  }
  const rpc = isActionRpc(from.layer, edge, to);
  outgoing?.push({ target: resolved, runtime: !typeOnly, rpc });
  checkLayers(from, to.place, specifier, typeOnly, rpc, report);
}

function checkModule(snapshot: Snapshot, file: string, module: Module, report: Report): void {
  const rel = posix(path.relative(snapshot.src, file));
  if (rel !== ENV_READER) {
    const ambient = isAmbient.bind(null, snapshot);
    for (const use of environmentUses(module.file, rel, module.edges, ambient))
      report(
        `process.env is read only in src/${ENV_READER}; elsewhere only process.exit, uptime and memoryUsage (${use})`,
      );
  }
  const from = module.place;
  if (!from) return;
  if (pureLayer(from.layer))
    visitNodes(module.file, reportPurity.bind(null, snapshot, from.layer, report));
  for (const edge of module.edges) checkEdge(snapshot, file, from, edge, report);
}

type CycleTraversal = {
  graph: Graph;
  src: string;
  visiting: Set<string>;
  visited: Set<string>;
  report: (file: string, message: string) => void;
};

// All source edges count for cycles, including type-only edges; RPC changes runtime reachability only.
function cycle(traversal: CycleTraversal, file: string, chain: string[]): void {
  const { graph, src, visiting, visited, report } = traversal;
  if (visiting.has(file)) {
    report(
      file,
      `dependency cycle: ${[...chain, file].map((name) => posix(path.relative(src, name))).join(" -> ")}`,
    );
    return;
  }
  if (visited.has(file)) return;
  visiting.add(file);
  for (const edge of graph.get(file) ?? []) cycle(traversal, edge.target, [...chain, file]);
  visiting.delete(file);
  visited.add(file);
}

function reportPrivateEnvironment(snapshot: Snapshot, report: Report, node: ts.Node): void {
  if (
    ts.isIdentifier(node) &&
    (node.text === "process" || node.text === "globalThis") &&
    reference(node) &&
    isAmbient(snapshot, node)
  )
    report("client runtime accesses process/global environment");
}

function client(snapshot: Snapshot, file: string, seen: Set<string>, report: Report): void {
  if (seen.has(file)) return;
  seen.add(file);
  const current = snapshot.parsed.get(file);
  if (place(snapshot.src, file)?.layer === "server")
    report(
      `client runtime reaches private server module ${posix(path.relative(snapshot.src, file))}`,
    );
  if (!current) return;
  visitNodes(current.file, reportPrivateEnvironment.bind(null, snapshot, report));
  for (const edge of current.edges)
    if (!edge.typeOnly && edge.specifier && privatePackage(edge.specifier))
      report(`client runtime reaches server package ${edge.specifier}`);
  for (const edge of snapshot.graph.get(file) ?? [])
    if (edge.runtime && !edge.rpc) client(snapshot, edge.target, seen, report);
}

/** Analyze snapshots only: fixture modules are parsed, never imported or executed. */
export function checkBoundaries(modules: ReadonlyMap<string, string>, root: string): string[] {
  const src = path.join(root, "src");
  const problems: string[] = [];
  const parsed = new Map<string, Module>();
  const graph = new Map<string, GraphEdge[]>();
  const report = reportProblem.bind(null, problems, root);
  for (const [file, source] of modules) {
    if (!CODE.test(file)) continue;
    parsed.set(file, parseModule(file, source, src, report.bind(null, file)));
    graph.set(file, []);
  }

  const snapshot = { root, src, modules, parsed, graph, checker: typeChecker(modules, parsed) };
  for (const [file, module] of parsed) checkModule(snapshot, file, module, report.bind(null, file));

  const cycles = { graph, src, visiting: new Set<string>(), visited: new Set<string>(), report };
  for (const file of parsed.keys()) cycle(cycles, file, []);
  for (const [entry, module] of parsed)
    if (module.client) client(snapshot, entry, new Set<string>(), report.bind(null, entry));

  problems.push(...lengthProblems(parsed, src, root));
  return [...new Set(problems)].sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = walk(path.join(ROOT, "src"));
  const problems = checkBoundaries(
    new Map(files.map((file) => [file, readFileSync(file, "utf8")])),
    ROOT,
  );
  for (const problem of problems) console.error(problem);
  console.log(
    `Boundaries: ${files.filter((file) => CODE.test(file)).length} modules checked, ${problems.length} violations.`,
  );
  if (problems.length) process.exitCode = 1;
}
