import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import * as f from "#shared/lib/format.ts";
import type { OpsSummary } from "../../domain/summary.ts";
import { type Rule, type RuleSegment, rule as ruleOf } from "./budget-model.ts";

const FILL: Record<RuleSegment["kind"], string> = {
  settled: "fill-sys-viz-1",
  estimated: "fill-[url(#rule-hatch)]",
  pending: "fill-sys-viz-2",
};

function Swatch({ kind }: { kind: RuleSegment["kind"] }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 10 10" className="size-3 shrink-0">
      <rect width="10" height="10" rx="1.5" className={FILL[kind]} />
    </svg>
  );
}

function Bar({ rule }: { rule: Extract<Rule, { state: "ok" }> }) {
  return (
    <div
      className={`relative mt-3 w-full max-w-3xl pt-4 ${rule.ticks.some((tick) => tick.row === 1) ? "pb-4" : ""}`}
    >
      {([0, 1] as const).map((row) => (
        <div
          key={row}
          aria-hidden="true"
          className={`absolute inset-x-0 h-4 text-caption text-sys-fg-muted ${row === 0 ? "top-0" : "bottom-0"}`}
        >
          {rule.ticks
            .filter((tick) => tick.row === row)
            .map((tick) => (
              <span
                key={tick.pct}
                className={`absolute tabular-nums ${tick.pct >= 100 ? "-translate-x-full" : "-translate-x-1/2"}`}
                style={{ left: `${Math.min(tick.pct, 100)}%` }}
              >
                {tick.label}
              </span>
            ))}
        </div>
      ))}
      <svg aria-hidden="true" viewBox="0 0 100 6" className="block w-full">
        <defs>
          <pattern
            id="rule-hatch"
            width="2"
            height="2"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="2" height="2" className="fill-sys-viz-1" />
            <rect width="0.8" height="2" className="fill-sys-surface-raised" />
          </pattern>
        </defs>
        <rect width="100" height="6" rx="1" className="fill-sys-surface-inset" />
        {rule.segments.map((segment) => (
          <rect
            key={segment.kind}
            x={segment.x}
            width={Math.max(segment.width - 0.3, 0.2)}
            height="6"
            className={FILL[segment.kind]}
          />
        ))}
        {rule.ticks.map((tick) => (
          <line
            key={tick.pct}
            x1={Math.min(tick.pct, 99.8)}
            x2={Math.min(tick.pct, 99.8)}
            y1="0"
            y2="6"
            strokeWidth="0.35"
            className="stroke-sys-fg"
          />
        ))}
      </svg>
    </div>
  );
}

/** "La regla" (design playbook 8): owned server-rendered SVG with a text twin; no client JavaScript. */
export function BulletBar({ summary }: { summary: OpsSummary }) {
  const rule = ruleOf(summary);
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="rule">
      <h2 className="text-card-title">{es.consumo.rule.title}</h2>
      <p className="mt-1 text-compact text-sys-fg-muted">{es.consumo.rule.description}</p>
      {rule.state === "ok" ? (
        <>
          <p className="mt-3 text-compact tabular-nums" data-testid="rule-percent">
            {rule.label}
          </p>
          <Bar rule={rule} />
          {rule.over ? <p className="mt-2 text-compact">{es.consumo.rule.over}</p> : null}
          {rule.cutoffBeyondLimit ? (
            <p className="mt-2 text-compact">{es.consumo.rule.cutoffBeyondLimit}</p>
          ) : null}
          <ul className="mt-3 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-compact">
            {rule.parts.map((segment) => (
              <li key={segment.kind} className="flex items-center gap-2">
                <Swatch kind={segment.kind} />
                {es.consumo.rule.part(segment.label, segment.amount)}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-compact text-sys-fg-secondary">
            {es.consumo.rule.ticksLegend}: {rule.ticks.map((tick) => tick.legend).join(", ")}
          </p>
        </>
      ) : (
        <p className="mt-3 text-compact" data-testid="rule-empty">
          {rule.state === "zero"
            ? es.consumo.rule.zeroLimit
            : es.consumo.rule.unavailable(f.UNAVAILABLE)}
        </p>
      )}
    </KitCard>
  );
}
