import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { ChartTable } from "./chart-table.tsx";
import {
  type HeatCell,
  type HeatStep,
  heatLabel,
  heatLegend,
  heatMax,
  heatStep,
} from "./heatmap.ts";
import { GapPattern, LINE } from "./marks.tsx";

const STEP_FILL: Record<HeatStep, string> = {
  1: "fill-sys-viz-seq-1",
  2: "fill-sys-viz-seq-2",
  3: "fill-sys-viz-seq-3",
  4: "fill-sys-viz-seq-4",
  5: "fill-sys-viz-seq-5",
};
const CELL = 10;

function Key({
  id,
  kind,
  text,
}: {
  id: string;
  kind: HeatStep | "withheld" | "empty";
  text: string;
}) {
  return (
    <li className="flex items-center gap-1.5">
      <svg aria-hidden="true" viewBox="0 0 12 12" className="chart-key size-4 shrink-0">
        {kind === "withheld" ? (
          <defs>
            <GapPattern id={`${id}-key-gap`} />
          </defs>
        ) : null}
        <rect
          width="12"
          height="12"
          rx="2"
          strokeWidth="1"
          fill={kind === "withheld" ? `url(#${id}-key-gap)` : undefined}
          className={
            typeof kind === "number"
              ? `chart-heat ${STEP_FILL[kind]} stroke-sys-fg-muted`
              : LINE.edge
          }
        />
      </svg>
      {text}
    </li>
  );
}

/**
 * Owned server-rendered SVG heatmap: five discrete steps, the value written in every cell,
 * hatch for withheld cells, and a text legend. No client JavaScript; the table twin has the data.
 */
export function Heatmap({
  id,
  label,
  columns,
  rows,
  cells,
  twin,
}: {
  id: string;
  label: string;
  columns: number;
  rows: number;
  cells: HeatCell[];
  twin: { caption: string; headLabel: string; valueLabel: string };
}) {
  const max = heatMax(cells);
  const byPosition = new Map(cells.map((c) => [`${c.x}:${c.y}`, c]));
  return (
    <figure className="chart-frame m-0 min-w-0">
      <svg
        role="img"
        aria-label={label}
        aria-describedby={`${id}-table`}
        viewBox={`0 0 ${columns * CELL} ${rows * CELL}`}
        className="chart-plot block h-auto w-full max-w-md"
      >
        <defs>
          <GapPattern id={`${id}-gap`} />
        </defs>
        {Array.from({ length: columns * rows }, (_, index) => {
          const x = index % columns;
          const y = Math.floor(index / columns);
          const cell = byPosition.get(`${x}:${y}`);
          const box = { x: x * CELL + 0.5, y: y * CELL + 0.5, width: CELL - 1, height: CELL - 1 };
          return (
            <g key={`${x}:${y}`}>
              <rect
                {...box}
                rx="1"
                strokeWidth="0.4"
                fill={cell?.state === "withheld" ? `url(#${id}-gap)` : undefined}
                className={
                  cell?.state === "value"
                    ? `chart-heat ${STEP_FILL[heatStep(cell.value, max)]} stroke-sys-fg-muted`
                    : LINE.edge
                }
              />
              {cell?.state === "value" ? (
                <text
                  x={box.x + box.width / 2}
                  y={box.y + box.height / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={heatLabel(cell.value).size}
                  strokeWidth="0.9"
                  className="chart-heat-text fill-sys-fg stroke-sys-surface-raised [paint-order:stroke]"
                >
                  {heatLabel(cell.value).text}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <ul className="mt-3 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-caption">
        {heatLegend(max).map((entry) => (
          <Key
            key={entry.step}
            id={id}
            kind={entry.step}
            text={
              entry.from === entry.to
                ? String(entry.from)
                : es.charts.heatRange(entry.from, entry.to)
            }
          />
        ))}
        <Key id={id} kind="withheld" text={es.charts.heatWithheld} />
        <Key id={id} kind="empty" text={es.charts.heatEmpty} />
      </ul>
      <ChartTable
        id={`${id}-table`}
        caption={twin.caption}
        headLabel={twin.headLabel}
        columns={[twin.valueLabel]}
        rows={cells.map((c) => ({
          key: `${c.x}:${c.y}`,
          head: `${c.x}, ${c.y}`,
          cells: [c.state === "withheld" ? es.charts.heatWithheld : f.count(c.value)],
        }))}
      />
    </figure>
  );
}
