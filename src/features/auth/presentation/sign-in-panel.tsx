"use client";
import { LogIn } from "lucide-react";
import { useEffect, useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { KitButton } from "#shared/kit/button.tsx";
import { Callout } from "#shared/kit/callout.tsx";

export type ProviderOption = { id: string; label: string };

/** Starts an OAuth sign-in. Nothing is stored in the browser; the server sets HttpOnly cookies. */
export function SignInPanel({ providers }: { providers: ProviderOption[] }) {
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Buttons stay disabled until hydrated and the auth client chunk is in, so an early click is never
  // silently lost. The client loads on demand (see auth-client.ts), not with the shell.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    import("./auth-client.ts").then(
      () => live && setReady(true),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  async function start(provider: string) {
    setPending(provider);
    setFailed(false);
    try {
      const { authClient } = await import("./auth-client.ts");
      const result = await authClient.signIn.social({
        provider,
        callbackURL: "/panel",
        errorCallbackURL: "/ingresar",
      });
      if (!result.error) return;
    } catch {
      // fall through to the error state
    }
    setFailed(true);
    setPending(null);
  }

  if (!providers.length)
    return (
      <Callout tone="critical" role="alert">
        <p>{es.signIn.noProviders}</p>
      </Callout>
    );

  return (
    <div className="flex flex-col gap-3" data-ready={ready}>
      {providers.map((provider) => (
        <KitButton
          key={provider.id}
          variant="secondary"
          disabled={!ready || pending !== null}
          aria-busy={pending === provider.id}
          onClick={() => void start(provider.id)}
        >
          <LogIn aria-hidden="true" />
          {es.signIn.continueWith(provider.label)}
        </KitButton>
      ))}
      {failed ? (
        <p role="alert" className="text-small text-sys-critical-fg">
          {es.signIn.errors.failed}
        </p>
      ) : null}
    </div>
  );
}
