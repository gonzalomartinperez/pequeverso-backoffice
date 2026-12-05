// Kit lock (design playbook section 6): `kit.lock.json` records the sha256 of every file the
// sibling backoffice consumes (the owned kit, the structure token pack and the helpers it needs).
//   node scripts/sync-kit.ts            rewrite the lock from the working tree
//   node scripts/sync-kit.ts --check    fail on drift (runs in `npm test`)
//   node scripts/sync-kit.ts --export <dir>   copy the kit files into <dir> (for the upstream PR)
// Files listed in `kit.exceptions.json` may differ from the lock; each entry needs a reason.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
export const LOCK_PATH = path.join(root, "kit.lock.json");
const EXCEPTIONS_PATH = path.join(root, "kit.exceptions.json");

/** Shared files: the kit itself plus its two runtime dependencies. `atelier` and theme.css stay per repo. */
const SHARED = [
  /^src\/shared\/kit\//,
  /^src\/shared\/tokens\/structure\.tokens\.json$/,
  /^src\/shared\/lib\/cn\.ts$/,
];

// `files` is a list of `{ path, sha256 }` rather than a path-to-hash map: a "path": "<hex>" line that
// names a file with "tokens" in it is reported by gitleaks as a generic API key.
export type Lock = { version: 1; kitHash: string; files: { path: string; sha256: string }[] };

export function sharedFiles(): string[] {
  return execFileSync("git", ["ls-files", "src/shared"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter((file) => SHARED.some((pattern) => pattern.test(file)))
    .sort();
}

const sha = (file: string) =>
  createHash("sha256")
    .update(readFileSync(path.join(root, file)))
    .digest("hex");

export function buildLock(files: string[] = sharedFiles()): Lock {
  const entries = files.map((file) => ({ path: file, sha256: sha(file) }));
  const kitHash = createHash("sha256").update(JSON.stringify(entries)).digest("hex");
  return { version: 1, kitHash, files: entries };
}

export function exceptions(): { file: string; reason: string }[] {
  return existsSync(EXCEPTIONS_PATH) ? JSON.parse(readFileSync(EXCEPTIONS_PATH, "utf8")) : [];
}

/** Drift messages between a lock and the working tree; exceptions with a reason are tolerated. */
export function diffLock(lock: Lock, current: Lock, allowed = exceptions()): string[] {
  const tolerated = new Set(allowed.filter((e) => e.reason.trim().length > 10).map((e) => e.file));
  const locked = new Map(lock.files.map((entry) => [entry.path, entry.sha256]));
  const now = new Map(current.files.map((entry) => [entry.path, entry.sha256]));
  const errors: string[] = [];
  for (const [file, hash] of now) {
    if (!locked.has(file)) errors.push(`kit file not in the lock: ${file}`);
    else if (locked.get(file) !== hash && !tolerated.has(file))
      errors.push(`kit file changed: ${file}`);
  }
  for (const file of locked.keys())
    if (!now.has(file) && !tolerated.has(file)) errors.push(`kit file removed: ${file}`);
  for (const entry of allowed)
    if (entry.reason.trim().length <= 10) errors.push(`exception without a reason: ${entry.file}`);
  return errors;
}

export function readLock(): Lock {
  return JSON.parse(readFileSync(LOCK_PATH, "utf8")) as Lock;
}

function main(args: string[]): number {
  if (args[0] === "--check") {
    const errors = diffLock(readLock(), buildLock());
    for (const error of errors) console.error(error);
    if (errors.length > 0) console.error("run `node scripts/sync-kit.ts` and commit kit.lock.json");
    return errors.length === 0 ? 0 : 1;
  }
  if (args[0] === "--export") {
    const target = args[1];
    if (!target) {
      console.error("usage: --export <dir>");
      return 2;
    }
    for (const file of sharedFiles()) {
      mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
      cpSync(path.join(root, file), path.join(target, file));
    }
    cpSync(LOCK_PATH, path.join(target, "kit.lock.json"));
    return 0;
  }
  writeFileSync(LOCK_PATH, `${JSON.stringify(buildLock(), null, 2)}\n`);
  console.log(`wrote kit.lock.json`);
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
