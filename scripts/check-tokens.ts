// Token contract (design playbook section 5.2): both themes define every semantic key, text and
// non-text pairs meet their contrast floors, chart marks stay distinguishable under colour-vision
// deficiency, and the committed theme.css equals the generated one. Runs in `npm test` and
// `npm run tokens:check`.
import { readFileSync } from "node:fs";
import {
  buildThemeColorTs,
  buildThemeCss,
  flatten,
  loadPacks,
  type Packs,
  THEME_COLOR_PATH,
  THEME_PATH,
} from "./build-tokens.ts";
import {
  composite,
  contrast,
  type Deficiency,
  distance,
  parseColor,
  type Rgb,
  simulate,
} from "./token-color.ts";

export const REQUIRED_KEYS = [
  ...["canvas", "surface", "surface-raised", "surface-inset", "surface-hover", "surface-selected"],
  "overlay",
  ...["fg", "fg-secondary", "fg-muted", "fg-on-accent", "fg-link"],
  ...["line-subtle", "line", "line-control", "ring"],
  ...["accent", "accent-hover", "accent-fg", "accent-soft", "accent-text", "highlight"],
  ...["ok", "warn", "critical", "info", "unknown", "plum"].flatMap((s) => [
    s,
    `${s}-fg`,
    `${s}-soft`,
    `${s}-line`,
  ]),
  ...[1, 2, 3, 4, 5].map((n) => `viz-${n}`),
  ...[1, 2, 3, 4, 5].map((n) => `viz-seq-${n}`),
  ...["viz-grid", "viz-axis", "viz-withheld"],
  ...["shadow-1", "shadow-2", "shadow-3", "border-elev"],
] as const;

const STATUSES = ["ok", "warn", "critical", "info", "unknown", "plum"] as const;
const GROUNDS = ["canvas", "surface", "surface-raised", "surface-inset"] as const;
const CVD: Deficiency[] = ["protanopia", "deuteranopia", "tritanopia"];
/** Minimum OKLab distance between any two chart series after simulation (measured floor). */
export const CVD_MIN_DISTANCE = 0.045;

type Theme = Record<string, string>;

function resolve(packs: Packs, value: string): string {
  const ref = /^\{ref\.([\w-]+)\}$/.exec(value);
  if (!ref?.[1]) return value;
  const leaf = flatten(packs.atelier.ref as never).find(([name]) => name === ref[1]);
  if (!leaf) throw new Error(`Unknown reference ${value}`);
  return String(leaf[1].$value);
}

export function themes(packs: Packs): Record<"light" | "dark", Theme> {
  const sys = packs.atelier.sys as Record<"light" | "dark", never>;
  const read = (tree: never) =>
    Object.fromEntries(
      flatten(tree).map(([name, leaf]) => [name, resolve(packs, String(leaf.$value))]),
    );
  return { light: read(sys.light), dark: read(sys.dark) };
}

/** Opaque colour of `key`, composited over `ground` when it carries alpha. */
function solid(theme: Theme, key: string, ground: Rgb): Rgb {
  const value = theme[key];
  if (value === undefined) throw new Error(`Missing semantic key ${key}`);
  return composite(parseColor(value), ground);
}

export function checkTokens(packs: Packs = loadPacks(), committedCss?: string): string[] {
  try {
    return runChecks(packs, committedCss);
  } catch (error) {
    return [`token pack error: ${(error as Error).message}`];
  }
}

