"use client";
import { Link2 } from "lucide-react";
import { useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { KitButton } from "#shared/kit/button.tsx";

/**
 * Explicit linking of another provider to the signed-in account. Better Auth only links an
 * identity whose verified e-mail equals this account's e-mail (different e-mails are refused).
 */
export function LinkProviderButton({ provider, label }: { provider: string; label: string }) {
  const [state, setState] = useState<"idle" | "pending" | "failed">("idle");
  return (
    <div className="flex flex-col gap-1">
      <KitButton
        variant="secondary"
        size="sm"
        disabled={state === "pending"}
        onClick={async () => {
          setState("pending");
          try {
            const { authClient } = await import("./auth-client.ts");
            const result = await authClient.linkSocial({ provider, callbackURL: "/panel/cuenta" });
            if (result.error) setState("failed");
          } catch {
            setState("failed");
          }
        }}
      >
        <Link2 aria-hidden="true" />
        {es.account.linkProvider(label)}
      </KitButton>
      {state === "failed" ? (
        <p role="alert" className="text-tiny text-sys-critical-fg">
          {es.account.linkFailed}
        </p>
      ) : null}
    </div>
  );
}
