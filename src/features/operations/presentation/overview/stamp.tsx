import { es } from "#shared/i18n/es.ts";
import { cn } from "#shared/lib/cn.ts";
import { type StampStatus, stampLabel } from "./answer.ts";

/** Ring shape is a second cue next to the words: solid, dashed, double or dotted. */
const RING: Record<StampStatus, { dash?: string; double?: boolean; tone: string }> = {
  ok: { tone: "text-sys-ok-fg" },
  warn: { dash: "7 4", tone: "text-sys-warn-fg" },
  critical: { double: true, tone: "text-sys-critical-fg" },
  unknown: { dash: "1.5 4.5", tone: "text-sys-unknown-fg" },
};

/**
 * Sello de estado (S3): a rubber stamp with real text. The `title` keeps the caveat that the status
 * is what the API declared in this reading, not an uptime history.
 */
export function Stamp({ status }: { status: StampStatus }) {
  const ring = RING[status];
  const label = stampLabel(status);
  const words = label.split(" ");
  return (
    <div title={es.resumen.stamp.caveat} data-testid="stamp" data-status={status}>
      <svg
        role="img"
        aria-label={es.resumen.stamp.aria(label)}
        viewBox="0 0 100 100"
        className={cn("size-24 shrink-0 -rotate-4", ring.tone)}
      >
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeDasharray={ring.dash}
          strokeLinecap="round"
        />
        {ring.double ? (
          <circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" strokeWidth="1.5" />
        ) : null}
        <text
          textAnchor="middle"
          fill="currentColor"
          fontSize="13"
          fontWeight="800"
          className="font-sans"
        >
          {words.map((word, index) => (
            <tspan key={word} x="50" y={50 + (index - (words.length - 1) / 2) * 16 + 5}>
              {word}
            </tspan>
          ))}
        </text>
      </svg>
    </div>
  );
}
