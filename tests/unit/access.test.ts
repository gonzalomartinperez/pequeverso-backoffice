import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nodeSecrets } from "../../src/features/auth/adapters/node-secrets.ts";
import {
  type AccessDeps,
  type Actor,
  type AdmissionDeps,
  admitSignUp,
  decide,
  inspectInvitation,
  inviteMember,
  removeMember,
  resolveActor,
  revokeInvitation,
} from "../../src/features/auth/application/access.ts";
import type {
  AccessStore,
  Member,
  NewInvitation,
} from "../../src/features/auth/application/ports.ts";
import {
  can,
  type InvitationRecord,
  invitationState,
  normalizeEmail,
  type Role,
  routeSignUp,
} from "../../src/features/auth/domain/access.ts";

type Audit = { action: string; actorId: string | null; subjectId: string };

/** In-memory AccessStore with the same transactional semantics as the PostgreSQL adapter. */
class MemoryStore implements AccessStore {
  invitations: (InvitationRecord & { digest: string })[] = [];
  members: Member[] = [];
  audits: Audit[] = [];
  private owner(id: string) {
    return this.members.some((m) => m.id === id && m.role === "owner");
  }
  async createInvitation(i: NewInvitation) {
    if (!this.owner(i.createdBy)) return "forbidden" as const;
    for (const open of this.invitations)
      if (open.email === i.email && !open.acceptedAt && !open.revokedAt)
        open.revokedAt = i.createdAt;
    this.invitations.push({ ...i, digest: i.tokenDigest, acceptedAt: null, revokedAt: null });
    this.audits.push({ action: "invitation_created", actorId: i.createdBy, subjectId: i.id });
    return "created" as const;
  }
  async invitationByDigest(digest: string) {
    return this.invitations.find((i) => i.digest === digest) ?? null;
  }
  async consumeInvitation(
    digest: string,
    email: string,
    now: Date,
  ): Promise<{ id: string; role: Role } | null> {
    const i = this.invitations.find((x) => x.digest === digest);
    if (!i || i.email !== email || i.acceptedAt || i.revokedAt || i.expiresAt <= now) return null;
    i.acceptedAt = now;
    this.audits.push({ action: "invitation_accepted", actorId: null, subjectId: i.id });
    return { id: i.id, role: i.role };
  }
  async revokeInvitation(id: string, actorId: string, now: Date) {
    if (!this.owner(actorId)) return false;
    const i = this.invitations.find((x) => x.id === id && !x.acceptedAt && !x.revokedAt);
    if (!i) return false;
    i.revokedAt = now;
    this.audits.push({ action: "invitation_revoked", actorId, subjectId: id });
    return true;
  }
  async listInvitations() {
    return this.invitations;
  }
  async listMembers() {
    return this.members;
  }
  async memberByEmail(email: string) {
    return this.members.find((m) => m.email === email) ?? null;
  }
  async memberRole(id: string) {
    return this.members.find((m) => m.id === id)?.role ?? null;
  }
  async removeMember(id: string, actorId: string) {
    if (!this.owner(actorId)) return null;
    const m = this.members.find((x) => x.id === id) ?? null;
    this.members = this.members.filter((x) => x.id !== id);
    if (m) this.audits.push({ action: "member_removed", actorId, subjectId: id });
    return m;
  }
}

function setup(now = new Date("2026-10-05T12:00:00Z")) {
  const store = new MemoryStore();
  const clock = { now: () => now };
  const deps: AccessDeps & AdmissionDeps = {
    store,
    invitations: store,
    secrets: nodeSecrets,
    clock,
    ownerEmail: "Owner@Example.test",
  };
  const owner = { id: "u-owner", email: "owner@example.test", role: "owner" as const };
  store.members.push({ ...owner, createdAt: now, providers: ["google"], activeSessions: 1 });
  return { store, deps, owner, clock };
}

