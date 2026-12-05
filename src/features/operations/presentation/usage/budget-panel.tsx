import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import * as f from "#shared/lib/format.ts";
import { LedgerTable } from "#shared/ui/ledger.tsx";
import type { OpsSummary } from "../../domain/summary.ts";
import { ledgerRows, ratesText } from "./budget-model.ts";

/** "El libro": the month and UTC-day columns, dotted leaders, double rule on the remaining total. */
export function BudgetLedger({ summary }: { summary: OpsSummary }) {
  const b = summary.budget;
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="ledger">
      <h2 className="text-card-title">{es.consumo.ledger.title}</h2>
      {b === null ? (
        <p className="mt-3 text-compact">{es.consumo.ledger.unavailable(f.UNAVAILABLE)}</p>
      ) : (
        <div className="mt-3">
          <LedgerTable
            conceptLabel={es.consumo.ledger.concept}
            columns={[
              es.consumo.ledger.month(b.month ?? f.UNAVAILABLE),
              es.consumo.ledger.day(b.day ?? f.UNAVAILABLE),
            ]}
            rows={ledgerRows(summary)}
            empty={
              <>
                <span aria-hidden="true">{es.common.dash}</span>
                <span className="sr-only">{es.consumo.ledger.notReported}</span>
              </>
            }
            caption={es.consumo.ledger.caption}
          />
          <details className="mt-3" data-testid="pricing">
            <summary className="min-h-6 cursor-pointer text-compact text-sys-fg-link underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-sys-ring">
              {es.operations.budget.ratesAndStatuses}
            </summary>
            <p className="mt-2 text-compact text-sys-fg-secondary">
              {es.operations.budget.statusDescription}
            </p>
            <p className="mt-2 text-compact text-sys-fg-secondary">
              {ratesText(summary)} <strong>{es.operations.budget.notInvoice}</strong>{" "}
              {es.operations.budget.billingPanel}
            </p>
          </details>
        </div>
      )}
    </KitCard>
  );
}
