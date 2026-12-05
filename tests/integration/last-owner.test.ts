// Last-owner protection under concurrency (PostgreSQL): two owners removing each other at the same
// moment must never leave the backoffice without an owner. Needs TEST_DATABASE_URL.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import pg from "pg";
import { migrate } from "../../scripts/db-migrate.ts";
import { nodeSecrets } from "../../src/features/auth/adapters/node-secrets.ts";
import { PostgresAccessStore } from "../../src/features/auth/adapters/postgres-access-store.ts";
import {
  type AccessDeps,
  type Actor,
  removeMember,
} from "../../src/features/auth/application/access.ts";
import { assertDisposableDatabase } from "../../src/server/fixture-safety.ts";

const rawUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const baseUrl = rawUrl ? assertDisposableDatabase(rawUrl, false) : undefined;

describe("last-owner protection (PostgreSQL)", {
  skip: !baseUrl && "TEST_DATABASE_URL not set",
}, () => {
  const database = `bo_test_${randomBytes(4).toString("hex")}`;
  let admin: pg.Client;
  let pool: pg.Pool;
  let deps: AccessDeps;

  async function seedOwner(key: string): Promise<Actor> {
    const id = `u-${key}-${randomBytes(3).toString("hex")}`;
    const email = `${key}-${randomBytes(2).toString("hex")}@example.test`;
    await pool.query(
      `INSERT INTO auth_user (id, name, email, "emailVerified", role) VALUES ($1, $1, $2, true, 'owner')`,
      [id, email],
    );
    return { id, email, role: "owner" };
  }
  const owners = async () =>
    Number(
      (await pool.query<{ n: string }>("SELECT count(*) AS n FROM auth_user WHERE role = 'owner'"))
        .rows[0]?.n,
    );

  before(async () => {
    admin = new pg.Client({ connectionString: baseUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${database}`);
    const url = new URL(baseUrl ?? "");
    url.pathname = `/${database}`;
    await migrate(url.toString(), path.resolve(import.meta.dirname, "../../migrations"));
    pool = new pg.Pool({ connectionString: url.toString() });
    pool.on("error", () => undefined);
    // No configured owner: only the last-owner rule stands between the two removals.
    deps = {
      store: new PostgresAccessStore(pool),
      secrets: nodeSecrets,
      clock: { now: () => new Date() },
      ownerEmail: null,
    };
  });

  after(async () => {
    await pool?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin?.end();
  });

  it("two owners removing each other at once leave exactly one owner", async () => {
    for (let round = 0; round < 10; round++) {
      await pool.query("DELETE FROM auth_user");
      const a = await seedOwner("a");
      const b = await seedOwner("b");
      const results = await Promise.allSettled([
        removeMember(deps, a, b.id),
        removeMember(deps, b, a.id),
      ]);
      assert.equal(await owners(), 1, `round ${round}: one owner remains`);
      assert.ok(
        results.every((result) => result.status === "fulfilled"),
        "a refused removal is a result, never a thrown deadlock",
      );
      const ok = results.filter((r) => r.status === "fulfilled" && r.value.ok);
      assert.equal(ok.length, 1, "exactly one removal succeeds");
    }
  });

  it("the store itself refuses to delete the only owner for a stale actor", async () => {
    await pool.query("DELETE FROM auth_user");
    const sole = await seedOwner("sole");
    assert.equal(await deps.store.removeMember(sole.id, sole.id, new Date()), null);
    assert.equal(await owners(), 1);
  });
});
