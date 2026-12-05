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

/** Motion durations (Tailwind `duration-*`, `animate-[..]`, CSS transition/animation) stay in 150-300 ms. */
export const MOTION_MIN_MS = 150;
export const MOTION_MAX_MS = 300;
const MOTION_LINE = /duration|animat|transition/i;
const DURATION = /(?<![A-Za-z0-9.-])(\d+(?:\.\d+)?)(ms|s)(?![A-Za-z0-9])|\bduration-(\d+)\b/g;

/**
 * Out-of-range durations on motion lines. Exempt: the reduced-motion collapse (<= 10 ms) and endless
 * loops (`infinite`: a skeleton pulse or spinner is not a transition between states).
 */
export function findMotion(file: string, source: string): string[] {
  const hits: string[] = [];
  source.split("\n").forEach((line, index) => {
    if (!MOTION_LINE.test(line) || /infinite/.test(line)) return;
    for (const match of line.matchAll(DURATION)) {
      const ms = match[3] ? Number(match[3]) : Number(match[1]) * (match[2] === "s" ? 1000 : 1);
      if (ms <= 10 || (ms >= MOTION_MIN_MS && ms <= MOTION_MAX_MS)) continue;
      hits.push(
        `${file}:${index + 1} motion duration ${match[0]} outside ${MOTION_MIN_MS}-${MOTION_MAX_MS} ms`,
      );
    }
  });
  return hits;
}

/** Duration tokens of the structure pack (DTCG `$type: duration`, values like "150ms"). */
export function findMotionTokens(file: string, json: string): string[] {
  const hits: string[] = [];
  const visit = (node: unknown, trail: string): void => {
    if (typeof node !== "object" || node === null) return;
    const entry = node as Record<string, unknown>;
    if (entry.$type === "duration" && typeof entry.$value === "string") {
      hits.push(...findMotion(`${file}#${trail}`, `duration ${entry.$value}`));
      return;
    }
    for (const [key, child] of Object.entries(entry)) visit(child, trail ? `${trail}.${key}` : key);
  };
  visit(JSON.parse(json), "");
  return hits;
}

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
  const read = (f: string) => readFileSync(path.join(root, f), "utf8");
  hits.push(
    ...files.flatMap((f) => findMotion(f, read(f))),
    ...findMotion("src/app/globals.css", read("src/app/globals.css")),
    ...findMotionTokens(
      "src/shared/tokens/structure.tokens.json",
      read("src/shared/tokens/structure.tokens.json"),
    ),
  );
  for (const hit of hits) console.error(hit);
  console.log(hits.length === 0 ? "no literals" : `${hits.length} literal(s)`);
  return hits.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = main();
