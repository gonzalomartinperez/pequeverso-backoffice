"use client";
import { Search } from "lucide-react";
import { lazy, type RefObject, Suspense, useEffect, useRef, useSyncExternalStore } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { KitButton } from "#shared/kit/button.tsx";
import { Dialog } from "#shared/kit/dialog.tsx";
import { Kbd } from "#shared/kit/kbd.tsx";
import type { Command } from "./command-model.ts";
import { type CommandAction, PALETTE_KEYSHORTCUTS, paletteHint } from "./shortcut-model.ts";

const loadBody = () => import("./palette-body.tsx");
const PaletteBody = lazy(() => loadBody().then((module) => ({ default: module.PaletteBody })));

const subscribe = () => () => {};
/** Platform hint for the trigger: the server and the first client render say Ctrl, so hydration matches. */
function useIsMac(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );
}

/**
 * Topbar trigger of the palette: a button with a visible name and the Ctrl/Cmd+K hint (the hint
 * hides on touch screens, where there is no keyboard to press).
 */
export function PaletteTrigger({
  onOpen,
  triggerRef,
}: {
  onOpen: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const mac = useIsMac();
  return (
    <KitButton
      ref={triggerRef}
      variant="secondary"
      className="px-2.5 sm:px-4"
      onClick={onOpen}
      onPointerEnter={() => void loadBody()}
      onFocus={() => void loadBody()}
      aria-keyshortcuts={PALETTE_KEYSHORTCUTS}
    >
      <Search aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{es.shell.palette.trigger}</span>
      <Kbd aria-hidden="true" className="hidden lg:inline-flex pointer-coarse:hidden">
        {paletteHint(mac)}
      </Kbd>
    </KitButton>
  );
}

/**
 * The palette: a native modal `<dialog>` (kit Dialog) around an owned combobox. Focus stays in the
 * input and the highlighted option is exposed with `aria-activedescendant`; arrows move it, Enter
 * runs it, Escape closes. The body mounts on open, so every opening starts with an empty query.
 */
export function CommandPalette({
  open,
  onClose,
  commands,
  onRun,
  triggerRef,
}: {
  open: boolean;
  onClose: () => void;
  commands: Command[];
  onRun: (action: CommandAction) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const input = useRef<HTMLInputElement>(null);
  // Fetch the body when the browser is idle, so the first opening rarely waits for it.
  useEffect(() => {
    const run = () => void loadBody();
    if (window.requestIdleCallback) window.requestIdleCallback(run);
    else window.setTimeout(run, 1500);
  }, []);
  // Closing hands focus back to whatever opened it; when that was no control (the `/` key from the
  // page body), the trigger gets it.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) {
      triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open, triggerRef]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={es.shell.palette.title}
      closeLabel={es.shell.palette.close}
      initialFocus={input}
    >
      {open ? (
        <Suspense fallback={null}>
          <PaletteBody commands={commands} onRun={onRun} input={input} />
        </Suspense>
      ) : null}
    </Dialog>
  );
}
