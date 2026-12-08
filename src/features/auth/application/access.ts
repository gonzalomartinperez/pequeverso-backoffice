import {
  type Action,
  can,
  INVITATION_TTL_HOURS,
  type InvitationRecord,
  invitationState,
  isInvitationToken,
  normalizeEmail,
  type RemovalBlock,
  type Role,
  removalBlock,
  routeSignUp,
} from "../domain/access.ts";
import { cleanDisplayName } from "../domain/profile.ts";
import type { AccessStore, Clock, InvitationConsumer, Member, Secrets } from "./ports.ts";

/** `name` is the provider display name, already cleaned; absent when there is none. */
export type Actor = { id: string; email: string; role: Role; name?: string };

export type AccessDeps = {
  store: AccessStore;
  secrets: Secrets;
  clock: Clock;
  ownerEmail: string | null;
};

export type AdmissionDeps = Pick<AccessDeps, "secrets" | "clock" | "ownerEmail"> & {
  invitations: InvitationConsumer;
};

export type Admission =
  | { allowed: true; role: Role; via: "owner" | "invitation" }
  | {
      allowed: false;
      reason: "invalid_email" | "email_unverified" | "not_invited" | "invitation_invalid";
    };

/**
 * Called by the auth adapter before an account is created. The invitation (if any) is consumed
 * atomically here, so one invitation admits at most one account.
 */
export async function admitSignUp(
  deps: AdmissionDeps,
  identity: { email: string | null | undefined; emailVerified: boolean },
  invitationToken: string | null,
): Promise<Admission> {
  const token = isInvitationToken(invitationToken) ? invitationToken : null;
  const route = routeSignUp({ ...identity, ownerEmail: deps.ownerEmail }, token !== null);
  if (route.kind === "denied") return { allowed: false, reason: route.reason };
  if (route.kind === "owner") return { allowed: true, role: "owner", via: "owner" };
  const now = deps.clock.now();
  const accepted = await deps.invitations.consumeInvitation(
    deps.secrets.digest(token ?? ""),
    route.email,
    now,
  );
  if (!accepted) return { allowed: false, reason: "invitation_invalid" };
  return { allowed: true, role: accepted.role, via: "invitation" };
}

export type InvitationView =
  | { state: "pending"; email: string; role: Role; expiresAt: Date }
  | { state: "invalid" };

/** Reads an invitation for its landing page without consuming it. Unknown and spent look alike. */
export async function inspectInvitation(deps: AccessDeps, token: string): Promise<InvitationView> {
  if (!isInvitationToken(token)) return { state: "invalid" };
  const invitation = await deps.store.invitationByDigest(deps.secrets.digest(token));
  if (!invitation || invitationState(invitation, deps.clock.now()) !== "pending")
    return { state: "invalid" };
  return {
    state: "pending",
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt,
  };
}

export type InviteResult =
  | { ok: true; token: string; invitation: InvitationRecord }
  | {
      ok: false;
      reason: "forbidden" | "invalid_email" | "already_member" | "is_owner" | "conflict";
    };

export async function inviteMember(
  deps: AccessDeps,
  actor: Actor,
  rawEmail: string,
  role: Role,
): Promise<InviteResult> {
  if (!can(actor.role, "manage_access")) return { ok: false, reason: "forbidden" };
  const email = normalizeEmail(rawEmail);
  if (!email) return { ok: false, reason: "invalid_email" };
  if (email === normalizeEmail(deps.ownerEmail)) return { ok: false, reason: "is_owner" };
  if (await deps.store.memberByEmail(email)) return { ok: false, reason: "already_member" };
  const now = deps.clock.now();
  const token = deps.secrets.token();
  const invitation: InvitationRecord = {
    id: deps.secrets.id(),
    email,
    role,
    createdAt: now,
    expiresAt: new Date(now.getTime() + INVITATION_TTL_HOURS * 3_600_000),
    acceptedAt: null,
    revokedAt: null,
  };
  const created = await deps.store.createInvitation({
    id: invitation.id,
    email,
    role,
    tokenDigest: deps.secrets.digest(token),
    createdBy: actor.id,
    createdAt: now,
    expiresAt: invitation.expiresAt,
  });
  if (created !== "created") return { ok: false, reason: created };
  return { ok: true, token, invitation };
}

export async function revokeInvitation(
  deps: AccessDeps,
  actor: Actor,
  invitationId: string,
): Promise<boolean> {
  if (!can(actor.role, "manage_access")) return false;
  return deps.store.revokeInvitation(invitationId, actor.id, deps.clock.now());
}

export type RemoveResult =
  | { ok: true; member: Member }
  | { ok: false; reason: "forbidden" | "not_found" | RemovalBlock };

/** Revocation: deleting the account deletes its sessions, so access ends on the next request. */
export async function removeMember(
  deps: AccessDeps,
  actor: Actor,
  userId: string,
): Promise<RemoveResult> {
  if (!can(actor.role, "manage_access")) return { ok: false, reason: "forbidden" };
  if (userId === actor.id) return { ok: false, reason: "self" };
  const members = await deps.store.listMembers();
  const target = members.find((member) => member.id === userId);
  if (!target) return { ok: false, reason: "not_found" };
  const block = removalBlock(target, actor.id, deps.ownerEmail, members);
  if (block) return { ok: false, reason: block };
  const removed = await deps.store.removeMember(userId, actor.id, deps.clock.now());
  if (!removed) return { ok: false, reason: "not_found" };
  return { ok: true, member: removed };
}

/** Role of an authenticated account, re-read from storage on every request (no cached role). */
export async function resolveActor(
  deps: AccessDeps,
  session: { userId: string; email: string; emailVerified: boolean; name?: unknown } | null,
): Promise<Actor | null> {
  if (!session?.emailVerified) return null;
  const role = await deps.store.memberRole(session.userId);
  if (!role) return null;
  const name = cleanDisplayName(session.name);
  return { id: session.userId, email: session.email, role, ...(name ? { name } : {}) };
}

export type Decision =
  | { allowed: true; actor: Actor }
  | { allowed: false; reason: "unauthenticated" | "forbidden" };

/**
 * Where a denied page or action sends the browser; shared by `requireActor` and the tests.
 *
 * A typed 403 page (`forbidden()` with `forbidden.tsx`) was evaluated and not adopted: in Next 16.4
 * it still needs `experimental.authInterrupts` (the docs list `forbidden`, `unauthorized` and the
 * `forbidden.js` convention as experimental), and a viewer who opens an owner-only address is better
 * served by the panel they can use than by an error page. Revisit when the flag is stable; the
 * authz matrix (`tests/authz`) already pins the current redirect outcome per role and entry.
 */
export const DENIAL_REDIRECT = { unauthenticated: "/ingresar", forbidden: "/panel" } as const;

/** The authorization decision of pages and server actions, pure: no session means sign in. */
export function decide(actor: Actor | null, action: Action): Decision {
  if (!actor) return { allowed: false, reason: "unauthenticated" };
  return can(actor.role, action)
    ? { allowed: true, actor }
    : { allowed: false, reason: "forbidden" };
}

/** `decide` over a session, with the role read from storage. */
export async function authorize(
  deps: AccessDeps,
  session: { userId: string; email: string; emailVerified: boolean } | null,
  action: Action,
): Promise<Decision> {
  return decide(await resolveActor(deps, session), action);
}