describe("access domain", () => {
  it("normalizes e-mails without provider-specific folding", () => {
    assert.equal(normalizeEmail("  Ana@Example.COM "), "ana@example.com");
    assert.equal(normalizeEmail("ana+ops@example.com"), "ana+ops@example.com");
    assert.equal(normalizeEmail("not-an-email"), null);
    assert.equal(normalizeEmail("a@b"), null);
  });

  it("grants actions by role only", () => {
    assert.equal(can("owner", "manage_access"), true);
    assert.equal(can("viewer", "manage_access"), false);
    assert.equal(can("viewer", "read_operations"), true);
    assert.equal(can(null, "read_operations"), false);
  });

  it("routes the configured owner, requires verification and an invitation for everyone else", () => {
    const owner = "owner@example.test";
    assert.deepEqual(
      routeSignUp({ email: "OWNER@example.test", emailVerified: true, ownerEmail: owner }, false),
      { kind: "owner" },
    );
    assert.deepEqual(
      routeSignUp({ email: owner, emailVerified: false, ownerEmail: owner }, false),
      {
        kind: "denied",
        reason: "email_unverified",
      },
    );
    // Sharing the owner's domain grants nothing.
    assert.deepEqual(
      routeSignUp({ email: "other@example.test", emailVerified: true, ownerEmail: owner }, false),
      {
        kind: "denied",
        reason: "not_invited",
      },
    );
    assert.deepEqual(
      routeSignUp({ email: "x@example.test", emailVerified: true, ownerEmail: null }, true),
      {
        kind: "invitation",
        email: "x@example.test",
      },
    );
  });

  it("derives invitation state with revocation and acceptance taking precedence over expiry", () => {
    const base: InvitationRecord = {
      id: "i",
      email: "a@b.co",
      role: "viewer",
      createdAt: new Date(0),
      expiresAt: new Date(1000),
      acceptedAt: null,
      revokedAt: null,
    };
    assert.equal(invitationState(base, new Date(500)), "pending");
    assert.equal(invitationState(base, new Date(1000)), "expired");
    assert.equal(
      invitationState({ ...base, acceptedAt: new Date(10) }, new Date(5000)),
      "accepted",
    );
    assert.equal(invitationState({ ...base, revokedAt: new Date(10) }, new Date(5000)), "revoked");
  });
});

