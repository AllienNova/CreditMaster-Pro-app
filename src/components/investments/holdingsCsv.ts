import type { Holding } from "@/lib/investments/types/portfolio.types";
import { hasSavedPrice, isFigure } from "./holdingFigures";

const HEADERS = [
  "Symbol",
  "Name",
  "Shares",
  "Average cost",
  "Last price",
  "Value",
  "Gain/Loss",
  "Gain/Loss %",
];

/** Quotes text, and stops a spreadsheet from running it as a formula. */
function textCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** A missing figure is an empty cell, never 0. */
function numberCell(value: number, decimals?: number): string {
  if (!isFigure(value)) return "";
  return decimals === undefined ? String(value) : value.toFixed(decimals);
}

export function holdingsToCsv(holdings: Holding[]): string {
  const rows = holdings.map((holding) => {
    const priced = hasSavedPrice(holding);
    return [
      textCell(holding.symbol),
      textCell(holding.name),
      numberCell(holding.shares),
      numberCell(holding.averageCostBasis, 2),
      priced ? numberCell(holding.currentPrice, 2) : "",
      numberCell(holding.totalValue, 2),
      priced ? numberCell(holding.gainLoss, 2) : "",
      priced ? numberCell(holding.gainLossPercent, 2) : "",
    ].join(",");
  });
  return [HEADERS.join(","), ...rows].join("\n");
}
