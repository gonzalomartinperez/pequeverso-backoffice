import { es } from "#shared/i18n/es.ts";
import { TableRegion, td, th } from "#shared/ui/sections.tsx";
import type { TwinRow } from "./twin.ts";

/**
 * The data twin every chart carries: the same numbers in a table behind a native disclosure
 * (no JavaScript). Unavailable values arrive already written as "No disponible".
 */
export function ChartTable({
  id,
  caption,
  headLabel,
  columns,
  rows,
}: {
  id: string;
  caption: string;
  headLabel: string;
  columns: string[];
  rows: TwinRow[];
}) {
  return (
    <details className="chart-twin mt-3" data-testid="chart-twin">
      <summary className="min-h-6 cursor-pointer text-compact text-sys-fg-link underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-sys-ring">
        {es.charts.asTable}
      </summary>
      <div className="mt-2">
        <TableRegion label={caption}>
          <table id={id} className="w-full border-collapse">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {[headLabel, ...columns].map((label) => (
                  <th key={label} scope="col" className={th}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row" className={`${td} text-left font-extrabold`}>
                    {row.head}
                  </th>
                  {row.cells.map((cell, index) => (
                    <td key={columns[index]} className={td}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableRegion>
      </div>
    </details>
  );
}
