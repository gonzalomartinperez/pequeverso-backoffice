"use client";
import { es } from "#shared/i18n/es.ts";
import { Menu, type MenuItem } from "#shared/kit/menu.tsx";
import type { Preferences } from "#shared/lib/preferences.ts";
import { authClient } from "../auth-client.ts";
import { useSetPreference } from "./use-preference.ts";

const TIME_ZONES = [
  ["America/Argentina/Buenos_Aires", es.shell.timeZone.argentina],
  ["UTC", es.shell.timeZone.utc],
] as const;

/**
 * Account menu: initial avatar, role badge, theme, density, time zone, Cuenta and Salir. Choices
 * are cookies the server renders (no flash on the next load). Built on the kit Menu.
 */
export function UserMenu({
  email,
  owner,
  preferences,
  onAccount,
}: {
  email: string;
  owner: boolean;
  preferences: Preferences;
  onAccount: () => void;
}) {
  const { set, failed } = useSetPreference();
  const role = owner ? es.common.owner : es.common.viewer;
  const items: MenuItem[] = [
    ...(["system", "light", "dark"] as const).map((value) => ({
      id: `theme-${value}`,
      label: es.shell.theme[value],
      checked: preferences.theme === value,
      onSelect: () => set("theme", value),
    })),
    ...(["comfortable", "compact"] as const).map((value) => ({
      id: `density-${value}`,
      label: es.shell.density[value],
      checked: preferences.density === value,
      onSelect: () => set("density", value),
    })),
    ...TIME_ZONES.map(([value, label]) => ({
      id: `tz-${value}`,
      label,
      checked: preferences.timeZone === value,
      onSelect: () => set("timeZone", value),
    })),
    { id: "account", label: es.shell.account, onSelect: onAccount },
    {
      id: "sign-out",
      label: es.shell.signOut,
      destructive: true,
      onSelect: async () => {
        await authClient.signOut();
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
      {failed ? (
        <span role="alert" className="text-label text-sys-critical-fg">
          {es.shell.preferenceFailed}
        </span>
      ) : null}
      <Menu
        label={es.shell.userMenu}
        items={items}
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
