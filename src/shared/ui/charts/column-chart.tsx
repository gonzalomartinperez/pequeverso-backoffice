import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { ChartTable } from "./chart-table.tsx";
import {
  buildColumns,
  type ChartRow,
  type ChartSeries,
  GLYPH_SCALE,
  GLYPH_SIZE,
  type Layout,
  labelStride,
  type Marker,
  PLOT,
} from "./columns.ts";
import { GapPattern, GapSwatch, GlyphMark, LINE, SeriesPattern, Swatch } from "./marks.tsx";
import { twinRows } from "./twin.ts";

export type ColumnChartProps = {
  /** Unique on the page: prefixes the pattern ids and the table id. */
  id: string;
  title: string;
  series: ChartSeries[];
  rows: ChartRow[];
  layout?: Layout;
  /** Counts use integer ticks; money does not. */
  integer?: boolean;
  /** Axis ticks, value labels and the table cells share this formatter. */
  format: (value: number) => string;
  /** Shorter formatter for the axis ticks when the exact one is too wide (money). */
  tick?: (value: number) => string;
  /** Written above the bars when true (stacked totals; use with at most 14 columns). */
  valueLabels?: boolean;
  marker?: Marker | null;
  /** Words for a column without a value, in the legend and the table (default: "Sin dato" / "No disponible"). */
  gapLabel?: string;
  /** Reading of the table twin. */
  twin: { caption: string; headLabel: string };
  className?: string;
  testId?: string;
};

/**
 * Owned server-rendered SVG column chart (no client JavaScript). Axes and labels are HTML so they
 * keep reading size; the plot scales uniformly with its container. Each series has a colour, a
 * pattern and a glyph; days without a value are hatched gaps; a table twin carries the same data.
 */
