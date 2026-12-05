# ADR 0012: Owned server-rendered SVG charts replace Recharts (M5.7)

- Status: accepted (closes the interim of M3.2, which lazy-loaded Recharts after hydration)
- Date: 2026-12-05
- Task: M5.7 (roadmap), design playbook section 8, owner decision PVB-D3

## Context

Recharts 3.10.1 was the only chart library. It is client-only (it measures the DOM), so the
dashboard shipped it as a separate lazy chunk (M3.2) and still paid its download and parse time on
every route that draws a chart. It also cannot draw a hatched gap, a glyph per series or a forced-colours
safe mark without wrapping every shape. The charts the app needs are columns, a heatmap and
horizontal bars.

## Decision

- Charts are owned SVG components in `src/shared/ui/charts/`, server components with no client
  JavaScript: `ColumnChart` (stacked or grouped, optional marker and value labels), `Heatmap`
  (five steps, hatch for withheld cells, text legend) and `ChartTable`, the data twin every chart
  carries behind a native `<details>` ("Ver como tabla").
- Geometry, tick math and series-to-bars live in pure modules (`scale.ts`, `columns.ts`,
  `heatmap.ts`, `twin.ts`) with unit and property tests; the `.tsx` files only draw.
- Colour is never the only channel: each series has a colour, a pattern (solid, diagonal, cross,
  dots) and a glyph. A missing value is a hatched gap and `null` is never drawn or written as zero.
  Under forced colours the marks are redrawn in system colours and pattern plus glyph carry the series.
- `recharts` is removed from `package.json` and the lockfile; `daily-charts-lazy.tsx` is deleted.
  `scripts/check-bundle.ts` keeps its `recharts-` marker as a regression guard (baseline 0).
- Rejected: visx or uPlot (new dependency for three chart types), Recharts behind `next/dynamic`
  (still downloads about 111 KB gz where a chart is drawn).

## Consequences

- No chart code reaches the browser; hydration cost of charts is zero.
- Sparkline and `LineChart` are not built (no consumer); add them with the first view that needs them.
- The Actividad del sitio rebuild (M5.6) reuses `Heatmap` and `ColumnChart`; the analytics click grid
  already uses `Heatmap`.

## Measurement

`node scripts/check-bundle.ts` on the production build (gzip level 9, 2026-12-05):

| | Before (develop 5b068a2) | After |
| --- | ---: | ---: |
| Recharts chunk (M2.8 measurement, 2026-11-14) | 390,967 B raw, 113,894 B gz | removed (0) |
| `/panel` first-load JS gz | 182,811 B | 181,145 B |
| `/panel/consumo` first-load JS gz | 185,442 B | 182,307 B |
| `/panel/accesos` (no chart) first-load JS gz | 187,809 B | 186,144 B |

The M3.2 lazy chunk was never part of a route's first-load list, so the route numbers move by
about 2 to 3 KB only; the saving is the 111 KB gz chunk no longer downloaded and parsed after
hydration on Resumen and Consumo. The `/panel/*` routes stay above the 170 KB budget (181 to
187 KB gz) because of the shell and framework chunks, which M5.7 does not touch (warn mode);
`/`, `/_not-found` and `/ingresar` are below it. The mobile TBT and performance acceptance
(at most 200 ms, at least 0.90) has not been measured locally and is pending the CI Lighthouse job.

## Confirmation

- `tests/unit/charts.test.ts`: geometry, ticks (property), heat steps (property) and that `package.json`
  and the lockfile contain no `recharts`.
- `tests/browser/charts.spec.ts`: every chart has a described table twin, axe in light and dark at
  1440 and 390, tick and value labels on their gridlines and bar tops, no label overlap (including
  a 45-day dataset), and the hatched gap and the series pattern and glyph under emulated forced
  colours (Chromium emulation, not a real Windows High Contrast check).
- `node scripts/check-bundle.ts`: Recharts chunk reported as none; route budgets in
  `quality/ratchets/bundle.json`.
