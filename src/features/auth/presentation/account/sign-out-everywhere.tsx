"use client";

import { es } from "#shared/i18n/messages/client.ts";
import { ConfirmDialog } from "../access/confirm-dialog.tsx";

/**
 * Ends every other session on the server, then this one, and leaves for the sign-in page. The
 * server action keeps its own role check. If the other sessions are already ended, the person
 * leaves for the sign-in page even when this session's own sign-out fails: the point was to be
 * signed out everywhere, and the next request settles this session.
 */
export function SignOutEverywhere({ endOthers }: { endOthers: () => Promise<{ ok: boolean }> }) {
  const t = es.account.everywhere;
  return (
    <ConfirmDialog
      label={t.button}
      subject=""
      title={t.dialogTitle}
      consequence={t.consequence}
      confirmLabel={t.confirm}
      fallbackFocusId="everywhere-title"
      action={async () => {
        const result = await endOthers();
        if (!result.ok) return result;
        try {
          // Loaded now, not with the page: the client is only needed at this moment.
          const { authClient } = await import("../auth-client.ts");
          await authClient.signOut();
        } catch {
          // Others are already ended: leave anyway, the next request settles this session.
        }
        window.location.assign("/ingresar");
        return { ok: true };
      }}
    />
  );
}
