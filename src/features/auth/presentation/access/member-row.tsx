import { es } from "#shared/i18n/es.ts";
import { when } from "#shared/lib/format.ts";
import type { RemovalBlock } from "../../domain/access.ts";
import type { MemberView } from "./access-model.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";

const BLOCK_TEXT: Record<RemovalBlock, string> = {
  self: es.access.blocks.self,
  configured_owner: es.access.blocks.configuredOwner,
  last_owner: es.access.blocks.lastOwner,
};

/**
 * One account. Inside a container narrower than 640 px (40rem) the row stacks: the e-mail keeps a
 * line of its own and wraps only when it truly overflows (`min-w-0`, `overflow-wrap: break-word`),
 * which is the fix for the original phone overflow.
 */
export function MemberRow({
  member,
  remove,
}: {
  member: MemberView;
  remove: (id: string) => Promise<{ ok: boolean }>;
}) {
  return (
    <li className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 @min-[40rem]:flex-row @min-[40rem]:items-start">
      <span
        aria-hidden="true"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-pill bg-sys-accent font-bold text-sys-accent-fg"
      >
        {member.initial}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="min-w-0 font-semibold text-sys-fg [overflow-wrap:break-word]">
          {member.email}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-sys-fg-secondary">
          <span className="rounded-pill border border-sys-line-control px-2 py-0.5 font-semibold text-sys-fg">
            {member.role === "owner" ? es.common.owner : es.common.viewer}
          </span>
          <span>{member.providers.join(", ") || es.common.dash}</span>
          <span>{es.access.sessionsCount(member.activeSessions)}</span>
          <span>{es.access.joinedOn(when(member.createdAt))}</span>
        </div>
        {member.block ? (
          <p className="text-label text-sys-fg-secondary">{BLOCK_TEXT[member.block]}</p>
        ) : null}
      </div>
      {member.block ? null : (
        <div className="@min-[40rem]:shrink-0">
          <ConfirmDialog
            label={es.access.removeAccess}
            subject={member.email}
            title={es.access.removeTitle}
            consequence={es.access.removeConsequence(member.email, member.activeSessions)}
            confirmLabel={es.access.removeAccess}
            typeToConfirm={member.email}
            fallbackFocusId="members-title"
            action={remove.bind(null, member.id)}
          />
        </div>
      )}
    </li>
  );
}
