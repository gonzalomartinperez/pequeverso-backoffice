"use client";
import { Menu as MenuIcon, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { IconButton } from "#shared/kit/button.tsx";
import { Dialog } from "#shared/kit/dialog.tsx";
import { cn } from "#shared/lib/cn.ts";
import type { Preferences } from "#shared/lib/preferences.ts";
import { BrandMark } from "#shared/ui/brand-mark.tsx";
import { Breadcrumbs } from "./breadcrumbs.tsx";
import { CommandPalette, PaletteTrigger } from "./command-palette.tsx";
import type { Choose } from "./preference-client.ts";
import { PreferencesProvider } from "./preferences-context.tsx";
import { ShortcutsHelp } from "./shortcuts-help.tsx";
import { SidebarNav } from "./sidebar-nav.tsx";
import { useSetPreference } from "./use-preference.tsx";
import { useShellActions } from "./use-shell-actions.tsx";
import { UserMenu } from "./user-menu.tsx";

/**
 * Page frame of /panel (design playbook section 4): sticky status strip (32 px), sidebar (232 px,
 * 56 px rail) on desktop, an overlay drawer on tablet and phone, a 48 px topbar (56 px on phones)
 * and `main#contenido`. The strip and the sidebar footer arrive as slots rendered on the server.
 * The command palette, its topbar trigger and the global shortcuts (design playbook section 11)
 * live here because they drive the shell state (rail, drawer, theme, density, refresh).
 */
export function AppShell({
  owner,
  email,
  preferences,
  strip,
  footer,
  children,
}: {
  owner: boolean;
  email: string;
  preferences: Preferences;
  strip: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [rail, setRail] = useState(preferences.nav === "rail");
  const [choices, setChoices] = useState({
    theme: preferences.theme,
    density: preferences.density,
  });
  const [drawer, setDrawer] = useState(false);
  const [keys, setKeys] = useState(preferences.keys);
  const { set, failed } = useSetPreference();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the drawer closes whenever the route changes
  useEffect(() => setDrawer(false), [pathname]);
  const toggleRail = () => {
    const next = !rail;
    setRail(next);
    set("nav", next ? "rail" : "expanded", { onFail: () => setRail(!next) });
  };
  // Theme and density apply at once on the root element and roll back if saving fails; the
  // server renders the saved value on the next load (no flash).
  const choose: Choose = (name, value) => {
    const root = document.documentElement;
    const before = { value: choices[name], applied: root.dataset[name] };
    setChoices({ ...choices, [name]: value });
    root.dataset[name] = value;
    set(name, value, {
      onFail: () => {
        setChoices((now) => ({ ...now, [name]: before.value }));
        if (before.applied) root.dataset[name] = before.applied;
      },
    });
  };
  const chooseKeys = (value: Preferences["keys"]) => {
    const before = keys;
    setKeys(value);
    set("keys", value, { onFail: () => setKeys(before) });
  };
  const {
    paletteOpen,
    setPaletteOpen,
    helpOpen,
    setHelpOpen,
    announcement,
    announce,
    commands,
    run,
    trigger,
  } = useShellActions({
    owner,
    singleKeys: keys === "on",
    choices,
    choose,
    toggleRail,
    openDrawer: () => setDrawer(true),
  });
  const brand = (
    <span className="flex min-w-0 items-center gap-2.5">
      <BrandMark size={32} />
      <span className="font-display text-card-title font-bold whitespace-nowrap text-sys-fg">
        {es.common.brand}
      </span>
    </span>
  );
  return (
    <div data-shell className="min-h-dvh bg-sys-canvas text-sys-fg">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-control focus:bg-sys-surface-raised focus:px-3 focus:py-2"
      >
        {es.panel.skipToContent}
      </a>
      <div className="sticky top-0 z-20 min-h-(--shell-strip)">{strip}</div>
      <div className="lg:flex">
        <div
          className={cn(
            "hidden flex-col gap-4 border-r border-sys-line bg-sys-surface p-2 lg:sticky lg:top-(--shell-strip) lg:z-10 lg:flex lg:h-[calc(100dvh-var(--shell-strip))] lg:shrink-0",
            rail ? "lg:w-(--shell-rail)" : "lg:w-(--shell-sidebar)",
          )}
        >
          <div className={cn("flex h-10 items-center px-1", rail && "justify-center")}>
            {rail ? <BrandMark size={32} /> : brand}
          </div>
          <SidebarNav owner={owner} rail={rail} />
          <div className="mt-auto flex flex-col gap-3">
            {rail ? null : footer}
            <IconButton
              variant="ghost"
              label={rail ? es.shell.expand : es.shell.collapse}
              onClick={toggleRail}
              className={rail ? "self-center" : "self-end"}
            >
              {rail ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <header className="shell-gutter sticky top-(--shell-strip) z-10 flex min-h-(--shell-topbar) flex-wrap items-center gap-x-3 gap-y-1 border-b border-sys-line bg-sys-surface">
            <IconButton
              variant="ghost"
              label={es.shell.openMenu}
              onClick={() => setDrawer(true)}
              className="lg:hidden"
            >
              <MenuIcon aria-hidden="true" />
            </IconButton>
            {/* The wordmark is never truncated: when it does not fit beside the controls (320 px, extreme
                text zoom) the controls wrap to a second row instead. */}
            <span className="min-w-max flex-auto sm:hidden">{brand}</span>
            <div className="hidden min-w-0 sm:block">
              <Breadcrumbs pathname={pathname} />
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {failed ? (
                <span role="alert" className="text-label text-sys-critical-fg">
                  {es.shell.preferenceFailed}
                </span>
              ) : null}
              <PaletteTrigger onOpen={() => setPaletteOpen(true)} triggerRef={trigger} />
              <UserMenu
                email={email}
                owner={owner}
                preferences={{ ...choices, keys }}
                choose={choose}
                chooseKeys={chooseKeys}
                onAccount={() => router.push("/panel/cuenta")}
                onNotice={announce}
              />
            </div>
          </header>
          <main
            id="contenido"
            tabIndex={-1}
            className="shell-gutter shell-bottom pt-6 outline-none"
          >
            <PreferencesProvider value={{ preferences: { ...choices, keys }, choose, chooseKeys }}>
              <div className="mx-auto max-w-6xl">{children}</div>
            </PreferencesProvider>
          </main>
        </div>
      </div>
      {/* Not role="status": the page keeps one named status region per view (specs address it). */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={commands}
        onRun={run}
        triggerRef={trigger}
      />
      <ShortcutsHelp
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        owner={owner}
        singleKeys={keys === "on"}
        onSingleKeys={(on) => chooseKeys(on ? "on" : "off")}
      />
      <Dialog
        open={drawer}
        onClose={() => setDrawer(false)}
        title={es.shell.drawerTitle}
        closeLabel={es.shell.closeMenu}
        side="right"
      >
        <SidebarNav owner={owner} onNavigate={() => setDrawer(false)} />
      </Dialog>
    </div>
  );
}
