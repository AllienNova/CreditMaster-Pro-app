/**
 * The signed-in user's open positions, and only theirs.
 *
 * GET /api/trading/positions answers from one position manager shared by every
 * request the server process handles, and loading one user's positions does
 * not clear another's. An answer can therefore carry rows that belong to other
 * people. Every row names its owner, so the ones that are not this user's are
 * dropped here, before any screen sees them, and totals are worked out from
 * what is left rather than taken from the server's own summary.
 */

import { tradingApi } from "../../services/api/trading";
import type { PositionSide } from "../../services/api/trading";
import type { ApiResponse } from "../../services/api/types";
import { isNumber } from "./tradingFormat";

/** The fields the route sends (src/lib/trading/positions/position-types.ts). */
export interface OwnPosition {
  id: string;
  symbol: string;
  side: PositionSide;
  quantity: number;
  avgEntryPrice: number;
  /** The price last stored for this position. Not a live quote. */
  currentPrice: number;
  marketValue: number;
  unrealizedPL: number;
  /** A fraction: 0.05 means 5%. */
  unrealizedPLPercent: number;
  stopLossPrice?: number;
  takeProfitPrice?: number;
}

function isPosition(row: unknown): row is OwnPosition & { userId?: string } {
  if (typeof row !== "object" || row === null) return false;
  const p = row as Record<string, unknown>;
  return (
    typeof p.id === "string" &&
    typeof p.symbol === "string" &&
    (p.side === "long" || p.side === "short") &&
    [p.quantity, p.avgEntryPrice, p.currentPrice, p.marketValue, p.unrealizedPL].every(isNumber)
  );
}

export async function loadOwnPositions(
  userId: string | undefined,
): Promise<ApiResponse<OwnPosition[]>> {
  if (!userId) {
    return { success: false, message: "Sign in again to see your positions." };
  }
  const res = await tradingApi.getPositions();
  if (!res.success) return { success: false, error: res.error, message: res.message };
  const rows: unknown = res.data?.openPositions;
  if (!Array.isArray(rows)) {
    return { success: false, message: "Your positions came back in a form this app can't read." };
  }
  const own = rows.filter((row) => (row as { userId?: unknown } | null)?.userId === userId);
  if (!own.every(isPosition)) {
    return { success: false, message: "Your positions came back in a form this app can't read." };
  }
  return { success: true, data: own };
}

export interface PositionTotals {
  count: number;
  marketValue: number;
  unrealizedPL: number;
  /** Long value plus short value. */
  gross: number;
  /** Long value minus short value. */
  net: number;
  largest: OwnPosition | null;
}

export function totalsOf(positions: OwnPosition[]): PositionTotals {
  const totals: PositionTotals = {
    count: positions.length,
    marketValue: 0,
    unrealizedPL: 0,
    gross: 0,
    net: 0,
    largest: null,
  };
  for (const position of positions) {
    const size = Math.abs(position.marketValue);
    totals.marketValue += position.marketValue;
    totals.unrealizedPL += position.unrealizedPL;
    totals.gross += size;
    totals.net += position.side === "long" ? size : -size;
    if (!totals.largest || size > Math.abs(totals.largest.marketValue)) totals.largest = position;
  }
  return totals;
}
