// Colour maths for the token contract: parses hex and oklch(), composites alpha, computes WCAG 2
// contrast and simulates colour-vision deficiency. No dependencies; sRGB is the target gamut.

export type Rgb = readonly [number, number, number]; // sRGB 0..1, gamma encoded
export type Rgba = { rgb: Rgb; alpha: number };

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Parses `#rrggbb`, `#rgb`, `white`, `transparent` or `oklch(L C H [/ alpha%])`. */
export function parseColor(input: string): Rgba {
  const text = input.trim().toLowerCase();
  if (text === "white") return { rgb: [1, 1, 1], alpha: 1 };
  if (text === "black") return { rgb: [0, 0, 0], alpha: 1 };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (hex?.[1]) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join("") : hex[1];
    const channel = (index: number) => Number.parseInt(digits.slice(index, index + 2), 16) / 255;
    return { rgb: [channel(0), channel(2), channel(4)], alpha: 1 };
  }
  const oklch = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/.exec(
    text,
  );
  if (oklch) {
    const [, l, c, h, a, percent] = oklch;
    const alpha = a === undefined ? 1 : Number(a) / (percent ? 100 : 1);
    return { rgb: oklchToRgb(Number(l), Number(c), Number(h)), alpha };
  }
  throw new Error(`Unsupported colour: ${input}`);
}

function oklchToRgb(l: number, c: number, h: number): Rgb {
  const radians = (h * Math.PI) / 180;
  const a = c * Math.cos(radians);
  const b = c * Math.sin(radians);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return [
    fromLinear(clamp01(lin[0] ?? 0)),
    fromLinear(clamp01(lin[1] ?? 0)),
    fromLinear(clamp01(lin[2] ?? 0)),
  ];
}

/** Source-over compositing of `top` on an opaque `bottom`. */
export function composite(top: Rgba, bottom: Rgb): Rgb {
  const mix = (index: 0 | 1 | 2) => top.rgb[index] * top.alpha + bottom[index] * (1 - top.alpha);
  return [mix(0), mix(1), mix(2)];
}

export function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(toLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two opaque colours. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export type Deficiency = "protanopia" | "deuteranopia" | "tritanopia";

// Machado, Oliveira and Fernandes (2009), severity 1.0, applied in linear RGB.
const MACHADO: Record<Deficiency, readonly number[]> = {
  protanopia: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  deuteranopia: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  tritanopia: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
};

export function simulate(rgb: Rgb, kind: Deficiency): Rgb {
  const [r, g, b] = rgb.map(toLinear) as [number, number, number];
  const m = MACHADO[kind];
  const out = [0, 3, 6].map((row) =>
    fromLinear(clamp01((m[row] ?? 0) * r + (m[row + 1] ?? 0) * g + (m[row + 2] ?? 0) * b)),
  );
  return [out[0] ?? 0, out[1] ?? 0, out[2] ?? 0];
}

/** Euclidean distance in OKLab, the perceptual metric of the neighbour rule. */
export function distance(a: Rgb, b: Rgb): number {
  const [la, aa, ba] = toOklab(a);
  const [lb, ab, bb] = toOklab(b);
  return Math.hypot(la - lb, aa - ab, ba - bb);
}

function toOklab(rgb: Rgb): [number, number, number] {
  const [r, g, b] = rgb.map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((c) =>
      Math.round(clamp01(c) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
