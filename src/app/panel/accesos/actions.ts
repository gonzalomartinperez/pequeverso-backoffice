"use server";
import { revalidatePath } from "next/cache";
import { inviteMember, removeMember, revokeInvitation } from "#features/auth/application/access.ts";
import { revokeOtherSessions, revokeSession } from "#features/auth/application/account.ts";
import { isRole } from "#features/auth/domain/access.ts";
import type { InviteState } from "#features/auth/presentation/access/invite-form.tsx";
import { accessDeps, accountDeps, currentSessionId, requireActor } from "#server/auth.ts";
import { config } from "#server/env.ts";

/** Owner-only mutations. Next.js checks the Origin of server actions; the role is re-read here. */
export async function inviteAction(_: InviteState, form: FormData): Promise<InviteState> {
  const actor = await requireActor("manage_access");
  const role = form.get("role");
  const email = form.get("email");
  if (typeof email !== "string" || !isRole(role))
    return { status: "error", message: "Datos inválidos." };
  const result = await inviteMember(accessDeps(), actor, email, role);
  if (!result.ok) {
    const messages = {
      forbidden: "No tienes permiso para invitar.",
      invalid_email: "Escribe un e-mail válido.",
      already_member: "Esa persona ya tiene acceso.",
      is_owner: "Ese e-mail es el del propietario configurado.",
      conflict: "Se acaba de crear otra invitación para ese e-mail. Recarga la página.",
    } as const;
    return { status: "error", message: messages[result.reason] };
  }
  revalidatePath("/panel/accesos");
  return {
    status: "created",
    email: result.invitation.email,
    link: `${config().origin}/invitacion/${result.token}`,
  };
}

const ID_MAX = 128;
/** An id from the client: a bounded string, anything else is refused before any lookup. */
const validId = (id: unknown): id is string => typeof id === "string" && id.length <= ID_MAX;

export async function revokeInvitationAction(id: string): Promise<{ ok: boolean }> {
  const actor = await requireActor("manage_access");
  if (!validId(id)) return { ok: false };
  const ok = await revokeInvitation(accessDeps(), actor, id);
  revalidatePath("/panel/accesos");
  return { ok };
}

export async function removeMemberAction(id: string): Promise<{ ok: boolean }> {
  const actor = await requireActor("manage_access");
  if (!validId(id)) return { ok: false };
  const result = await removeMember(accessDeps(), actor, id);
  revalidatePath("/panel/accesos");
  return { ok: result.ok };
}

/** Ends one of the caller's own other sessions (any role: sessions are always the caller's own). */
export async function revokeSessionAction(id: string): Promise<{ ok: boolean }> {
  const actor = await requireActor("read_operations");
  if (!validId(id)) return { ok: false };
  const result = await revokeSession(accountDeps(), actor, id, await currentSessionId());
  revalidatePath("/panel/accesos");
  return { ok: result === "revoked" };
}

/** Ends every session of the caller except the current one. */
export async function revokeOtherSessionsAction(): Promise<{ ok: boolean }> {
  const actor = await requireActor("read_operations");
  const result = await revokeOtherSessions(accountDeps(), actor, await currentSessionId());
  revalidatePath("/panel/accesos");
  return { ok: result.ok };
}
