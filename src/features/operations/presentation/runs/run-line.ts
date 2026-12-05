import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import type { RunRow } from "./rows.ts";

export type RunLineModel =
  | { kind: "refused"; twin: string }
  | {
      kind: "timed";
      /** Position of the first-text mark on the 0..100 axis; null when the API gave no value. */
      first: number | null;
      twin: string;
      endLabel: string;
      /** The API reported a first text after the end: drawn at the end, never past it. */
      late: boolean;
    };

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/**
 * Two honest marks on a time axis from 0 to the total. A refused run (0 ms, no model call) has
 * nothing to measure, so it gets one mark and no ruler; a missing first text is never drawn as 0.
 */
export function runLine(
  run: Pick<RunRow, "outcome" | "modelCall" | "firstMs" | "totalMs">,
): RunLineModel {
  if (!run.modelCall && run.totalMs === 0) {
    return { kind: "refused", twin: es.runsView.detail.lineRefusedTwin };
  }
  const first =
    run.firstMs === null ? null : run.totalMs > 0 ? clamp((run.firstMs / run.totalMs) * 100) : 0;
  const end = f.ms(run.totalMs);
  const late = run.firstMs !== null && run.firstMs > run.totalMs;
  const twin =
    run.firstMs === null
      ? es.runsView.detail.lineTwinMissing(end)
      : es.runsView.detail.lineTwin(f.ms(run.firstMs), end);
  return {
    kind: "timed",
    late,
    first,
    endLabel: end,
    twin: late ? `${twin} ${es.runsView.detail.lineLate}` : twin,
  };
}
