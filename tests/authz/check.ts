import { readFileSync } from "node:fs";
import path from "node:path";
import type { SurfaceEntry } from "../../scripts/authz-surface.ts";
import { type Action, can } from "../../src/features/auth/domain/access.ts";
import { PUBLIC_MUTATIONS, type Row } from "./matrix.ts";

const ROLES = ["owner", "viewer"] as const;
const SESSION = new Set<string>(["manage_access", "read_operations"]);

export type CheckOptions = {
  /** Mutating ids allowed without a session guard or Better Auth. Default: `PUBLIC_MUTATIONS`. */
  publicMutations?: Readonly<Record<string, string>>;
  /** Reads a project file for the coverage check; null when absent. Default: from `root`. */
  read?: (file: string) => string | null;
  root?: string;
};

function defaultReader(root: string) {
  return (file: string) => {
    try {
      return readFileSync(path.join(root, file), "utf8");
    } catch {
      return null;
    }
  };
}

/** An allowlisted public mutation needs its own (non-inherited) entry with a non-blank reason. */
const allowedMutation = (list: Readonly<Record<string, string>>, id: string) =>
  Object.hasOwn(list, id) && Boolean(list[id]?.trim());

/** Roles for which every guard in the list passes (the entry's effective audience). */
const audience = (guards: readonly string[]) =>
  ROLES.filter((role) => guards.every((guard) => can(role, guard as Action)));

/** Duplicates and set differences between the enumerated surface and the matrix rows. */
function checkIdentities(surface: readonly SurfaceEntry[], matrix: readonly Row[]): string[] {
  const problems: string[] = [];
  const ids = surface.map((entry) => entry.id);
  for (const id of new Set(ids.filter((id, index) => ids.indexOf(id) !== index)))
    problems.push(`duplicate surface id: ${id}`);
  const rows = new Set<string>();
  for (const row of matrix) {
    if (rows.has(row.id)) problems.push(`duplicate matrix row: ${row.id}`);
    rows.add(row.id);
  }
  const found = new Set(ids);
  for (const id of found) if (!rows.has(id)) problems.push(`unlisted: ${id}`);
  for (const id of rows) if (!found.has(id)) problems.push(`stale: ${id}`);
  return problems;
}

/** The guard a session-gated entry runs in its source must equal the guard its row lists. */
function checkSessionGuard(entry: SurfaceEntry, row: Row): string[] {
  const at = entry.id;
  if (entry.reexport) return [`${at}: guard cannot be verified through a re-export`];
  if (entry.guards.length === 0)
    return [
      `${at}: no verified requireActor guard: make \`await requireActor("<literal>")\` (imported from src/server/auth) the first statement of the function body; only directives and call-free const declarations may precede it`,
    ];
  if (entry.guards.includes("?")) return [`${at}: requireActor needs a literal action`];
  const problems: string[] = [];
  const wanted = ROLES.filter((role) => can(role, row.guard as Action));
  if (audience(entry.guards).join() !== wanted.join())
    problems.push(`${at}: source guards ${entry.guards} do not match ${row.guard}`);
  if (entry.kind === "action" && entry.guards.join() !== row.guard)
    problems.push(`${at}: an action must re-check exactly ${row.guard}, found ${entry.guards}`);
  return problems;
}

/** What the source of one entry must show for the guard its row declares. */
function checkRowGuard(entry: SurfaceEntry, row: Row): string[] {
  const at = entry.id;
  if (row.guard === "public")
    return entry.guards.length > 0 ? [`${at}: listed public but runs ${entry.guards}`] : [];
  if (row.guard === "better-auth" || row.guard === "bearer-token")
    return entry.markers.includes(row.guard)
      ? []
      : [`${at}: no recognizable ${row.guard} check in the source`];
  return checkSessionGuard(entry, row);
}

/** Mutating entries need a session guard or Better Auth, unless allowlisted with a reason. */
function checkMutation(entry: SurfaceEntry, row: Row, options: CheckOptions): string[] {
  const at = entry.id;
  const problems: string[] = [];
  if (
    entry.mutating &&
    (row.guard === "public" || row.guard === "bearer-token") &&
    !allowedMutation(options.publicMutations ?? PUBLIC_MUTATIONS, at)
  )
    problems.push(
      `${at}: mutating entry must call requireActor or delegate to Better Auth (listed ${row.guard}); allowlist it in PUBLIC_MUTATIONS with a reason only if it truly needs no session`,
    );
  if (SESSION.has(row.guard) && entry.kind === "route" && entry.markers.length > 0)
    problems.push(`${at}: mixes session guard and ${entry.markers}`);
  return problems;
}

/** The covering test named by the row must exist and mention its needle. */
function checkCoverage(
  entry: SurfaceEntry,
  row: Row,
  read: (file: string) => string | null,
): string[] {
  if (row.covers === "static-only") return [];
  const at = entry.id;
  const text = read(row.covers.file);
  if (text === null) return [`${at}: covering test ${row.covers.file} does not exist`];
  if (!text.includes(row.covers.needle))
    return [`${at}: ${row.covers.file} never mentions ${row.covers.needle}`];
  return [];
}

/**
 * Every disagreement between the enumerated surface and the matrix; empty means in sync.
 * Guards count only when verified (awaited, unconditional, top-level); a layout never covers a page.
 */
export function checkGuards(
  surface: readonly SurfaceEntry[],
  matrix: readonly Row[],
  options: CheckOptions = {},
): string[] {
  const read = options.read ?? defaultReader(options.root ?? process.cwd());
  const problems = checkIdentities(surface, matrix);
  const rows = new Map(matrix.map((row) => [row.id, row]));
  for (const entry of surface) {
    for (const problem of entry.problems) problems.push(`${entry.id}: ${problem}`);
    const row = rows.get(entry.id);
    if (!row) continue;
    problems.push(
      ...checkRowGuard(entry, row),
      ...checkMutation(entry, row, options),
      ...checkCoverage(entry, row, read),
    );
  }
  return problems;
}
