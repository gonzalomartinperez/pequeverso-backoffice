"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import type { Preferences } from "#shared/lib/preferences.ts";
import { commandsFor } from "./command-model.ts";
import type { Choose } from "./preference-client.ts";
import { type CommandAction, nextDensity, nextTheme } from "./shortcut-model.ts";
import { useShellShortcuts } from "./use-shell-shortcuts.tsx";

/**
 * What the palette, the help dialog and the shortcuts can do to the shell: open and close the two
 * dialogs, navigate, collapse the rail (the drawer below 1024 px), change theme and density and
 * refresh the route. The shell owns the state these act on and passes the handles in.
 */
export function useShellActions({
  owner,
  singleKeys,
  choices,
  choose,
  toggleRail,
  openDrawer,
}: {
  owner: boolean;
  singleKeys: boolean;
  choices: Pick<Preferences, "theme" | "density">;
  choose: Choose;
  toggleRail: () => void;
  openDrawer: () => void;
}) {
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [refreshing, startRefresh] = useTransition();
  const [announcement, setAnnouncement] = useState("");
  const wasRefreshing = useRef(false);
  // The announcement comes when the refreshed route has rendered (the palette is long closed by
  // then, so focus restoration cannot swallow it) and clears itself after a few seconds.
  useEffect(() => {
    if (refreshing) wasRefreshing.current = true;
    else if (wasRefreshing.current) {
      wasRefreshing.current = false;
      setAnnouncement(es.shell.refreshed);
    }
  }, [refreshing]);
  useEffect(() => {
    if (!announcement) return;
    const timer = setTimeout(() => setAnnouncement(""), 4000);
    return () => clearTimeout(timer);
  }, [announcement]);
  const commands = useMemo(() => commandsFor(owner), [owner]);
  const run = (action: CommandAction) => {
    switch (action.type) {
      case "palette":
        setHelpOpen(false);
        setPaletteOpen((now) => !now);
        break;
      case "help":
        setPaletteOpen(false);
        setHelpOpen(true);
        break;
      case "go":
        setPaletteOpen(false);
        router.push(action.href);
        break;
      case "rail":
        setPaletteOpen(false);
        // Below 1024 px there is no rail: the same key opens the drawer instead.
        if (window.matchMedia("(min-width: 64rem)").matches) toggleRail();
        else openDrawer();
        break;
      case "theme":
        choose("theme", nextTheme(choices.theme));
        break;
      case "density":
        choose("density", nextDensity(choices.density));
        break;
      case "setTheme":
        setPaletteOpen(false);
        choose("theme", action.value);
        break;
      case "setDensity":
        setPaletteOpen(false);
        choose("density", action.value);
        break;
      case "refresh":
        setPaletteOpen(false);
        setAnnouncement("");
        startRefresh(() => router.refresh());
        break;
    }
  };
  useShellShortcuts({ owner, singleKeys, paletteOpen, run });
  return {
    paletteOpen,
    setPaletteOpen,
    helpOpen,
    setHelpOpen,
    announcement,
    announce: setAnnouncement,
    commands,
    run,
    trigger,
  };
}
