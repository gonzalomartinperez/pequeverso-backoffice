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

type ThemeCheck = {
  name: "light" | "dark";
  theme: Theme;
  errors: string[];
};

type ContrastPair = readonly [foreground: string, floor: number];

const CHART_SERIES = [1, 2, 3, 4, 5] as const;
const GROUND_CONTRAST: readonly ContrastPair[] = [
  ["fg", 7],
  ["fg-secondary", 7],
  ["fg-muted", 4.5],
  ["fg-link", 4.5],
  ["accent-text", 4.5],
  ["ring", 3],
  ["line-control", 3],
  ["viz-axis", 4.5],
  ["viz-withheld", 3],
  ...CHART_SERIES.map((n): ContrastPair => [`viz-${n}`, 3]),
  ...STATUSES.flatMap((status): ContrastPair[] => [
    [status, 4.5],
    [`${status}-line`, 3],
  ]),
];

const FILL_TEXT_CONTRAST: readonly ContrastPair[] = [
  ["fg", 7],
  ["fg-secondary", 4.5],
];
const FILL_DETAIL_CONTRAST: readonly ContrastPair[] = [
  ["fg-muted", 4.5],
  ["fg-link", 4.5],
  ["accent-text", 4.5],
  ["ring", 3],
];

function resolve(packs: Packs, value: string): string {
  const ref = /^\{ref\.([\w-]+)\}$/.exec(value);
  if (!ref?.[1]) return value;
  const leaf = flatten(packs.atelier.ref as never).find(([name]) => name === ref[1]);
  if (!leaf) throw new Error(`Unknown reference ${value}`);
  return String(leaf[1].$value);
}

function readTheme(packs: Packs, tree: never): Theme {
  return Object.fromEntries(
    flatten(tree).map(([name, leaf]) => [name, resolve(packs, String(leaf.$value))]),
  );
}

export function themes(packs: Packs): Record<"light" | "dark", Theme> {
  const sys = packs.atelier.sys as Record<"light" | "dark", never>;
  return { light: readTheme(packs, sys.light), dark: readTheme(packs, sys.dark) };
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

function checkSemanticKeys({ name, theme, errors }: ThemeCheck): boolean {
  const missing = REQUIRED_KEYS.filter((key) => !(key in theme));
  const extra = Object.keys(theme).filter(
    (key) => !(REQUIRED_KEYS as readonly string[]).includes(key),
  );
  for (const key of missing) errors.push(`${name}: semantic key missing: ${key}`);
  for (const key of extra) errors.push(`${name}: unknown semantic key: ${key}`);
  return missing.length === 0;
}

function checkContrast(
  { name, errors }: ThemeCheck,
  label: string,
  fg: Rgb,
  bg: Rgb,
  floor: number,
) {
  const ratio = contrast(fg, bg);
  if (ratio < floor) errors.push(`${name}: ${label} ${ratio.toFixed(2)}:1 is below ${floor}:1`);
}

function checkContrastPairs(
  check: ThemeCheck,
  background: string,
  bg: Rgb,
  pairs: readonly ContrastPair[],
) {
  for (const [key, floor] of pairs) {
    checkContrast(check, `${key} on ${background}`, solid(check.theme, key, bg), bg, floor);
  }
}

function checkSurfaceContrast(check: ThemeCheck, surface: Rgb) {
  const { theme } = check;
  for (const status of STATUSES) {
    const soft = solid(theme, `${status}-soft`, surface);
    checkContrast(
      check,
      `${status}-fg on ${status}-soft`,
      solid(theme, `${status}-fg`, soft),
      soft,
      4.5,
    );
  }

  // Tinted fills. `highlight` is a marker behind emphasised words only: no muted text on it.
  const fills = [
    "surface-hover",
    "surface-selected",
    "accent-soft",
    ...STATUSES.map((status) => `${status}-soft`),
  ];
  for (const key of [...fills, "highlight"]) {
    checkContrastPairs(check, key, solid(theme, key, surface), FILL_TEXT_CONTRAST);
  }
  for (const key of fills) {
    checkContrastPairs(check, key, solid(theme, key, surface), FILL_DETAIL_CONTRAST);
  }

  const accent = solid(theme, "accent", surface);
  checkContrast(check, "fg-on-accent on accent", solid(theme, "fg-on-accent", accent), accent, 7);
  for (const key of ["critical", "critical-fg"]) {
    checkContrast(check, `surface on ${key}`, surface, solid(theme, key, surface), 4.5);
  }
  checkContrast(check, "accent-fg on accent", solid(theme, "accent-fg", accent), accent, 7);
}

function checkChartDistance({ name, theme, errors }: ThemeCheck, surface: Rgb) {
  const marks = CHART_SERIES.map((n) => solid(theme, `viz-${n}`, surface));
  for (const kind of CVD) {
    const seen = marks.map((mark) => simulate(mark, kind));
    for (let a = 0; a < seen.length; a += 1) {
      for (let b = a + 1; b < seen.length; b += 1) {
        const gap = distance(seen[a] as Rgb, seen[b] as Rgb);
        if (gap < CVD_MIN_DISTANCE) {
          errors.push(
            `${name}: viz-${a + 1} and viz-${b + 1} differ by ${gap.toFixed(3)} under ${kind}`,
          );
        }
      }
    }
  }
}

function checkTheme(check: ThemeCheck) {
  if (!checkSemanticKeys(check)) return;

  const { name, theme, errors } = check;
  if (parseColor(theme.canvas ?? "").alpha !== 1) errors.push(`${name}: canvas must be opaque`);
  const canvas = solid(theme, "canvas", [1, 1, 1]);
  for (const ground of GROUNDS) {
    checkContrastPairs(check, ground, solid(theme, ground, canvas), GROUND_CONTRAST);
  }

  const surface = solid(theme, "surface", canvas);
  checkSurfaceContrast(check, surface);
  checkChartDistance(check, surface);
}

function runChecks(packs: Packs, committedCss?: string): string[] {
  const errors: string[] = [];
  const all = themes(packs);
  for (const name of ["light", "dark"] as const) {
    checkTheme({ name, theme: all[name], errors });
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
