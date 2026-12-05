import { invitationState } from "#features/auth/domain/access.ts";
import { AccessCard } from "#features/auth/presentation/access/access-card.tsx";
import { invitationView, memberView } from "#features/auth/presentation/access/access-model.ts";
import { InvitationRow } from "#features/auth/presentation/access/invitation-row.tsx";
import { InviteForm } from "#features/auth/presentation/access/invite-form.tsx";
import { MemberRow } from "#features/auth/presentation/access/member-row.tsx";
import { accessDeps, requireActor } from "#server/auth.ts";
import { config } from "#server/env.ts";
import { es } from "#shared/i18n/es.ts";
import { inviteAction, removeMemberAction, revokeInvitationAction } from "./actions.ts";

export default async function AccessPage() {
  const actor = await requireActor("manage_access");
  const deps = accessDeps();
  const [members, invitations] = await Promise.all([
    deps.store.listMembers(),
    deps.store.listInvitations(),
  ]);
  const now = new Date();
  const { ownerEmail } = config();
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-heading">{es.access.title}</h1>
        <p className="text-small text-muted">{es.access.description}</p>
      </header>
      <AccessCard id="members" title={es.access.members} hint={es.access.membersHint}>
        <ul aria-label={es.access.memberList} className="@container divide-y divide-sys-line">
          {members.map((member) => (
            <MemberRow
              key={member.id}
              member={memberView(member, { actorId: actor.id, ownerEmail, members })}
              remove={removeMemberAction}
            />
          ))}
        </ul>
      </AccessCard>
      <AccessCard id="invitations" title={es.access.invitations} hint={es.access.invitationsHint}>
        <InviteForm action={inviteAction} />
        {invitations.length === 0 ? (
          <p className="text-compact text-sys-fg-secondary">{es.access.noInvitations}</p>
        ) : (
          <ul aria-label={es.access.invitationList} className="@container divide-y divide-sys-line">
            {invitations.map((invitation) => (
              <InvitationRow
                key={invitation.id}
                invitation={invitationView(invitation, invitationState(invitation, now), now)}
                revoke={revokeInvitationAction}
              />
            ))}
          </ul>
        )}
      </AccessCard>
    </div>
  );
}
