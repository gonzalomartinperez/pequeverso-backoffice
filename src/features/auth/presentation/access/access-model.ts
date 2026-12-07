import { es } from "#shared/i18n/messages/client.ts";
import { age } from "#shared/lib/format.ts";
import {
  type InvitationRecord,
  type InvitationState,
  type RemovalBlock,
  type Role,
  removalBlock,
} from "../../domain/access.ts";

/**
 * View models of the access screen (pure, so the rules the screen shows are tested without a
 * browser). Rows receive these, never raw store records, and nothing here carries a token.
 */
export type MemberInput = {
  id: string;
  email: string;
  role: Role;
  createdAt: Date;
  providers: readonly string[];
  activeSessions: number;
};

export type MemberView = {
  id: string;
  email: string;
  initial: string;
  role: Role;
  providers: readonly string[];
  createdAt: Date;
  activeSessions: number;
  /** Why "Quitar acceso" is not offered; null when it is. */
  block: RemovalBlock | null;
};

export function memberView(
  member: MemberInput,
  context: { actorId: string; ownerEmail: string | null; members: readonly MemberInput[] },
): MemberView {
  return {
    id: member.id,
    email: member.email,
    initial: Array.from(member.email.trim())[0]?.toUpperCase() ?? "?",
    role: member.role,
    providers: member.providers,
    createdAt: member.createdAt,
    activeSessions: member.activeSessions,
    block: removalBlock(member, context.actorId, context.ownerEmail, context.members),
  };
}

export type InvitationView = {
  id: string;
  email: string;
  role: Role;
  state: InvitationState;
  /** Whole hours left, rounded down (never overstates validity; 0 means under an hour) while pending; null otherwise. */
  hoursLeft: number | null;
  /** The date that explains a closed state: when it expired, was accepted or revoked. */
  endedAt: Date | null;
};

const HOUR_MS = 3_600_000;

export function invitationView(
  invitation: InvitationRecord,
  state: InvitationState,
  now: Date,
): InvitationView {
  const endedAt =
    state === "revoked"
      ? invitation.revokedAt
      : state === "accepted"
        ? invitation.acceptedAt
        : state === "expired"
          ? invitation.expiresAt
          : null;
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    state,
    hoursLeft:
      state === "pending"
        ? Math.max(0, Math.floor((invitation.expiresAt.getTime() - now.getTime()) / HOUR_MS))
        : null,
    endedAt,
  };
}

/**
 * Type-to-confirm: the typed text must be the subject itself (an e-mail), ignoring case and
 * surrounding spaces. An empty subject never matches, so a missing value cannot unlock the action.
 */
export function confirmMatches(typed: string, subject: string): boolean {
  const wanted = subject.trim().toLowerCase();
  return wanted.length > 0 && typed.trim().toLowerCase() === wanted;
}

export type CopyResult = { link: string; result: "copied" | "failed" };

/** The clipboard answer for `link`; an answer about another (older) link counts as none. */
export function copyResultFor(copy: CopyResult | null, link: string): "copied" | "failed" | null {
  return copy?.link === link ? copy.result : null;
}

export type SessionRowView = {
  id: string;
  device: string;
  network: string;
  lastActive: string;
  /** Absolute time for the tooltip. */
  lastActiveAt: Date;
  current: boolean;
};

/** One session as the row shows it; the network is already a prefix (ADR 0017). */
export function sessionRowView(
  session: {
    id: string;
    browser: string | null;
    system: string | null;
    network: string | null;
    lastSeenAt: Date;
    current: boolean;
  },
  now: Date,
): SessionRowView {
  return {
    id: session.id,
    device: es.sessions.device(session.browser, session.system),
    network: es.sessions.network(session.network),
    lastActive: es.sessions.lastActive(age(session.lastSeenAt, now)),
    lastActiveAt: session.lastSeenAt,
    current: session.current,
  };
}
