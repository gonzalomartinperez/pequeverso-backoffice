import { es } from "#shared/i18n/es.ts";
import { when } from "#shared/lib/format.ts";
import type { SessionRowView } from "./access-model.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";

/**
 * One of your sessions: device, network prefix, last activity, and "Esta sesión" for this one. It
 * wraps with plain flex rather than a container query: with one on the list, Chromium dropped the
 * layout of the remaining row once a sibling was removed.
 */
export function SessionRow({
  session,
  revoke,
}: {
  session: SessionRowView;
  revoke: (id: string) => Promise<{ ok: boolean }>;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
        <p className="flex min-w-0 flex-wrap items-center gap-2 font-semibold text-sys-fg">
          <span className="[overflow-wrap:break-word]">{session.device}</span>
          {session.current ? (
            <span className="rounded-pill bg-sys-accent px-2 py-0.5 text-caption font-bold text-sys-accent-fg">
              {es.sessions.thisOne}
            </span>
          ) : null}
        </p>
        <p className="flex flex-wrap gap-x-3 text-label text-sys-fg-secondary">
          <span>{session.network}</span>
          <span title={when(session.lastActiveAt)}>{session.lastActive}</span>
        </p>
      </div>
      {session.current ? null : (
        <div className="shrink-0">
          <ConfirmDialog
            label={es.sessions.revoke}
            subject={session.device}
            title={es.sessions.revokeTitle}
            consequence={es.sessions.revokeConsequence}
            confirmLabel={es.sessions.revoke}
            fallbackFocusId="sessions-title"
            action={revoke.bind(null, session.id)}
          />
        </div>
      )}
    </li>
  );
}
