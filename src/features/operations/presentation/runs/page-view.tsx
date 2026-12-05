import { es } from "#shared/i18n/es.ts";
import type { OpsReading } from "../../application/ports.ts";
import { OpsFrame } from "../reading.tsx";
import type { RawParams } from "./query.ts";
import { RunsGrid } from "./runs.tsx";
import { RunsList } from "./runs-list.tsx";

export function RunsView({ reading, params }: { reading: OpsReading; params: RawParams }) {
  return (
    <OpsFrame
      title={es.operations.runs.pageTitle}
      refreshHref="/panel/ejecuciones"
      reading={reading}
    >
      {(summary) => (
        <>
          <RunsList summary={summary} params={params} />
          <RunsGrid summary={summary} />
        </>
      )}
    </OpsFrame>
  );
}
