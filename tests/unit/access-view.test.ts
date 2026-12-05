import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type AccessDeps,
  type Actor,
  removeMember,
} from "../../src/features/auth/application/access.ts";
import type { Member } from "../../src/features/auth/application/ports.ts";
import {
  type InvitationRecord,
  invitationState,
  removalBlock,
} from "../../src/features/auth/domain/access.ts";
import {
  confirmMatches,
  copyResultFor,
  invitationView,
  type MemberInput,
  memberView,
} from "../../src/features/auth/presentation/access/access-model.ts";

const NOW = new Date("2026-12-05T12:00:00Z");
const person = (id: string, email: string, role: "owner" | "viewer"): MemberInput => ({
  id,
  email,
  role,
  createdAt: NOW,
  providers: ["google"],
  activeSessions: 2,
});

describe("removalBlock", () => {
  const owner = person("u-1", "owner@example.test", "owner");
  const second = person("u-2", "second@example.test", "owner");
  const viewer = person("u-3", "viewer@example.test", "viewer");
  const all = [owner, second, viewer];

  it("protects oneself first, then the configured owner, then the last owner", () => {
    assert.equal(removalBlock(second, "u-2", "owner@example.test", all), "self");
    assert.equal(removalBlock(owner, "u-2", " Owner@Example.test ", all), "configured_owner");
    assert.equal(removalBlock(second, "u-9", null, [second, viewer]), "last_owner");
    assert.equal(removalBlock(second, "u-1", "owner@example.test", all), null);
    assert.equal(removalBlock(viewer, "u-1", "owner@example.test", all), null);
  });

  it("never treats a missing or invalid configured owner as a match", () => {
    assert.equal(removalBlock(viewer, "u-1", null, all), null);
    assert.equal(
      removalBlock({ ...viewer, email: "not an e-mail" }, "u-1", "not an e-mail", all),
      null,
    );
  });
});

describe("removeMember last-owner protection", () => {
  it("refuses to remove the only owner even for a stale or forged owner actor", async () => {
    const sole: Member = { ...person("u-sole", "sole@example.test", "owner"), providers: [] };
    let removed = 0;
    const store = {
      listMembers: async () => [sole],
      removeMember: async () => {
        removed++;
        return sole;
      },
    } as unknown as AccessDeps["store"];
    const deps = {
      store,
      clock: { now: () => NOW },
      ownerEmail: "other@example.test",
    } as AccessDeps;
    const forged: Actor = { id: "ghost", email: "ghost@example.test", role: "owner" };
    assert.deepEqual(await removeMember(deps, forged, "u-sole"), {
      ok: false,
      reason: "last_owner",
    });
    assert.equal(removed, 0, "the store is never asked to delete");
  });
});

describe("memberView", () => {
  const members = [
    person("u-1", "owner@example.test", "owner"),
    person("u-2", "ñu@example.test", "viewer"),
  ];
  const context = { actorId: "u-1", ownerEmail: "owner@example.test", members };

  it("derives the initial and the inline reason", () => {
    const self = memberView(members[0] as MemberInput, context);
    assert.equal(self.initial, "O");
    assert.equal(self.block, "self");
    const other = memberView(members[1] as MemberInput, context);
    assert.equal(other.initial, "Ñ");
    assert.equal(other.block, null);
    assert.equal(memberView({ ...members[1], email: "  " } as MemberInput, context).initial, "?");
  });
});

describe("invitationView", () => {
  const invitation = (overrides: Partial<InvitationRecord>): InvitationRecord => ({
    id: "i-1",
    email: "a@example.test",
    role: "viewer",
    createdAt: new Date("2026-12-04T12:00:00Z"),
    expiresAt: new Date("2026-12-06T12:00:00Z"),
    acceptedAt: null,
    revokedAt: null,
    ...overrides,
  });
  const view = (record: InvitationRecord, now = NOW) =>
    invitationView(record, invitationState(record, now), now);

  it("counts whole hours left, rounding down so validity is never overstated", () => {
    assert.equal(view(invitation({})).hoursLeft, 24);
    assert.equal(
      view(invitation({ expiresAt: new Date(NOW.getTime() + 61 * 60_000) })).hoursLeft,
      1,
    );
    assert.equal(view(invitation({ expiresAt: new Date(NOW.getTime() + 1) })).hoursLeft, 0);
  });

  it("explains each closed state with its own date and no hours", () => {
    const expired = view(invitation({ expiresAt: new Date("2026-12-05T11:00:00Z") }));
    assert.deepEqual([expired.state, expired.hoursLeft], ["expired", null]);
    assert.equal(expired.endedAt?.toISOString(), "2026-12-05T11:00:00.000Z");
    const accepted = view(invitation({ acceptedAt: new Date("2026-12-05T10:00:00Z") }));
    assert.equal(accepted.endedAt?.toISOString(), "2026-12-05T10:00:00.000Z");
    const revoked = view(invitation({ revokedAt: new Date("2026-12-05T09:00:00Z") }));
    assert.equal(revoked.state, "revoked");
    assert.equal(revoked.endedAt?.toISOString(), "2026-12-05T09:00:00.000Z");
    assert.equal(view(invitation({})).endedAt, null);
  });
});

describe("confirmMatches", () => {
  it("accepts the subject ignoring case and surrounding spaces only", () => {
    assert.equal(confirmMatches("  Pedro@Example.test ", "pedro@example.test"), true);
    assert.equal(confirmMatches("pedro@example.tes", "pedro@example.test"), false);
    assert.equal(confirmMatches("pedro", "pedro@example.test"), false);
    assert.equal(confirmMatches("", "pedro@example.test"), false);
  });

  it("never matches an empty subject", () => {
    assert.equal(confirmMatches("", ""), false);
    assert.equal(confirmMatches("  ", "  "), false);
  });
});

describe("copyResultFor", () => {
  it("ignores an answer about another link", () => {
    assert.equal(copyResultFor(null, "a"), null);
    assert.equal(copyResultFor({ link: "a", result: "copied" }, "b"), null);
    assert.equal(copyResultFor({ link: "a", result: "failed" }, "a"), "failed");
  });
});
