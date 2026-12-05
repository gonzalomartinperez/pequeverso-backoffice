import { Circle, Diamond, Square, Triangle } from "lucide-react";
import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import type { Timeline } from "./catalog-model.ts";

const SHAPE = {
  generated: Circle,
  verified: Square,
  activated: Diamond,
  attempt: Triangle,
} as const;
const LANE = 6;

/** The same four shapes as the legend glyphs: circle, square, diamond, triangle. */
function Mark({ id, x, y }: { id: string; x: number; y: number }) {
  const cls = "fill-sys-viz-1";
  if (id === "generated") return <circle cx={x} cy={y} r="1.5" className={cls} />;
  if (id === "verified")
    return <rect x={x - 1.4} y={y - 1.4} width="2.8" height="2.8" className={cls} />;
  if (id === "activated")
    return (
      <rect
        x={x - 1.3}
        y={y - 1.3}
        width="2.6"
        height="2.6"
        transform={`rotate(45 ${x} ${y})`}
        className={cls}
      />
    );
  return (
    <polygon
      points={`${x},${y - 1.7} ${x + 1.7},${y + 1.4} ${x - 1.7},${y + 1.4}`}
      className={cls}
    />
  );
}

/** Owned server-rendered SVG: one lane per event on a shared time axis, with a text twin below. */
export function TimelineRuler({ timeline }: { timeline: Timeline }) {
  const height = LANE * 4;
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="timeline">
      <h2 className="text-card-title">{es.catalogo.timeline.title}</h2>
      <p className="mt-1 text-compact text-sys-fg-muted">{es.catalogo.timeline.description}</p>
      {timeline.points.length === 0 ? (
        <p className="mt-3 text-compact">{timeline.label}</p>
      ) : (
        <>
          <svg
            role="img"
            aria-label={timeline.label}
            viewBox={`0 0 100 ${height}`}
            className="mt-3 block w-full max-w-3xl"
          >
            {[0, 1, 2, 3].map((lane) => (
              <line
                key={lane}
                x1="0"
                x2="100"
                y1={lane * LANE + LANE / 2}
                y2={lane * LANE + LANE / 2}
                strokeWidth="0.2"
                className="stroke-sys-line"
              />
            ))}
            {timeline.nowX === null ? null : (
              <line
                x1={timeline.nowX}
                x2={timeline.nowX}
                y1="0"
                y2={height}
                strokeWidth="0.3"
                strokeDasharray="1 1"
                className="stroke-sys-fg"
              />
            )}
            {timeline.points.map((p) => (
              <Mark key={p.id} id={p.id} x={p.x} y={p.lane * LANE + LANE / 2} />
            ))}
          </svg>
          <ul className="mt-3 flex list-none flex-col gap-1 p-0 text-compact">
            {timeline.points.map((p) => {
              const Shape = SHAPE[p.id as keyof typeof SHAPE];
              return (
                <li key={p.id} className="flex items-center gap-2">
                  <Shape aria-hidden="true" className="size-3 shrink-0" />
                  {es.catalogo.timeline.item(p.label, p.when)}
                </li>
              );
            })}
          </ul>
          {timeline.nowX === null ? null : (
            <p className="mt-2 text-caption text-sys-fg-muted">{es.catalogo.timeline.nowNote}</p>
          )}
        </>
      )}
      {timeline.missing.length > 0 ? (
        <p className="mt-2 text-compact text-sys-fg-muted">
          {es.catalogo.timeline.missing(timeline.missing.join(", "))}
        </p>
      ) : null}
    </KitCard>
  );
}
