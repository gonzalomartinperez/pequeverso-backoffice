import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import type { OpsReading, TelemetryReading } from "../application/ports.ts";
import type { OpsSummary } from "../domain/summary.ts";
import { type Answer, answer, marginNote, window24 } from "./overview/answer.ts";
import { Service } from "./overview/availability.tsx";
import { KpiRow } from "./overview/kpi-row.tsx";
import { kpis } from "./overview/kpis.ts";
import { ProportionBar } from "./overview/proportion-bar.tsx";
import { reviewItems } from "./overview/review.ts";
import { ReviewList } from "./overview/review-list.tsx";
import { Stamp } from "./overview/stamp.tsx";
import { WeekPanel } from "./overview/week-panel.tsx";
import { OpsFrame } from "./reading.tsx";
import { Telemetry } from "./telemetry.tsx";

/** Resumen (design playbook 10.1): three answers first, evidence below, technical state folded. */
export function Dashboard({
  reading,
  telemetry,
}: {
  reading: OpsReading;
  telemetry: TelemetryReading;
}) {
  const now = reading.fetchedAt;
  const state =
    reading.status === "ok"
      ? {
          answer: answer(reading.summary, now),
          review: reviewItems(reading.summary, telemetry, now),
        }
      : null;
  const status = state?.answer.status ?? "unknown";
  return (
    <OpsFrame
      title={es.resumen.title}
      refreshHref="/panel"
      reading={reading}
      aside={<Stamp status={status} />}
      note={state ? marginNote(status, state.review.length, now) : null}
      unavailableContent={<Telemetry reading={telemetry} />}
    >
      {(summary) =>
        state ? (
          <Summary
            summary={summary}
            answer={state.answer}
            review={state.review}
            telemetry={telemetry}
          />
        ) : null
      }
    </OpsFrame>
  );
}

function Summary({
  summary,
  answer: { sentence },
  review,
  telemetry,
}: {
  summary: OpsSummary;
  answer: Answer;
  review: ReturnType<typeof reviewItems>;
  telemetry: TelemetryReading;
}) {
  return (
    <>
      <p className="max-w-3xl text-body text-sys-fg" data-testid="sentence">
        {sentence.map((part) =>
          part.strong ? <strong key={part.text}>{part.text}</strong> : part.text,
        )}
      </p>
      <KpiRow items={kpis(summary)} />
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-8">
          <WeekPanel daily={summary.daily} />
        </div>
        <div className="flex min-w-0 flex-col gap-5 xl:col-span-4">
          <ReviewList items={review} />
          <ProportionBar runs={window24(summary)?.runs ?? null} />
        </div>
      </div>
      <details
        id={es.resumen.technicalId}
        className="min-w-0 rounded-card border border-sys-line bg-sys-surface-raised p-5 shadow-sys-1"
      >
        <summary className="min-h-11 cursor-pointer content-center [overflow-wrap:anywhere] text-card-title focus-visible:outline-3 focus-visible:outline-sys-ring">
          {es.operations.diagnosticsTitle}
        </summary>
        <p className="mt-2 text-compact text-sys-fg-muted">
          {es.operations.diagnosticsDescription}
        </p>
        <p className="mt-1 text-compact text-sys-fg-muted">{es.resumen.stamp.caveatSentence}</p>
        <div className="mt-4 grid min-w-0 grid-cols-1 items-start gap-5">
          <Telemetry reading={telemetry} />
          <Service summary={summary} />
        </div>
      </details>
      <p className="text-caption text-sys-fg-muted">
        {es.operations.readingDates(f.when(summary.metricsSince), f.when(summary.generatedAt))}
      </p>
    </>
  );
}