describe("access use cases", () => {
  it("bootstraps the configured owner without an invitation", async () => {
    const { deps } = setup();
    assert.deepEqual(
      await admitSignUp(deps, { email: "owner@example.test", emailVerified: true }, null),
      {
        allowed: true,
        role: "owner",
        via: "owner",
      },
    );
  });

  it("rejects an unverified owner e-mail and uninvited identities", async () => {
    const { deps } = setup();
    assert.equal(
      (await admitSignUp(deps, { email: "owner@example.test", emailVerified: false }, null))
        .allowed,
      false,
    );
    assert.deepEqual(
      await admitSignUp(deps, { email: "colleague@example.test", emailVerified: true }, null),
      {
        allowed: false,
        reason: "not_invited",
      },
    );
  });

  it("admits an invited e-mail once, with the invited role, and records the acceptance", async () => {
    const { deps, owner, store } = setup();
    const invite = await inviteMember(deps, owner, "Ana@Example.test", "viewer");
    assert.equal(invite.ok, true);
    if (!invite.ok) return;
    assert.match(invite.token, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(!store.invitations.some((i) => i.digest === invite.token), "only a digest is stored");
    assert.deepEqual(
      await admitSignUp(deps, { email: "ana@example.test", emailVerified: true }, invite.token),
      {
        allowed: true,
        role: "viewer",
        via: "invitation",
      },
    );
    assert.deepEqual(
      await admitSignUp(deps, { email: "ana@example.test", emailVerified: true }, invite.token),
      {
        allowed: false,
        reason: "invitation_invalid",
      },
    );
    assert.deepEqual(store.audits, [
      { action: "invitation_created", actorId: "u-owner", subjectId: invite.invitation.id },
      { action: "invitation_accepted", actorId: null, subjectId: invite.invitation.id },
    ]);
    // The audit never holds e-mails or tokens.
    assert.ok(!JSON.stringify(store.audits).includes("@"));
  });

  it("refuses an invitation presented by a different e-mail or after expiry or revocation", async () => {
    const { deps, owner, clock } = setup();
    const invite = await inviteMember(deps, owner, "ana@example.test", "owner");
    if (!invite.ok) throw new Error("invite failed");
    assert.equal(
      (await admitSignUp(deps, { email: "eve@example.test", emailVerified: true }, invite.token))
        .allowed,
      false,
    );
    // Still usable by the right person afterwards: a wrong e-mail does not consume it.
    assert.equal((await inspectInvitation(deps, invite.token)).state, "pending");

    const later = {
      ...deps,
      clock: { now: () => new Date(clock.now().getTime() + 49 * 3_600_000) },
    };
    assert.equal(
      (await admitSignUp(later, { email: "ana@example.test", emailVerified: true }, invite.token))
        .allowed,
      false,
    );
    assert.equal((await inspectInvitation(later, invite.token)).state, "invalid");

    const second = await inviteMember(deps, owner, "bob@example.test", "viewer");
    if (!second.ok) throw new Error("invite failed");
    assert.equal(await revokeInvitation(deps, owner, second.invitation.id), true);
    assert.equal(
      (await admitSignUp(deps, { email: "bob@example.test", emailVerified: true }, second.token))
        .allowed,
      false,
    );
  });

  it("a new invitation supersedes the previous open one for the same e-mail", async () => {
    const { deps, owner } = setup();
    const first = await inviteMember(deps, owner, "ana@example.test", "viewer");
    const second = await inviteMember(deps, owner, "ana@example.test", "viewer");
    if (!first.ok || !second.ok) throw new Error("invite failed");
    assert.equal((await inspectInvitation(deps, first.token)).state, "invalid");
    assert.equal((await inspectInvitation(deps, second.token)).state, "pending");
  });

  it("ignores malformed tokens without touching storage", async () => {
    const { deps } = setup();
    assert.equal((await inspectInvitation(deps, "../../etc")).state, "invalid");
    assert.equal(
      (await admitSignUp(deps, { email: "a@example.test", emailVerified: true }, "short")).allowed,
      false,
    );
  });

  it("only owners invite, revoke or remove; viewers are refused", async () => {
    const { deps, store, clock } = setup();
    const viewer = { id: "u-v", email: "v@example.test", role: "viewer" as const };
    store.members.push({
      ...viewer,
      createdAt: clock.now(),
      providers: ["github"],
      activeSessions: 1,
    });
    assert.deepEqual(await inviteMember(deps, viewer, "x@example.test", "viewer"), {
      ok: false,
      reason: "forbidden",
    });
    assert.deepEqual(await removeMember(deps, viewer, "u-owner"), {
      ok: false,
      reason: "forbidden",
    });
  });

  it("refuses inviting existing members or the configured owner", async () => {
    const { deps, owner } = setup();
    assert.deepEqual(await inviteMember(deps, owner, "owner@example.test", "viewer"), {
      ok: false,
      reason: "is_owner",
    });
    assert.deepEqual(await inviteMember(deps, owner, "nope", "viewer"), {
      ok: false,
      reason: "invalid_email",
    });
  });

  it("revokes access by removing the account; the configured owner and oneself are protected", async () => {
    const { deps, owner, store, clock } = setup();
    store.members.push({
      id: "u-v",
      email: "v@example.test",
      role: "viewer",
      createdAt: clock.now(),
      providers: [],
      activeSessions: 2,
    });
    store.members.push({
      id: "u-o2",
      email: "owner@example.test",
      role: "owner",
      createdAt: clock.now(),
      providers: [],
      activeSessions: 0,
    });
    assert.deepEqual(await removeMember(deps, owner, owner.id), { ok: false, reason: "self" });
    store.members.push({
      id: "u-other",
      email: "o3@example.test",
      role: "owner",
      createdAt: clock.now(),
      providers: [],
      activeSessions: 0,
    });
    assert.deepEqual(await removeMember(deps, { ...owner, id: "u-other" }, "u-o2"), {
      ok: false,
      reason: "configured_owner",
    });
    const removed = await removeMember(deps, owner, "u-v");
    assert.equal(removed.ok, true);
    assert.equal(
      await resolveActor(deps, { userId: "u-v", email: "v@example.test", emailVerified: true }),
      null,
    );
  });

  it("re-checks the actor's role inside the store: a demoted owner cannot act on a stale role", async () => {
    const { deps, store } = setup();
    store.members[0] = { ...(store.members[0] as Member), role: "viewer" };
    const stale = { id: "u-owner", email: "owner@example.test", role: "owner" as const };
    assert.deepEqual(await inviteMember(deps, stale, "x@example.test", "viewer"), {
      ok: false,
      reason: "forbidden",
    });
    assert.equal(store.invitations.length, 0);
  });

  it("re-reads the role on every request", async () => {
    const { deps, store } = setup();
    const session = { userId: "u-owner", email: "owner@example.test", emailVerified: true };
    assert.equal((await resolveActor(deps, session))?.role, "owner");
    assert.equal(await resolveActor(deps, { ...session, emailVerified: false }), null);
    store.members[0] = { ...(store.members[0] as Member), role: "viewer" };
    assert.equal((await resolveActor(deps, session))?.role, "viewer");
    assert.equal(await resolveActor(deps, null), null);
  });

  it("carries the cleaned provider name on the actor, and nothing when there is none", async () => {
    const { deps } = setup();
    const session = { userId: "u-owner", email: "owner@example.test", emailVerified: true };
    assert.deepEqual(await resolveActor(deps, { ...session, name: " Ana\u202e  Pérez " }), {
      id: "u-owner",
      email: "owner@example.test",
      role: "owner",
      name: "Ana Pérez",
    });
    for (const name of [undefined, null, "", "\u200b", 42])
      assert.deepEqual(await resolveActor(deps, { ...session, name }), {
        id: "u-owner",
        email: "owner@example.test",
        role: "owner",
      });
  });
});

describe("decide", () => {
  it("no actor means sign in, a role without the permission is forbidden", () => {
    const viewer = { id: "v", email: "v@example.test", role: "viewer" as const };
    const owner = { ...viewer, role: "owner" as const };
    assert.deepEqual(decide(null, "read_operations"), {
      allowed: false,
      reason: "unauthenticated",
    });
    assert.deepEqual(decide(viewer, "manage_access"), { allowed: false, reason: "forbidden" });
    assert.deepEqual(decide(viewer, "read_operations"), { allowed: true, actor: viewer });
    assert.deepEqual(decide(owner, "manage_access"), { allowed: true, actor: owner });
  });
});

// Guard clauses, one by one, with a store that fails the test if it is reached when it must not be:
// a mutant that skips a guard (or flips it) then reaches the store and is caught.
describe("access guard clauses", () => {
  const boom = (name: string) => async () => {
    throw new Error(`${name} must not be reached`);
  };
  const now = new Date("2026-12-05T12:00:00Z");
  const base = (store: Partial<AccessStore>): AccessDeps => ({
    store: store as AccessStore,
    secrets: nodeSecrets,
    clock: { now: () => now },
    ownerEmail: "owner@example.test",
  });
  const owner = { id: "u-o", email: "owner@example.test", role: "owner" as const };
  const viewer = { id: "u-v", email: "v@example.test", role: "viewer" as const };
  const member = (id: string, email: string, role: Role): Member => ({
    id,
    email,
    role,
    createdAt: now,
    providers: [],
    activeSessions: 0,
  });

  it("inspectInvitation never reads the store for a malformed token", async () => {
    const deps = base({ invitationByDigest: boom("invitationByDigest") });
    for (const token of [
      "",
      "short",
      "A".repeat(42),
      "A".repeat(44),
      `${"A".repeat(42)}!`,
      " " + "A".repeat(43),
    ])
      assert.deepEqual(await inspectInvitation(deps, token), { state: "invalid" });
    let asked = 0;
    const open = base({
      invitationByDigest: async () => {
        asked++;
        return null;
      },
    });
    assert.deepEqual(await inspectInvitation(open, "A".repeat(43)), { state: "invalid" });
    assert.equal(asked, 1);
  });

  it("inviteMember refuses a viewer before touching the store", async () => {
    const deps = base({
      memberByEmail: boom("memberByEmail"),
      createInvitation: boom("createInvitation"),
    });
    assert.deepEqual(await inviteMember(deps, viewer, "x@example.test", "viewer"), {
      ok: false,
      reason: "forbidden",
    });
  });

  it("inviteMember refuses an existing member without creating an invitation", async () => {
    const deps = base({
      memberByEmail: async () => member("u-x", "x@example.test", "viewer"),
      createInvitation: boom("createInvitation"),
    });
    assert.deepEqual(await inviteMember(deps, owner, "x@example.test", "viewer"), {
      ok: false,
      reason: "already_member",
    });
  });

  it("revokeInvitation refuses a viewer before touching the store and passes an owner through", async () => {
    assert.equal(
      await revokeInvitation(base({ revokeInvitation: boom("revokeInvitation") }), viewer, "i-1"),
      false,
    );
    const calls: string[] = [];
    const deps = base({
      revokeInvitation: async (id: string, actorId: string) => {
        calls.push(`${id}:${actorId}`);
        return true;
      },
    });
    assert.equal(await revokeInvitation(deps, owner, "i-1"), true);
    assert.deepEqual(calls, ["i-1:u-o"]);
  });

  it("removeMember checks in order: role, self, existence, store answer", async () => {
    const members = [
      owner,
      member("u-2", "two@example.test", "owner"),
      member("u-3", "three@example.test", "viewer"),
    ].map((person) => member(person.id, person.email, person.role));
    const all = base({ listMembers: boom("listMembers"), removeMember: boom("removeMember") });
    assert.deepEqual(await removeMember(all, viewer, "u-3"), { ok: false, reason: "forbidden" });
    assert.deepEqual(await removeMember(all, owner, owner.id), { ok: false, reason: "self" });
    const listed = base({ listMembers: async () => members, removeMember: boom("removeMember") });
    assert.deepEqual(await removeMember(listed, owner, "u-missing"), {
      ok: false,
      reason: "not_found",
    });
    const raced = base({ listMembers: async () => members, removeMember: async () => null });
    assert.deepEqual(await removeMember(raced, owner, "u-3"), { ok: false, reason: "not_found" });
    const ok = base({
      listMembers: async () => members,
      removeMember: async () => members[2] ?? null,
    });
    assert.deepEqual(await removeMember(ok, owner, "u-3"), { ok: true, member: members[2] });
    const configured = base({
      listMembers: async () => members,
      removeMember: boom("removeMember"),
    });
    assert.deepEqual(await removeMember(configured, { ...owner, id: "u-2" }, owner.id), {
      ok: false,
      reason: "configured_owner",
    });
  });

  it("removeMember refuses the last owner and lets a viewer go when one owner is left", async () => {
    const sole = member("u-sole", "sole@example.test", "owner");
    const viewerMember = member("u-v2", "v2@example.test", "viewer");
    const store = {
      listMembers: async () => [sole, viewerMember],
      removeMember: async () => viewerMember,
    };
    const deps = { ...base(store), ownerEmail: null };
    const stale: Actor = { id: "ghost", email: "ghost@example.test", role: "owner" };
    assert.deepEqual(await removeMember(deps, stale, "u-sole"), {
      ok: false,
      reason: "last_owner",
    });
    assert.deepEqual(await removeMember(deps, stale, "u-v2"), { ok: true, member: viewerMember });
  });
});

describe("e-mail normalization boundaries", () => {
  const label = (length: number) => "a".repeat(length);
  // 64 + 1 + 63 + 1 + 63 + 1 + 61 = 254 characters.
  const domain254 = `${label(63)}.${label(63)}.${label(61)}`;

  it("anchors the pattern at both ends", () => {
    for (const bad of [
      "<a@b.co",
      "a@b.co>",
      "a@b.co/",
      "a@b.co ",
      "x y@b.co",
      "a@b.co,c@d.co",
      "a@@b.co",
      "a@b",
    ])
      assert.equal(normalizeEmail(bad === "a@b.co " ? `${bad}x` : bad), null, bad);
    assert.equal(normalizeEmail("a@b.co"), "a@b.co");
  });

  it("accepts one-character labels and rejects hyphens at the label edges", () => {
    assert.equal(normalizeEmail("a@b.c"), "a@b.c");
    assert.equal(normalizeEmail("a@b.c.d"), "a@b.c.d");
    assert.equal(normalizeEmail("a@b-c.co"), "a@b-c.co");
    for (const bad of ["a@-b.co", "a@b-.co", "a@b.-c", "a@b.c-", "a@.co", "a@b..co", "a@b.", "a@"])
      assert.equal(normalizeEmail(bad), null, bad);
  });

  it("limits labels to 63 and the local part to 64 characters", () => {
    assert.equal(normalizeEmail(`a@${label(63)}.co`), `a@${label(63)}.co`);
    assert.equal(normalizeEmail(`a@${label(64)}.co`), null);
    assert.equal(normalizeEmail(`a@b.${label(64)}`), null);
    assert.equal(normalizeEmail(`${label(64)}@b.co`), `${label(64)}@b.co`);
    assert.equal(normalizeEmail(`${label(65)}@b.co`), null);
  });

  it("accepts 254 characters in total and rejects 255", () => {
    const at254 = `${label(64)}@${domain254}`;
    assert.equal(at254.length, 254);
    assert.equal(normalizeEmail(at254), at254);
    const at255 = `${label(64)}@${label(63)}.${label(63)}.${label(62)}`;
    assert.equal(at255.length, 255);
    assert.equal(normalizeEmail(at255), null);
    assert.equal(normalizeEmail(`  ${at254.toUpperCase()}  `), at254);
  });
});
