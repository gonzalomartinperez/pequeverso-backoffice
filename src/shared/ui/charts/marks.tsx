import { cn } from "#shared/lib/cn.ts";
import type { Glyph, Pattern, Tone } from "./columns.ts";

/** Literal class names so Tailwind finds them. */
const TONE: Record<Tone, string> = {
  ok: "fill-sys-ok",
  critical: "fill-sys-critical",
  unknown: "fill-sys-unknown",
  warn: "fill-sys-warn",
  viz1: "fill-sys-viz-1",
};
const STROKE: Record<Tone, string> = {
  ok: "stroke-sys-ok",
  critical: "stroke-sys-critical",
  unknown: "stroke-sys-unknown",
  warn: "stroke-sys-warn",
  viz1: "stroke-sys-viz-1",
};
const GLYPH_PATH: Record<Glyph, string> = {
  check: "M2 6.5 L5 9.5 L10 3",
  cross: "M2.5 2.5 L9.5 9.5 M9.5 2.5 L2.5 9.5",
  minus: "M2 6 H10",
  pause: "M4 2.5 V9.5 M8 2.5 V9.5",
  tilde: "M1.5 7 Q3.7 3.5 6 6 T10.5 5",
};
export const LINE = {
  axis: cn("chart-axis", "stroke-sys-fg-muted"),
  grid: cn("chart-grid", "stroke-sys-viz-grid"),
  edge: cn("chart-gap-edge", "fill-none", "stroke-sys-viz-withheld"),
};
const INK = cn("chart-ink", "fill-sys-surface-raised");

/** The pattern that carries a series' second channel. Forced colours keep shape, not hue. */
export function SeriesPattern({
  id,
  tone,
  pattern,
  unit = 8,
}: {
  id: string;
  tone: Tone;
  pattern: Pattern;
  /** Pattern period in viewBox units: the plot scales down on phones, so it uses a larger one. */
  unit?: number;
}) {
  const bar = unit * 0.4;
  const mid = (unit - bar) / 2;
  return (
    <pattern
      id={id}
      width={unit}
      height={unit}
      patternUnits="userSpaceOnUse"
      patternTransform={pattern === "diagonal" ? "rotate(45)" : undefined}
    >
      <rect width={unit} height={unit} className={`chart-fill ${TONE[tone]}`} />
      {pattern === "diagonal" ? <rect width={bar} height={unit} className={INK} /> : null}
      {pattern === "cross" ? (
        <>
          <rect y={mid} width={unit} height={bar} className={INK} />
          <rect x={mid} width={bar} height={unit} className={INK} />
        </>
      ) : null}
      {pattern === "dots" ? (
        <circle cx={unit / 2} cy={unit / 2} r={unit * 0.22} className={INK} />
      ) : null}
    </pattern>
  );
}

/** Hatch for "not available": lines only, so the surface shows through. Never a zero-height bar. */
export function GapPattern({ id }: { id: string }) {
  return (
    <pattern
      id={id}
      width="6"
      height="6"
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"
    >
      <rect width="2" height="6" className="chart-gap fill-sys-viz-withheld" />
    </pattern>
  );
}

/** The glyph sits on a wider stroke in the series colour, so pattern stripes never touch it. */
export function GlyphMark({
  glyph,
  tone,
  x,
  y,
  scale = 1,
}: {
  glyph: Glyph;
  tone: Tone;
  x: number;
  y: number;
  scale?: number;
}) {
  const common = {
    d: GLYPH_PATH[glyph],
    fill: "none",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  } as const;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path {...common} strokeWidth="4.4" className={`chart-halo ${STROKE[tone]}`} />
      <path {...common} strokeWidth="1.8" className="chart-glyph stroke-sys-surface-raised" />
    </g>
  );
}

/** Legend key: the same pattern and glyph as the bars, at reading size. */
export function Swatch({
  id,
  tone,
  pattern,
  glyph,
}: {
  id: string;
  tone: Tone;
  pattern: Pattern;
  glyph: Glyph;
}) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="chart-key size-4 shrink-0">
      <defs>
        <SeriesPattern id={id} tone={tone} pattern={pattern} />
      </defs>
      <rect width="12" height="12" rx="2" fill={`url(#${id})`} />
      <GlyphMark glyph={glyph} tone={tone} x={0} y={0} />
    </svg>
  );
}

export function GapSwatch({ id }: { id: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="chart-key size-4 shrink-0">
      <defs>
        <GapPattern id={id} />
      </defs>
      <rect
        width="12"
        height="12"
        rx="2"
        fill={`url(#${id})`}
        className="chart-gap-edge stroke-sys-viz-withheld"
      />
    </svg>
  );
}
