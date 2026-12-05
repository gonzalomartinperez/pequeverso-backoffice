import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import * as f from "#shared/lib/format.ts";
import type { RunRow } from "./rows.ts";
import { type RunLineModel, runLine } from "./run-line.ts";

const t = es.runsView.detail;
/** A late first mark stops just before the end mark (x 99) instead of hiding under it. */
const LAST_X = 97;

function Twin({ run, line }: { run: RunRow; line: RunLineModel }) {
  return (
    <ul className="mt-3 flex list-none flex-col gap-1 p-0 text-compact" data-testid="run-line-twin">
      {line.kind === "refused" ? (
        <li>{t.markRefused}</li>
      ) : (
        <>
          <li>
            {t.markFirst}: {run.firstMs === null ? f.UNAVAILABLE : run.firstText}
          </li>
          <li>
            {t.markEnd}: {line.endLabel}
          </li>
          {line.late ? <li>{t.lineLate}</li> : null}
        </>
      )}
    </ul>
  );
}

/** Owned server-rendered SVG ruler (no client JavaScript) with its text twin right below. */
export function RunLine({ run }: { run: RunRow }) {
  const line = runLine(run);
  const hatch = `hatch-${run.id}`;
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="run-line">
      <h2 className="text-card-title">{t.lineTitle}</h2>
      <p className="mt-1 text-compact text-sys-fg-muted">{t.lineDescription}</p>
      <svg
        role="img"
        aria-label={t.lineLabel(line.twin)}
        viewBox="0 0 100 12"
        preserveAspectRatio="none"
        className="mt-4 h-8 w-full text-sys-fg-muted"
      >
        {line.kind === "refused" ? (
          <line
            x1="1"
            x2="1"
            y1="1"
            y2="11"
            strokeWidth="4"
            vectorEffect="non-scaling-stroke"
            className="stroke-sys-plum"
          />
        ) : (
          <>
            <defs>
              <pattern
                id={hatch}
                width="3"
                height="3"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="3"
                  stroke="currentColor"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              </pattern>
            </defs>
            {line.first === null ? (
              <rect x="0" y="2" width="100" height="8" fill={`url(#${hatch})`} />
            ) : (
              <rect x="0" y="5" width="100" height="2" className="fill-sys-line-control" />
            )}
            {line.first === null ? null : (
              <line
                x1={Math.min(line.first, LAST_X)}
                x2={Math.min(line.first, LAST_X)}
                y1="2"
                y2="10"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                className="stroke-sys-fg"
              />
            )}
            <line
              x1="99"
              x2="99"
              y1="0"
              y2="12"
              strokeWidth="4"
              vectorEffect="non-scaling-stroke"
              className="stroke-sys-fg"
            />
          </>
        )}
      </svg>
      {line.kind === "timed" ? (
        <p className="mt-1 flex justify-between text-caption tabular-nums text-sys-fg-muted">
          <span>{t.axisStart}</span>
          <span>{line.endLabel}</span>
        </p>
      ) : null}
      <Twin run={run} line={line} />
    </KitCard>
  );
}