export function ColumnChart(props: ColumnChartProps) {
  const { id, title, series, rows, layout = "stacked", format, twin } = props;
  const model = buildColumns({
    series,
    rows,
    layout,
    integer: props.integer,
    marker: props.marker,
  });
  const stride = labelStride(rows.length);
  const thin = (index: number) => ({
    "data-skip": index % stride.wide === 0 ? undefined : "",
    "data-minor": index % stride.narrow === 0 ? undefined : "",
  });
  const summary = es.charts.summary(
    rows.length,
    model.peak ? `${format(model.peak.total)} (${model.peak.label})` : null,
    model.missingDays,
  );
  const hasGaps = model.columns.some((c) => c.gaps.length > 0);
  return (
    <figure
      className="chart-frame m-0 min-w-0 rounded-card border border-sys-line bg-sys-surface p-3"
      data-testid={props.testId}
    >
      <figcaption id={`${id}-title`} className="text-small font-extrabold text-sys-fg">
        {title}
      </figcaption>
      <p id={`${id}-summary`} className="mt-0.5 text-caption text-sys-fg-muted">
        {summary}
      </p>
      <ul className="mt-2 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-caption">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <Swatch id={`${id}-key-${s.key}`} tone={s.tone} pattern={s.pattern} glyph={s.glyph} />
            {s.label}
          </li>
        ))}
        {hasGaps ? (
          <li className="flex items-center gap-1.5">
            <GapSwatch id={`${id}-key-gap`} />
            {props.gapLabel ?? es.charts.gapLegend}
          </li>
        ) : null}
        {model.marker ? (
          <li className="flex items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 16 4" className="chart-key h-1 w-4 shrink-0">
              <line
                x1="0"
                x2="16"
                y1="2"
                y2="2"
                strokeWidth="2"
                strokeDasharray="4 3"
                className="stroke-sys-fg"
              />
            </svg>
            {model.marker.label}
          </li>
        ) : null}
      </ul>
      <div
        className={`mt-3 grid max-w-2xl grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2 ${props.valueLabels ? "pt-4" : ""}`}
      >
        <div aria-hidden="true" className="relative text-caption tabular-nums text-sys-fg-muted">
          {model.ticks.map((tick) => (
            <span
              key={tick.value}
              className="chart-tick absolute right-0 translate-y-1/2 leading-none"
              style={{ bottom: `${tick.pct}%` }}
            >
              {(props.tick ?? format)(tick.value)}
            </span>
          ))}
        </div>
        <div className="relative">
          <svg
            role="img"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-summary ${id}-table`}
            viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
            className="chart-plot block h-auto w-full"
          >
            <title>{title}</title>
            <defs>
              {series.map((s) => (
                <SeriesPattern
                  key={s.key}
                  id={`${id}-fill-${s.key}`}
                  tone={s.tone}
                  pattern={s.pattern}
                />
              ))}
              <GapPattern id={`${id}-gap`} />
            </defs>
            {model.ticks.map((tick) => (
              <line
                key={tick.value}
                x1="0"
                x2={PLOT.width}
                y1={tick.y}
                y2={tick.y}
                strokeWidth={tick.value === 0 ? 1.5 : 1}
                className={tick.value === 0 ? LINE.axis : LINE.grid}
              />
            ))}
            {model.columns.map((col) => (
              <g key={col.row.key}>
                {col.gaps.map((gap) => (
                  <rect
                    key={`${gap.x}-${gap.y}`}
                    {...gap}
                    fill={`url(#${id}-gap)`}
                    strokeWidth="1"
                    strokeDasharray="3 2"
                    className="chart-gap-edge stroke-sys-viz-withheld"
                  />
                ))}
                {col.bars.map((bar) => (
                  <g key={bar.series.key}>
                    <rect
                      x={bar.x}
                      y={bar.y}
                      width={bar.width}
                      height={bar.height}
                      rx="1.5"
                      strokeWidth="1.5"
                      fill={`url(#${id}-fill-${bar.series.key})`}
                      data-col={col.row.key}
                      className="chart-bar stroke-sys-surface-raised"
                    />
                    {bar.glyph ? (
                      <GlyphMark
                        glyph={bar.series.glyph}
                        tone={bar.series.tone}
                        scale={GLYPH_SCALE}
                        x={bar.x + bar.width / 2 - GLYPH_SIZE / 2}
                        y={bar.y + 2}
                      />
                    ) : null}
                  </g>
                ))}
              </g>
            ))}
            {model.marker ? (
              <line
                x1="0"
                x2={PLOT.width}
                y1={model.marker.y}
                y2={model.marker.y}
                strokeWidth="2"
                strokeDasharray="8 5"
                className="chart-marker stroke-sys-fg"
              />
            ) : null}
          </svg>
          {props.valueLabels
            ? model.columns.map((col, index) =>
                col.total === null || col.total === 0 ? null : (
                  <span
                    key={col.row.key}
                    {...thin(index)}
                    aria-hidden="true"
                    data-value-col={col.row.key}
                    className="chart-vlabel absolute -translate-x-1/2 text-caption tabular-nums text-sys-fg"
                    style={{ left: `${col.center}%`, bottom: `calc(${col.topPct}% + 0.125rem)` }}
                  >
                    {col.partial ? es.charts.atLeast(format(col.total)) : format(col.total)}
                  </span>
                ),
              )
            : null}
        </div>
        <div />
        <div aria-hidden="true" className="relative mt-1 h-4 text-caption text-sys-fg-muted">
          {model.columns.map((col, index) => (
            <span
              key={col.row.key}
              {...thin(index)}
              className="chart-xlabel absolute -translate-x-1/2 whitespace-nowrap"
              style={{ left: `${col.center}%` }}
            >
              {col.row.label}
            </span>
          ))}
        </div>
      </div>
      <ChartTable
        id={`${id}-table`}
        caption={twin.caption}
        headLabel={twin.headLabel}
        columns={series.map((s) => s.label)}
        rows={twinRows(rows, format, props.gapLabel ?? f.UNAVAILABLE)}
      />
    </figure>
  );
}
