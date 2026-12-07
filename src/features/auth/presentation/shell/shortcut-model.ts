import type { Route } from "next";
import { es } from "#shared/i18n/messages/client.ts";
import type { Preferences } from "#shared/lib/preferences.ts";
import { DESTINATIONS, type Destination, destinationsFor } from "./nav-model.ts";

/**
 * Shortcut model (design playbook section 11): pure, so the key handling is tested without a
 * browser. `handleKey` is a small state machine (the `g` prefix with its timeout) plus a matcher;
 * the shell hook only feeds it keyboard events and runs the action it returns.
 */
export type ShortcutAction =
  | { type: "palette" }
  | { type: "help" }
  | { type: "go"; href: Route }
  | { type: "rail" }
  | { type: "theme" }
  | { type: "density" }
  | { type: "refresh" };

/** Everything a palette command may run: the shortcut actions plus explicit preference choices. */
export type CommandAction =
  | ShortcutAction
  | { type: "setTheme"; value: Preferences["theme"] }
  | { type: "setDensity"; value: Preferences["density"] };

export type KeyEventLike = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  /** Safari reports 229 for keys that belong to an IME composition. */
  keyCode?: number;
  /** AltGraph types characters on many layouts (`[` is AltGr+8 or AltGr+` in Spanish ones). */
  getModifierState?: (key: string) => boolean;
};

export type KeyContext = {
  owner: boolean;
  /** Focus is in a text control: single keys are text there. */
  typing: boolean;
  /** Any dialog or menu is open. */
  modalOpen: boolean;
  /** Single-key shortcuts are switched on (the "Atajos de una tecla" preference). */
  singleKeys: boolean;
  /** The command palette is the open dialog (Ctrl/Cmd+K then closes it). */
  paletteOpen: boolean;
};

/** Value of `aria-keyshortcuts` on the palette trigger. */
export const PALETTE_KEYSHORTCUTS = "Control+K Meta+K";

/** Matches an open dialog or menu: single-key shortcuts leave the keyboard to it. */
export const OPEN_OVERLAY_SELECTOR = "dialog[open], [popover]:popover-open";

/** The palette hint on the trigger for the platform (Command on Apple systems). */
export const paletteHint = (mac: boolean) => (mac ? "⌘K" : "Ctrl K");

/** Time allowed between `g` and its destination key. */
export const SEQUENCE_TIMEOUT_MS = 1200;

/** The key after `g` for each destination. */
export const GO_KEYS: Record<Destination["id"], string> = {
  overview: "r",
  runs: "e",
  usage: "c",
  activity: "a",
  catalog: "k",
  access: "s",
};

export type Pending = { at: number } | null;
export type KeyResult = { pending: Pending; action: ShortcutAction | null; consume: boolean };

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);
const TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** True when the focused element takes text (or a choice by typing): single keys must not fire. */
export function isTypingTarget(
  target: { tagName?: string; isContentEditable?: boolean } | null,
): boolean {
  if (!target) return false;
  return Boolean(target.isContentEditable) || TEXT_TAGS.has((target.tagName ?? "").toUpperCase());
}

const idle = (pending: Pending, consume = false): KeyResult => ({
  pending,
  action: null,
  consume,
});

function plainKey(event: KeyEventLike): string {
  return event.key.length === 1 && !event.shiftKey ? event.key.toLowerCase() : event.key;
}

const SINGLE_KEYS: Record<string, ShortcutAction> = {
  "/": { type: "palette" },
  "?": { type: "help" },
  "[": { type: "rail" },
  t: { type: "theme" },
  d: { type: "density" },
  r: { type: "refresh" },
};

/** The destination a `g` + key pair opens for the role, or null (the owner-only one never for a viewer). */
export function goDestination(key: string, owner: boolean): Destination | null {
  const id = Object.keys(GO_KEYS).find((name) => GO_KEYS[name as Destination["id"]] === key);
  return destinationsFor(owner).find((item) => item.id === id) ?? null;
}

function commandKey(event: KeyEventLike, context: KeyContext): KeyResult {
  if (context.modalOpen && !context.paletteOpen) return idle(null);
  return event.repeat
    ? idle(null, true)
    : { pending: null, action: { type: "palette" }, consume: true };
}

