// No colour, spacing or font literals in application code: values come from the tokens
// (src/shared/tokens). Flags colour literals (hex, oklch, rgb, hsl) and Tailwind arbitrary pixel or
// rem values in src/**/*.{ts,tsx}. The allow-list is shrink-only and every entry carries a reason.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const PATTERNS: [string, RegExp][] = [
  ["colour literal", /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])|\b(?:oklch|rgba?|hsla?)\(/],
  ["arbitrary size", /-\[-?[\d.]+(?:px|rem|em)\]/],
];

/** `file` plus the literal that is tolerated, with the reason it cannot be a token. */
export const ALLOWED: { file: string; literal: string; reason: string }[] = [
  {
    file: "src/app/layout.tsx",
    literal: "#fffaf2",
    reason: "Next.js viewport themeColor needs a literal; equals the light canvas token",
  },
  {
    file: "src/shared/ui/button.tsx",
    literal: "-[18px]",
    reason: "icon glyph size inside the round icon button; becomes a kit size in M5.1b",
  },
  {
    file: "src/shared/ui/sections.tsx",
    literal: "-[0.06em]",
    reason: "section-label letter spacing; becomes a tracking token when the kit core lands",
  },
];

export function findLiterals(file: string, source: string): string[] {
  const hits: string[] = [];
  source.split("\n").forEach((line, index) => {
    for (const [label, pattern] of PATTERNS) {
      const match = pattern.exec(line);
      if (!match) continue;
      const tolerated = ALLOWED.some((a) => a.file === file && a.literal === match[0]);
      if (!tolerated) hits.push(`${file}:${index + 1} ${label} ${match[0]}`);
    }
  });
  return hits;
}

function main(): number {
  const files = execFileSync("git", ["ls-files", "src"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.startsWith("src/shared/tokens/"));
  const hits = files.flatMap((f) => findLiterals(f, readFileSync(path.join(root, f), "utf8")));
  for (const hit of hits) console.error(hit);
  console.log(hits.length === 0 ? "no literals" : `${hits.length} literal(s)`);
  return hits.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = main();
