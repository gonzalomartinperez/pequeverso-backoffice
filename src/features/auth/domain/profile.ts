/** Display rules for what an identity provider tells us about a person (pure). */

const NAME_MAX = 100;

/** Control characters, bidi controls and zero-width marks: never shown, they can reorder or hide text. */
const HIDDEN = new Set([
  0x00ad, 0x061c, 0x180e, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x2028, 0x2029, 0x202a, 0x202b,
  0x202c, 0x202d, 0x202e, 0x2060, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff,
]);

function visible(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return code > 0x1f && !(code >= 0x7f && code <= 0x9f) && !HIDDEN.has(code);
}

/**
 * A provider-supplied name as the profile may show it: hidden characters removed, white space
 * collapsed, at most 100 characters; anything that is not text, or is empty afterwards, is null.
 */
export function cleanDisplayName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = Array.from(raw).filter(visible).join("").replace(/\s+/g, " ").trim();
  const name = Array.from(text).slice(0, NAME_MAX).join("").trim();
  return name === "" ? null : name;
}
