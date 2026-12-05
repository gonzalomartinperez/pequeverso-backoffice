import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import * as f from "#shared/lib/format.ts";
import { Badge } from "#shared/ui/badge.tsx";
import type { OpsReading } from "../../application/ports.ts";
import { OpsFrame } from "../reading.tsx";
import { type KeyLine, keyLine } from "./budget-model.ts";
import { BudgetLedger } from "./budget-panel.tsx";
import { BulletBar } from "./bullet-bar.tsx";
import { Daily } from "./usage.tsx";
import { WindowsPanel } from "./windows-panel.tsx";

/** The one gold marker of this page: the amount that is left before the safety cutoff. */
function Line({ line, synthetic }: { line: KeyLine; synthetic: boolean }) {
  return (
    <KitCard
      surface="flat"
      className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2"
      data-testid="key-line"
    >
      <p className="text-page-title">
        {line.state === "ok" ? (
          <>
            {es.consumo.keyBefore} <span data-marker>{line.amount}</span> {es.consumo.keyAfter}
            {line.month ? ` ${es.consumo.keyMonth(line.month)}` : ""}
          </>
        ) : line.state === "exhausted" ? (
          `${es.consumo.cutReached}${line.month ? ` ${es.consumo.keyMonth(line.month)}` : ""}`
        ) : (
          es.operations.budget.noReading(f.UNAVAILABLE)
        )}
      </p>
      {synthetic ? <Badge tone="quiet">{es.consumo.syntheticBadge}</Badge> : null}
    </KitCard>
  );
}

/** Consumo (design playbook 10.3): what was spent against the rule, then the evidence. */
export function UsageView({ reading }: { reading: OpsReading }) {
  return (
    <OpsFrame title={es.operations.usageTitle} refreshHref="/panel/consumo" reading={reading}>
      {(summary, fetchedAt) => (
        <>
          <Line line={keyLine(summary, fetchedAt)} synthetic={summary.service.synthetic} />
          <BulletBar summary={summary} />
          <BudgetLedger summary={summary} />
          <WindowsPanel summary={summary} />
          <Daily summary={summary} now={fetchedAt} />
        </>
      )}
    </OpsFrame>
  );
}
