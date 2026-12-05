"use client";
import { useEffect, useRef } from "react";
import {
  handleKey,
  isTypingTarget,
  OPEN_OVERLAY_SELECTOR,
  type Pending,
  type ShortcutAction,
} from "./shortcut-model.ts";

/** A dialog or a menu is open: single-key shortcuts must leave the keyboard to it. */
function modalOpen(): boolean {
  return document.querySelector(OPEN_OVERLAY_SELECTOR) !== null;
}

const typingIn = (event: KeyboardEvent) =>
  isTypingTarget(event.target instanceof HTMLElement ? event.target : null);

/**
 * Feeds document key presses to the shortcut model and runs the action it returns. The listener is
 * attached once (the latest `run` is read from a ref) so the `g` prefix survives re-renders.
 */
export function useShellShortcuts({
  owner,
  singleKeys,
  paletteOpen,
  run,
}: {
  owner: boolean;
  singleKeys: boolean;
  paletteOpen: boolean;
  run: (action: ShortcutAction) => void;
}) {
  const latest = useRef({ owner, singleKeys, paletteOpen, run });
  latest.current = { owner, singleKeys, paletteOpen, run };
  useEffect(() => {
    let pending: Pending = null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        pending = null;
        return;
      }
      const { owner, singleKeys, paletteOpen, run } = latest.current;
      const result = handleKey(
        pending,
        event,
        { owner, singleKeys, paletteOpen, typing: typingIn(event), modalOpen: modalOpen() },
        event.timeStamp,
      );
      pending = result.pending;
      if (result.consume) event.preventDefault();
      if (result.action) run(result.action);
    };
    document.addEventListener("keydown", onKeyDown);
    // Observable readiness: browser tests wait for it instead of guessing when hydration ends.
    const root = document.documentElement;
    root.dataset.shortcutsReady = "true";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      delete root.dataset.shortcutsReady;
    };
  }, []);
}
