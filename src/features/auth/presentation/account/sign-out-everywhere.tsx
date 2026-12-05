"use client";

import { es } from "#shared/i18n/es.ts";
import { ConfirmDialog } from "../access/confirm-dialog.tsx";
import { authClient } from "../auth-client.ts";

/**
 * Ends every other session on the server, then this one, and leaves for the sign-in page. The
 * server action keeps its own role check; a failure at either step leaves the dialog open with
 * the shared failure message.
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
        const out = await authClient.signOut();
        if (out.error) return { ok: false };
        window.location.assign("/ingresar");
        return { ok: true };
      }}
    />
  );
}
