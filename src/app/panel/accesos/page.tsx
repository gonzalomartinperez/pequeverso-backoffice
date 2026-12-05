import { listSessions } from "#features/auth/application/account.ts";
import { invitationState } from "#features/auth/domain/access.ts";
import { AccessCard } from "#features/auth/presentation/access/access-card.tsx";
import {
  invitationView,
  memberView,
  sessionRowView,
} from "#features/auth/presentation/access/access-model.ts";
import { ConfirmDialog } from "#features/auth/presentation/access/confirm-dialog.tsx";
import { InvitationRow } from "#features/auth/presentation/access/invitation-row.tsx";
import { InviteForm } from "#features/auth/presentation/access/invite-form.tsx";
import { MemberRow } from "#features/auth/presentation/access/member-row.tsx";
import { SessionRow } from "#features/auth/presentation/access/session-row.tsx";
import { accessDeps, accountDeps, currentSessionId, requireActor } from "#server/auth.ts";
import { config } from "#server/env.ts";
import { es } from "#shared/i18n/es.ts";
import {
  inviteAction,
  removeMemberAction,
  revokeInvitationAction,
  revokeOtherSessionsAction,
  revokeSessionAction,
} from "./actions.ts";

export default async function AccessPage() {
  const actor = await requireActor("manage_access");
  const deps = accessDeps();
  const [members, invitations, sessions] = await Promise.all([
    deps.store.listMembers(),
    deps.store.listInvitations(),
    currentSessionId().then((current) => listSessions(accountDeps(), actor, current)),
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
      <AccessCard id="sessions" title={es.sessions.title} hint={es.sessions.hint}>
        <ul aria-label={es.sessions.list} className="@container divide-y divide-sys-line">
          {sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={sessionRowView(session, now)}
              revoke={revokeSessionAction}
            />
          ))}
        </ul>
        {sessions.some((session) => !session.current) ? (
          <div>
            <ConfirmDialog
              label={es.sessions.revokeOthers}
              title={es.sessions.revokeOthersTitle}
              consequence={es.sessions.revokeOthersConsequence}
              confirmLabel={es.sessions.revokeOthers}
              fallbackFocusId="sessions-title"
              action={revokeOtherSessionsAction}
            />
          </div>
        ) : (
          <p className="text-compact text-sys-fg-secondary">{es.sessions.noOthers}</p>
        )}
      </AccessCard>
      <p className="text-compact">
        <a
          className="text-sys-fg-link underline underline-offset-4"
          href="/panel/accesos/auditoria"
        >
          {es.audit.open}
        </a>
      </p>
    </div>
  );
}
