"use client";

/**
 * The person's holdings, sortable by any figure. Used by the portfolio
 * overview and by holdings management, which differ only in the row actions.
 */

import { useState, type ReactNode } from "react";
import type { Holding } from "@/lib/investments/types/portfolio.types";
import {
  NOT_AVAILABLE,
  hasSavedPrice,
  isFigure,
  money,
  signedMoney,
  signedPercent,
} from "./holdingFigures";

type SortField = "symbol" | "shares" | "totalValue" | "gainLoss";
type SortDirection = "ascending" | "descending";

const CELL = "px-6 py-4 whitespace-nowrap";
const HEAD =
  "px-6 py-3 text-xs font-medium text-gray-500 dark:text-slate-300 uppercase tracking-wider";

function sortValue(holding: Holding, field: SortField): string | number | null {
  if (field === "symbol") return holding.symbol;
  if (field === "gainLoss" && !hasSavedPrice(holding)) return null;
  const value = holding[field];
  return isFigure(value) ? value : null;
}

/** Rows without the figure go last in either direction. */
function sortHoldings(
  holdings: Holding[],
  field: SortField,
  direction: SortDirection,
): Holding[] {
  const sign = direction === "ascending" ? 1 : -1;
  return [...holdings].sort((a, b) => {
    const left = sortValue(a, field);
    const right = sortValue(b, field);
    if (left === null || right === null) {
      return Number(left === null) - Number(right === null);
    }
    if (typeof left === "number" && typeof right === "number") {
      return sign * (left - right);
    }
    return sign * String(left).localeCompare(String(right));
  });
}

function GainCell({ holding }: { holding: Holding }) {
  if (!hasSavedPrice(holding) || !isFigure(holding.gainLoss)) {
    return (
      <span className="text-gray-500 dark:text-slate-400">{NOT_AVAILABLE}</span>
    );
  }
  const color =
    holding.gainLoss >= 0
      ? "text-green-600 dark:text-green-400"
      : "text-red-600 dark:text-red-400";
  return (
    <div className={color}>
      <div>{signedMoney(holding.gainLoss)}</div>
      <div className="text-sm">{signedPercent(holding.gainLossPercent)}</div>
    </div>
  );
}

interface HoldingsTableProps {
  title: string;
  holdings: Holding[];
  emptyMessage: string;
  renderActions: (holding: Holding) => ReactNode;
}

export function HoldingsTable({
  title,
  holdings,
  emptyMessage,
  renderActions,
}: HoldingsTableProps) {
  const [sortField, setSortField] = useState<SortField>("totalValue");
  const [direction, setDirection] = useState<SortDirection>("descending");

  const handleSort = (field: SortField) => {
    if (field === sortField) {
      setDirection(direction === "ascending" ? "descending" : "ascending");
      return;
    }
    setSortField(field);
    setDirection(field === "symbol" ? "ascending" : "descending");
  };

  const sortableHead = (field: SortField, label: string, align: string) => (
    <th
      scope="col"
      className={`${HEAD} ${align}`}
      aria-sort={sortField === field ? direction : undefined}
    >
      <button
        type="button"
        onClick={() => handleSort(field)}
        className="uppercase tracking-wider hover:underline"
      >
        {label}{" "}
        <span aria-hidden="true">
          {sortField !== field ? "↕" : direction === "ascending" ? "↑" : "↓"}
        </span>
      </button>
    </th>
  );

  return (
    <section
      className="bg-white dark:bg-slate-800 rounded-lg shadow overflow-hidden"
      data-testid="holdings-list"
    >
      <h2 className="px-6 py-4 text-lg font-semibold text-gray-900 dark:text-white border-b border-gray-200 dark:border-slate-700">
        {title} ({holdings.length})
      </h2>
      {holdings.length === 0 ? (
        <p className="text-center py-12 text-gray-500 dark:text-slate-400">
          {emptyMessage}
        </p>
      ) : (
        <>
          <div
            className="overflow-x-auto"
            role="region"
            aria-label="Holdings table, scrollable"
            tabIndex={0}
          >
            <table className="w-full" aria-label="Holdings table">
              <thead className="bg-gray-50 dark:bg-slate-700">
                <tr>
                  {sortableHead("symbol", "Symbol", "text-left")}
                  <th scope="col" className={`${HEAD} text-left`}>
                    Name
                  </th>
                  {sortableHead("shares", "Shares", "text-right")}
                  <th scope="col" className={`${HEAD} text-right`}>
                    Average cost
                  </th>
                  <th scope="col" className={`${HEAD} text-right`}>
                    Last price
                  </th>
                  {sortableHead("totalValue", "Value", "text-right")}
                  {sortableHead("gainLoss", "Gain/Loss", "text-right")}
                  <th scope="col" className={`${HEAD} text-center`}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {sortHoldings(holdings, sortField, direction).map((holding) => (
                  <tr
                    key={holding.id}
                    className="text-right text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-slate-700"
                  >
                    <th scope="row" className={`${CELL} text-left font-medium`}>
                      {holding.symbol}
                    </th>
                    <td
                      className={`${CELL} text-left text-gray-500 dark:text-slate-400 max-w-[200px] truncate`}
                    >
                      {holding.name}
                    </td>
                    <td className={CELL}>
                      {isFigure(holding.shares)
                        ? holding.shares.toLocaleString("en-US", {
                            maximumFractionDigits: 8,
                          })
                        : NOT_AVAILABLE}
                    </td>
                    <td className={CELL}>{money(holding.averageCostBasis)}</td>
                    <td className={CELL}>
                      {hasSavedPrice(holding)
                        ? money(holding.currentPrice)
                        : NOT_AVAILABLE}
                    </td>
                    <td className={`${CELL} font-medium`}>
                      {money(holding.totalValue)}
                    </td>
                    <td className={CELL}>
                      <GainCell holding={holding} />
                    </td>
                    <td className={`${CELL} text-center`}>
                      {renderActions(holding)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-6 py-4 text-sm text-gray-500 dark:text-slate-400 border-t border-gray-200 dark:border-slate-700">
            Prices are the last ones saved and may be out of date. A holding
            with no saved price is valued at what you paid, and its gain is not
            shown.
          </p>
        </>
      )}
    </section>
  );
}
