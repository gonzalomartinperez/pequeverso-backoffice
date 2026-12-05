import { es } from "#shared/i18n/es.ts";
import * as f from "#shared/lib/format.ts";
import { Facts, Section } from "#shared/ui/sections.tsx";
import type { OpsSummary } from "../../domain/summary.ts";

export function Service({ summary }: { summary: OpsSummary }) {
  const s = summary.service;
  return (
    <Section id="service" title={es.operations.service.title}>
      <Facts
        items={[
          { term: es.operations.service.model, value: s.model ?? f.UNAVAILABLE },
          {
            term: es.operations.service.reasoningEffort,
            value: s.reasoningEffort ?? f.UNAVAILABLE,
          },
          { term: es.operations.service.provider, value: s.provider ?? f.UNAVAILABLE },
          { term: es.operations.service.environment, value: s.environment ?? f.UNAVAILABLE },
          {
            term: es.operations.service.revision,
            value: <code>{s.revision ?? f.UNAVAILABLE}</code>,
          },
          { term: es.operations.service.startedAt, value: f.when(s.startedAt) },
        ]}
      />
    </Section>
  );
}
