/**
 * What can honestly be said about a set of holdings.
 *
 * The holdings API answers with the average cost when no price has been saved,
 * and with null when a figure could not be computed. Neither is a market value:
 * the first would read as a $0 gain, and the second formats as $0.
 */

import type { Holding } from "@/lib/investments/types/portfolio.types";
import { formatUsd } from "@/components/financial/LoadStates";

export const NOT_AVAILABLE = "Not available";

export function isFigure(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function money(value: number | null | undefined): string {
  return isFigure(value) ? formatUsd(value, 2) : NOT_AVAILABLE;
}

export function signedMoney(value: number | null | undefined): string {
  if (!isFigure(value)) return NOT_AVAILABLE;
  return `${value > 0 ? "+" : ""}${formatUsd(value, 2)}`;
}

export function signedPercent(value: number | null | undefined): string {
  if (!isFigure(value)) return NOT_AVAILABLE;
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

/** A price equal to the average cost is the API's stand-in for "no price". */
export function hasSavedPrice(holding: Holding): boolean {
  return (
    isFigure(holding.currentPrice) &&
    isFigure(holding.averageCostBasis) &&
    holding.currentPrice !== holding.averageCostBasis
  );
}

export interface HoldingSummary {
  totalValue: number | null;
  totalCost: number | null;
  /** Gain over the holdings that have a saved price; null when none has. */
  gain: number | null;
  gainPercent: number | null;
  atCostCount: number;
}

export function summarizeHoldings(holdings: Holding[]): HoldingSummary {
  const complete = holdings.every(
    (h) => isFigure(h.totalValue) && isFigure(h.totalCost),
  );
  if (!complete) {
    return {
      totalValue: null,
      totalCost: null,
      gain: null,
      gainPercent: null,
      atCostCount: 0,
    };
  }

  const sum = (list: Holding[], key: "totalValue" | "totalCost") =>
    list.reduce((total, holding) => total + holding[key], 0);

  const priced = holdings.filter(hasSavedPrice);
  const pricedCost = sum(priced, "totalCost");
  const gain =
    priced.length > 0 ? sum(priced, "totalValue") - pricedCost : null;

  return {
    totalValue: sum(holdings, "totalValue"),
    totalCost: sum(holdings, "totalCost"),
    gain,
    gainPercent:
      gain !== null && pricedCost > 0 ? (gain / pricedCost) * 100 : null,
    atCostCount: holdings.length - priced.length,
  };
}
