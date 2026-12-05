import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildLock, diffLock, type Lock, readLock, sharedFiles } from "../../scripts/sync-kit.ts";

const lockFiles = (map: Record<string, string>) =>
  Object.entries(map).map(([path, sha256]) => ({ path, sha256 }));

describe("kit lock", () => {
  it("matches the working tree (run `node scripts/sync-kit.ts` after editing the kit)", () => {
    assert.deepEqual(diffLock(readLock(), buildLock(), []), []);
  });

  it("covers the kit, the structure pack and cn, and never the per-repo files", () => {
    const files = sharedFiles();
    assert.ok(files.includes("src/shared/kit/button.tsx"));
    assert.ok(files.includes("src/shared/tokens/structure.tokens.json"));
    assert.ok(files.includes("src/shared/lib/cn.ts"));
    assert.ok(
      !files.some((f) => f.includes("atelier") || f.endsWith("theme.css") || f.includes("i18n")),
    );
  });

  it("reports a changed, an added and a removed file (negative fixtures)", () => {
    const base: Lock = { version: 1, kitHash: "x", files: lockFiles({ a: "1", b: "2" }) };
    assert.deepEqual(diffLock(base, { ...base, files: lockFiles({ a: "9", b: "2" }) }, []), [
      "kit file changed: a",
    ]);
    assert.deepEqual(
      diffLock(base, { ...base, files: lockFiles({ a: "1", b: "2", c: "3" }) }, []),
      ["kit file not in the lock: c"],
    );
    assert.deepEqual(diffLock(base, { ...base, files: lockFiles({ a: "1" }) }, []), [
      "kit file removed: b",
    ]);
  });

  it("tolerates an excepted file only with a real reason", () => {
    const base: Lock = { version: 1, kitHash: "x", files: lockFiles({ a: "1" }) };
    const drifted: Lock = { ...base, files: lockFiles({ a: "2" }) };
    assert.deepEqual(
      diffLock(base, drifted, [{ file: "a", reason: "local density tweak, upstream later" }]),
      [],
    );
    assert.deepEqual(diffLock(base, drifted, [{ file: "a", reason: "" }]), [
      "kit file changed: a",
      "exception without a reason: a",
    ]);
  });
});
