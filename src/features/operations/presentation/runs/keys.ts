import { hasModifier } from "#shared/kit/roving.ts";

/** Selectors for "the user is typing" and "the click belongs to a control inside the row". */
export const TYPING = "input, textarea, select, [contenteditable]";
export const CONTROLS = "a, button";

export type KeyAction = "next" | "prev" | "peek" | "route" | null;

/**
 * What a key does inside the runs table. Pure so the rules are tested without a browser: typing
 * fields are never hijacked, Cmd or Ctrl plus Enter opens the route, `Enter` opens the peek only
 * from the row itself (a link or button keeps its own Enter), and other modifiers pass through.
 */
export function keyAction(input: {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  typing: boolean;
  onRow: boolean;
}): KeyAction {
  if (input.typing) return null;
  if (input.key === "Enter" && (input.metaKey || input.ctrlKey)) return "route";
  if (hasModifier(input)) return null;
  const key = input.key.toLowerCase();
  if (key === "j") return "next";
  if (key === "k") return "prev";
  return input.key === "Enter" && input.onRow ? "peek" : null;
}