/** The key after a live `g`: a destination opens it, anything else cancels (never fires by chance). */
function sequenceKey(pending: Pending, key: string, owner: boolean, now: number): KeyResult | null {
  if (!pending || now - pending.at > SEQUENCE_TIMEOUT_MS) return null;
  const destination = goDestination(key, owner);
  if (destination) {
    return { pending: null, action: { type: "go", href: destination.href }, consume: true };
  }
  return key === "g" ? null : idle(null);
}

const isAltGraph = (event: KeyEventLike) => Boolean(event.getModifierState?.("AltGraph"));

/** True while an IME composes: Enter and letters then belong to the input method. */
export const isComposing = (event: Pick<KeyEventLike, "isComposing" | "key" | "keyCode">) =>
  Boolean(event.isComposing) || event.key === "Process" || event.keyCode === 229;

/** A held Ctrl, Cmd or Alt; AltGraph (Windows reports it as Ctrl+Alt) is just typing a character. */
const isModified = (event: KeyEventLike) =>
  !isAltGraph(event) && (event.ctrlKey || event.metaKey || event.altKey);

function isCommandK(event: KeyEventLike): boolean {
  const command =
    (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !isAltGraph(event);
  return command && event.key.toLowerCase() === "k";
}

/** Text focus, an open dialog or menu, or a held modifier: a plain key is not a shortcut then. */
const isBlocked = (event: KeyEventLike, context: KeyContext) =>
  !context.singleKeys || context.typing || context.modalOpen || isModified(event);

/**
 * One key press. Ctrl/Cmd+K works everywhere (it is not a character); every other shortcut is a
 * plain key that needs no modifier, no text focus and no open dialog or menu. `consume` tells the
 * caller to `preventDefault` (so `/` does not start Firefox quick find).
 */
export function handleKey(
  pending: Pending,
  event: KeyEventLike,
  context: KeyContext,
  now: number,
): KeyResult {
  if (isComposing(event)) return idle(null);
  if (MODIFIER_KEYS.has(event.key) && !isModified(event)) return idle(pending);
  if (isCommandK(event)) return commandKey(event, context);
  if (isBlocked(event, context)) return idle(null);
  if (event.repeat) return idle(pending);
  const key = plainKey(event);
  const sequence = sequenceKey(pending, key, context.owner, now);
  if (sequence) return sequence;
  if (key === "g") return idle({ at: now }, true);
  const action = SINGLE_KEYS[key];
  return action ? { pending: null, action, consume: true } : idle(null);
}

export type ShortcutEntry = { id: string; keys: readonly string[]; label: string; owner: boolean };

/** The shortcut table the help dialog lists (the viewer's copy has no owner-only entry). */
export function shortcutsFor(owner: boolean): ShortcutEntry[] {
  const go = DESTINATIONS.map((item) => ({
    id: `go-${item.id}`,
    keys: ["g", GO_KEYS[item.id]],
    label: es.shell.shortcuts.goTo(item.label),
    owner: item.owner,
  }));
  const rest: ShortcutEntry[] = [
    {
      id: "palette",
      keys: [es.shell.shortcuts.mod, "K"],
      label: es.shell.commands.search,
      owner: false,
    },
    { id: "palette-slash", keys: ["/"], label: es.shell.commands.search, owner: false },
    { id: "rail", keys: ["["], label: es.shell.commands.rail, owner: false },
    { id: "theme", keys: ["t"], label: es.shell.shortcuts.theme, owner: false },
    { id: "density", keys: ["d"], label: es.shell.shortcuts.density, owner: false },
    { id: "refresh", keys: ["r"], label: es.shell.commands.refresh, owner: false },
    { id: "help", keys: ["?"], label: es.shell.commands.help, owner: false },
  ];
  return [...rest.slice(0, 2), ...go, ...rest.slice(2)].filter((entry) => owner || !entry.owner);
}

const THEMES: readonly Preferences["theme"][] = ["system", "light", "dark"];

/** The `t` shortcut cycles system, light, dark. */
export function nextTheme(current: Preferences["theme"]): Preferences["theme"] {
  return THEMES[(THEMES.indexOf(current) + 1) % THEMES.length] ?? "system";
}

/** The `d` shortcut flips the density. */
export function nextDensity(current: Preferences["density"]): Preferences["density"] {
  return current === "comfortable" ? "compact" : "comfortable";
}
