/**
 * How a row of `investment_holdings` is read and written.
 *
 * The table stores `quantity` and `average_cost`; the API speaks of `shares`
 * and `averageCostBasis`. Both directions live here so a route cannot read a
 * column that does not exist, which `select("*")` never reports.
 */

import { z } from "zod";
import type { AssetType, Holding } from "./types/portfolio.types";

/** What the table's CHECK constraint accepts, less `cash`, which is not a holding. */
export const HOLDING_ASSET_TYPES = [
  "stock",
  "etf",
  "mutual_fund",
  "bond",
  "crypto",
  "other",
] as const satisfies readonly AssetType[];

const SYMBOL_PATTERN = /^[A-Z0-9][A-Z0-9.\-^=]{0,19}$/;
/** The columns are numeric(20,8) and numeric(15,4). */
const MAX_SHARES = 999_999_999_999;
const MAX_COST = 99_999_999_999;
const MAX_NAME_LENGTH = 200;
const MAX_SECTOR_LENGTH = 100;

const SHARES_MESSAGE = "Enter a number of shares above 0.";
const COST_MESSAGE = "Enter a cost per share above 0.";

const shares = z
  .number({ error: SHARES_MESSAGE })
  .positive(SHARES_MESSAGE)
  .max(MAX_SHARES, "That is too many shares.");
const averageCostBasis = z
  .number({ error: COST_MESSAGE })
  .positive(COST_MESSAGE)
  .max(MAX_COST, "That cost per share is too high.");

export const HoldingCreateSchema = z.object({
  symbol: z
    .string({ error: "Enter a symbol." })
    .trim()
    .toUpperCase()
    .regex(SYMBOL_PATTERN, "Enter a valid symbol."),
  name: z
    .string({ error: "Enter a valid name." })
    .trim()
    .max(MAX_NAME_LENGTH, "That name is too long.")
    .optional(),
  shares,
  averageCostBasis,
  assetType: z
    .enum(HOLDING_ASSET_TYPES, { error: "Choose an asset type." })
    .default("stock"),
  sector: z
    .string({ error: "Enter a valid sector." })
    .trim()
    .max(MAX_SECTOR_LENGTH, "That sector is too long.")
    .optional(),
});

export const HoldingUpdateSchema = z
  .object({
    shares: shares.optional(),
    averageCostBasis: averageCostBasis.optional(),
  })
  .refine(
    (update) =>
      update.shares !== undefined || update.averageCostBasis !== undefined,
    "Enter the shares or the cost to change.",
  );

export interface HoldingRow {
  id: string;
  user_id: string;
  symbol: string;
  name: string;
  asset_type: string;
  quantity: number | string;
  average_cost: number | string;
  current_price: number | string | null;
  sector: string | null;
  created_at: string;
  updated_at: string;
}

function percentGain(value: number, cost: number): number {
  return cost > 0 ? (value / cost - 1) * 100 : 0;
}

export function toHolding(row: HoldingRow): Holding {
  const quantity = Number(row.quantity);
  const cost = Number(row.average_cost);
  const marketPrice = Number(row.current_price) || null;
  const currentPrice = marketPrice ?? cost;
  const totalValue = quantity * currentPrice;
  const totalCost = quantity * cost;
  return {
    id: row.id,
    userId: row.user_id,
    symbol: row.symbol,
    name: row.name,
    shares: quantity,
    averageCostBasis: cost,
    currentPrice,
    isPricedAtCost: marketPrice === null,
    totalValue,
    totalCost,
    gainLoss: totalValue - totalCost,
    gainLossPercent: percentGain(totalValue, totalCost),
    sector: row.sector ?? undefined,
    assetType: row.asset_type as AssetType,
    lastUpdated: new Date(row.updated_at),
    createdAt: new Date(row.created_at),
  };
}

export interface HoldingPosition {
  quantity: number;
  averageCost: number;
  /** Null when no market price has ever been read. */
  currentPrice: number | null;
}

/**
 * The stored columns for a position, including the derived ones that net worth
 * and the coach read. Without a market price the position is carried at cost
 * and its gain is unknown, not zero.
 */
export function toPositionColumns(position: HoldingPosition) {
  const { quantity, averageCost, currentPrice } = position;
  const value = quantity * (currentPrice ?? averageCost);
  const cost = quantity * averageCost;
  return {
    quantity,
    average_cost: averageCost,
    current_value: value,
    gain_loss: currentPrice === null ? null : value - cost,
    gain_loss_percent: currentPrice === null ? null : percentGain(value, cost),
  };
}

/** The position after buying more of the same symbol, at a weighted average cost. */
export function addToPosition(
  held: HoldingPosition,
  bought: { shares: number; averageCostBasis: number },
): HoldingPosition {
  const quantity = held.quantity + bought.shares;
  const cost =
    held.quantity * held.averageCost + bought.shares * bought.averageCostBasis;
  return {
    quantity,
    averageCost: cost / quantity,
    currentPrice: held.currentPrice,
  };
}

export function readPosition(
  row: Pick<HoldingRow, "quantity" | "average_cost" | "current_price">,
): HoldingPosition {
  return {
    quantity: Number(row.quantity),
    averageCost: Number(row.average_cost),
    currentPrice: Number(row.current_price) || null,
  };
}

const SORTERS: Record<string, (a: Holding, b: Holding) => number> = {
  symbol: (a, b) => a.symbol.localeCompare(b.symbol),
  shares: (a, b) => a.shares - b.shares,
  value: (a, b) => a.totalValue - b.totalValue,
  totalValue: (a, b) => a.totalValue - b.totalValue,
  gainLoss: (a, b) => a.gainLoss - b.gainLoss,
  gainLossPercent: (a, b) => a.gainLossPercent - b.gainLossPercent,
};

/** Sorted here because value and gain are derived, so the table cannot order by them. */
export function sortHoldings(
  holdings: Holding[],
  sortBy: string,
  direction: string,
): Holding[] {
  const compare = Object.hasOwn(SORTERS, sortBy)
    ? SORTERS[sortBy]
    : SORTERS.symbol;
  const sign = direction === "desc" ? -1 : 1;
  return [...holdings].sort((a, b) => sign * compare(a, b));
}