function runChecks(packs: Packs, committedCss?: string): string[] {
  const errors: string[] = [];
  const all = themes(packs);
  for (const name of ["light", "dark"] as const) {
    const theme = all[name];
    const missing = REQUIRED_KEYS.filter((key) => !(key in theme));
    const extra = Object.keys(theme).filter(
      (key) => !(REQUIRED_KEYS as readonly string[]).includes(key),
    );
    for (const key of missing) errors.push(`${name}: semantic key missing: ${key}`);
    for (const key of extra) errors.push(`${name}: unknown semantic key: ${key}`);
    if (missing.length > 0) continue;

    if (parseColor(theme.canvas ?? "").alpha !== 1) errors.push(`${name}: canvas must be opaque`);
    const canvas = solid(theme, "canvas", [1, 1, 1]);
    const ground = (key: string) => solid(theme, key, canvas);
    const need = (label: string, fg: Rgb, bg: Rgb, floor: number) => {
      const ratio = contrast(fg, bg);
      if (ratio < floor) errors.push(`${name}: ${label} ${ratio.toFixed(2)}:1 is below ${floor}:1`);
    };
    for (const g of GROUNDS) {
      const bg = ground(g);
      need(`fg on ${g}`, solid(theme, "fg", bg), bg, 7);
      need(`fg-secondary on ${g}`, solid(theme, "fg-secondary", bg), bg, 7);
      need(`fg-muted on ${g}`, solid(theme, "fg-muted", bg), bg, 4.5);
      need(`fg-link on ${g}`, solid(theme, "fg-link", bg), bg, 4.5);
      need(`accent-text on ${g}`, solid(theme, "accent-text", bg), bg, 4.5);
      need(`ring on ${g}`, solid(theme, "ring", bg), bg, 3);
      need(`line-control on ${g}`, solid(theme, "line-control", bg), bg, 3);
      need(`viz-axis on ${g}`, solid(theme, "viz-axis", bg), bg, 4.5);
      need(`viz-withheld on ${g}`, solid(theme, "viz-withheld", bg), bg, 3);
      for (const n of [1, 2, 3, 4, 5])
        need(`viz-${n} on ${g}`, solid(theme, `viz-${n}`, bg), bg, 3);
      for (const s of STATUSES) {
        need(`${s} on ${g}`, solid(theme, s, bg), bg, 4.5);
        need(`${s}-line on ${g}`, solid(theme, `${s}-line`, bg), bg, 3);
      }
    }
    const surface = ground("surface");
    for (const s of STATUSES) {
      const soft = solid(theme, `${s}-soft`, surface);
      need(`${s}-fg on ${s}-soft`, solid(theme, `${s}-fg`, soft), soft, 4.5);
    }
    // Tinted fills. `highlight` is a marker behind emphasised words only: no muted text on it.
    const fills = [
      "surface-hover",
      "surface-selected",
      "accent-soft",
      ...STATUSES.map((s) => `${s}-soft`),
    ];
    for (const key of [...fills, "highlight"]) {
      const bg = solid(theme, key, surface);
      need(`fg on ${key}`, solid(theme, "fg", bg), bg, 7);
      need(`fg-secondary on ${key}`, solid(theme, "fg-secondary", bg), bg, 4.5);
    }
    for (const key of fills) {
      const bg = solid(theme, key, surface);
      for (const text of ["fg-muted", "fg-link", "accent-text"])
        need(`${text} on ${key}`, solid(theme, text, bg), bg, 4.5);
      need(`ring on ${key}`, solid(theme, "ring", bg), bg, 3);
    }
    const accent = solid(theme, "accent", surface);
    need("fg-on-accent on accent", solid(theme, "fg-on-accent", accent), accent, 7);
    for (const key of ["critical", "critical-fg"])
      need(`surface on ${key}`, surface, solid(theme, key, surface), 4.5);
    need("accent-fg on accent", solid(theme, "accent-fg", accent), accent, 7);

    const marks = [1, 2, 3, 4, 5].map((n) => solid(theme, `viz-${n}`, surface));
    for (const kind of CVD) {
      const seen = marks.map((mark) => simulate(mark, kind));
      for (let a = 0; a < seen.length; a += 1)
        for (let b = a + 1; b < seen.length; b += 1) {
          const gap = distance(seen[a] as Rgb, seen[b] as Rgb);
          if (gap < CVD_MIN_DISTANCE)
            errors.push(
              `${name}: viz-${a + 1} and viz-${b + 1} differ by ${gap.toFixed(3)} under ${kind}`,
            );
        }
    }
  }
  const css = committedCss ?? readFileSync(THEME_PATH, "utf8");
  if (css !== buildThemeCss(packs)) errors.push("theme.css is stale: run `npm run tokens:build`");
  if (readFileSync(THEME_COLOR_PATH, "utf8") !== buildThemeColorTs(packs))
    errors.push("theme-color.ts is stale: run `npm run tokens:build`");
  return errors;
}

if (import.meta.main) {
  const errors = checkTokens();
  for (const error of errors) console.error(error);
  console.log(errors.length === 0 ? "token contract ok" : `${errors.length} token violation(s)`);
  process.exitCode = errors.length === 0 ? 0 : 1;
}
