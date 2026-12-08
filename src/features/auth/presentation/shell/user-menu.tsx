"use client";
import { useRef, useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { Menu, type MenuItem } from "#shared/kit/menu.tsx";
import type { Preferences } from "#shared/lib/preferences.ts";
import type { Choose } from "./preference-client.ts";

/**
 * Account menu: initial avatar, role badge, an identity header (not interactive), theme and
 * density groups, Cuenta and Salir. Built on the kit Menu. Time zone joins the menu when the
 * timestamp formatters consume it, so it never offers a setting that changes nothing.
 */
export function UserMenu({
  email,
  owner,
  preferences,
  choose,
  chooseKeys,
  onAccount,
  onNotice,
}: {
  email: string;
  owner: boolean;
  preferences: Pick<Preferences, "theme" | "density" | "keys">;
  choose: Choose;
  chooseKeys: (value: Preferences["keys"]) => void;
  onAccount: () => void;
  /** The shell's polite announcer: failures reach screen readers through it. */
  onNotice: (message: string) => void;
}) {
  const [signOutFailed, setSignOutFailed] = useState(false);
  const signingOut = useRef(false);
  const role = owner ? es.common.owner : es.common.viewer;
  const items: MenuItem[] = [
    ...(["system", "light", "dark"] as const).map((value) => ({
      id: `theme-${value}`,
      group: es.shell.groups.theme,
      label: es.shell.theme[value],
      checked: preferences.theme === value,
      onSelect: () => choose("theme", value),
    })),
    ...(["comfortable", "compact"] as const).map((value) => ({
      id: `density-${value}`,
      group: es.shell.groups.density,
      label: es.shell.density[value],
      checked: preferences.density === value,
      onSelect: () => choose("density", value),
    })),
    ...(["on", "off"] as const).map((value) => ({
      id: `keys-${value}`,
      group: es.shell.groups.keys,
      label: es.shell.keys[value],
      checked: preferences.keys === value,
      onSelect: () => chooseKeys(value),
    })),
    { id: "account", label: es.shell.account, onSelect: onAccount },
    {
      id: "sign-out",
      label: es.shell.signOut,
      destructive: true,
      keepOpen: true,
      onSelect: async () => {
        if (signingOut.current) return;
        signingOut.current = true;
        setSignOutFailed(false);
        try {
          const { authClient } = await import("../auth-client.ts");
          const result = await authClient.signOut();
          if (result.error) throw new Error(result.error.message);
        } catch {
          // The session is still open: say so, inside the menu and through the announcer.
          signingOut.current = false;
          setSignOutFailed(true);
          onNotice(es.shell.signOutFailed);
          return;
        }
        window.location.assign("/ingresar");
      },
    },
  ];
  return (
    <div className="flex items-center gap-2">
      <span
        data-testid="actor"
        className="hidden max-w-56 truncate text-label text-sys-fg-secondary lg:inline"
      >
        {`${email} · ${owner ? es.panel.ownerInline : es.panel.viewerInline}`}
      </span>
      <Menu
        label={es.shell.userMenu}
        items={items}
        header={
          <div className="border-b border-sys-line px-3 py-2 text-label">
            <p className="max-w-56 truncate font-semibold text-sys-fg">{email}</p>
            <p className="text-sys-fg-secondary">{role}</p>
            {signOutFailed ? (
              <p data-testid="sign-out-error" className="mt-1 text-sys-critical-fg">
                {es.shell.signOutFailed}
              </p>
            ) : null}
          </div>
        }
        trigger={
          <>
            <span
              aria-hidden="true"
              className="inline-flex size-6 items-center justify-center rounded-pill bg-sys-accent text-caption font-bold text-sys-accent-fg"
            >
              {email.charAt(0).toUpperCase()}
            </span>
            <span className="sr-only">{`${es.shell.userMenu}: `}</span>
            <span data-testid="actor-role" className="hidden text-label sm:inline">
              {role}
            </span>
          </>
        }
      />
    </div>
  );
}
