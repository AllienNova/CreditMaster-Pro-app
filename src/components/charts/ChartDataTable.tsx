/**
 * The figures behind a chart, for people who cannot see it.
 *
 * The drawing is hidden from assistive technology and takes no keyboard focus,
 * so this table is where a screen reader finds the values.
 */

import { formatCurrency } from "./chartUtils";

export interface ChartDataColumn {
  dataKey: string;
  name: string;
}

interface ChartDataTableProps {
  caption: string;
  labelKey: string;
  labelHeading?: string;
  columns: ChartDataColumn[];
  rows: ReadonlyArray<Record<string, string | number | undefined>>;
  currency?: boolean;
}

function formatCell(
  value: string | number | undefined,
  currency: boolean,
): string {
  if (typeof value === "string") return value;
  if (typeof value !== "number" || !Number.isFinite(value)) return "No data";
  return currency ? formatCurrency(value) : value.toLocaleString("en-US");
}

export function ChartDataTable({
  caption,
  labelKey,
  labelHeading = "Label",
  columns,
  rows,
  currency = false,
}: ChartDataTableProps) {
  if (rows.length === 0) return null;

  return (
    // The class is on a wrapper because a table will not shrink below its
    // content, which made phones scroll sideways.
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{labelHeading}</th>
            {columns.map((column) => (
              <th key={column.dataKey} scope="col">
                {column.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              <th scope="row">{row[labelKey]}</th>
              {columns.map((column) => (
                <td key={column.dataKey}>
                  {formatCell(row[column.dataKey], currency)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
