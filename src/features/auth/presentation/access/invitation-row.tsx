import { Ban, Check, Clock, Hourglass } from "lucide-react";
import { es } from "#shared/i18n/es.ts";
import { when } from "#shared/lib/format.ts";
import type { InvitationView } from "./access-model.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";

const GLYPH = { pending: Clock, expired: Hourglass, accepted: Check, revoked: Ban } as const;

/** One invitation: state as glyph plus text, time left while pending, revoke while it is open. */
export function InvitationRow({
  invitation,
  revoke,
}: {
  invitation: InvitationView;
  revoke: (id: string) => Promise<{ ok: boolean }>;
}) {
  const Glyph = GLYPH[invitation.state];
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 @min-[40rem]:flex-row @min-[40rem]:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="min-w-0 font-semibold text-sys-fg [overflow-wrap:break-word]">
          {invitation.email}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-sys-fg-secondary">
          <span className="inline-flex items-center gap-1 rounded-pill border border-sys-line-control px-2 py-0.5 font-semibold text-sys-fg [&_svg]:size-3.5">
            <Glyph aria-hidden="true" />
            {es.access.invitationStatus[invitation.state]}
          </span>
          <span>{invitation.role === "owner" ? es.common.owner : es.common.viewer}</span>
          {invitation.state === "pending" ? (
            <span>{es.access.expiresIn(invitation.hoursLeft ?? 0)}</span>
          ) : invitation.endedAt ? (
            <span>{es.access.endedOn[invitation.state](when(invitation.endedAt))}</span>
          ) : null}
        </div>
      </div>
      {invitation.state === "pending" ? (
        <div className="@min-[40rem]:shrink-0">
          <ConfirmDialog
            label={es.access.revoke}
            subject={invitation.email}
            title={es.access.revokeTitle}
            consequence={es.access.revokeDescription}
            confirmLabel={es.access.revokeInvitation}
            fallbackFocusId="invitations-title"
            action={revoke.bind(null, invitation.id)}
          />
        </div>
      ) : null}
    </li>
  );
}
