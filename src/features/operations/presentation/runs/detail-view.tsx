import { es } from "#shared/i18n/es.ts";
import type { OpsReading } from "../../application/ports.ts";
import { OpsFrame } from "../reading.tsx";
import { RunDetail } from "./run-detail.tsx";

export function RunDetailView({ reading, id }: { reading: OpsReading; id: string }) {
  return (
    <OpsFrame
      title={es.runsView.detail.title}
      refreshHref={`/panel/ejecuciones/${encodeURIComponent(id)}`}
      reading={reading}
    >
      {(summary) => <RunDetail summary={summary} id={id} />}
    </OpsFrame>
  );
}
