import type { ReactNode } from "react";
import { cn } from "#shared/lib/cn.ts";

export type LedgerItem = { term: string; value: ReactNode };

/**
 * Ledger definition list (design playbook 10.3): term, dotted leader, value. The leader is a
 * pseudo-element of the value, so the list stays a plain `dl` of `dt`/`dd` pairs for assistive
 * technology; when the value does not fit on the term's line it wraps below it.
 */
export function LedgerList({ items, className }: { items: LedgerItem[]; className?: string }) {
  return (
    <dl className={cn("m-0 min-w-0", className)}>
      {items.map((item) => (
        <div key={item.term} className="flex min-w-0 flex-wrap items-baseline gap-x-2 py-1">
          <dt className="text-compact text-sys-fg-secondary">{item.term}</dt>
          <dd className="m-0 flex min-w-32 flex-[1_1_8rem] items-baseline gap-2 text-compact tabular-nums before:min-w-3 before:flex-1 before:border-b before:border-dotted before:border-sys-line-control">
            <span className="min-w-0 [overflow-wrap:anywhere]">{item.value}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type LedgerRow = {
  id: string;
  label: string;
  /** One cell per value column; `null` renders `empty` (a value the contract does not give). */
  cells: (string | null)[];
  /** The total row: its amounts get the double underline. */
  total?: boolean;
};

/** Ledger table: row headers, one column per period, dotted rule per row, double rule on the total. */
export function LedgerTable({
  columns,
  conceptLabel,
  rows,
  empty,
  caption,
}: {
  columns: string[];
  conceptLabel: string;
  rows: LedgerRow[];
  empty: ReactNode;
  caption: string;
}) {
  return (
    <table className="w-full min-w-0 border-collapse text-compact">
      <thead>
        <tr>
          <th scope="col" className="sr-only">
            {conceptLabel}
          </th>
          {columns.map((column) => (
            <th
              key={column}
              scope="col"
              className="px-2 pb-1 text-right text-label font-semibold text-sys-fg-secondary"
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} data-testid={`ledger-${row.id}`}>
            <th
              scope="row"
              className="border-b border-dotted border-sys-line-control py-1 pr-2 text-left font-normal text-sys-fg-secondary"
            >
              {row.label}
            </th>
            {row.cells.map((cell, index) => (
              <td
                key={columns[index]}
                className={cn(
                  "whitespace-nowrap border-b border-dotted border-sys-line-control px-2 py-1 text-right tabular-nums",
                  row.total && "border-b-4 border-double border-sys-fg font-semibold text-sys-fg",
                )}
              >
                {cell ?? empty}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      <caption className="caption-bottom pt-2 text-left text-caption text-sys-fg-muted">
        {caption}
      </caption>
    </table>
  );
}
