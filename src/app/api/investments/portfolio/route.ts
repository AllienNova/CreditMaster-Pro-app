/**
 * Investment Portfolio API
 *
 * GET /api/investments/portfolio - Get user's portfolio overview
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { toHolding, type HoldingRow } from "@/lib/investments/holding-record";
import {
  isPortfolioPeriod,
  readDayChange,
  readPerformanceHistory,
} from "@/lib/investments/portfolio-market-data";
import type {
  AllocationItem,
  Holding,
  Portfolio,
} from "@/lib/investments/types/portfolio.types";

const supabase = getServiceRoleClient();

const DEFAULT_PERIOD = "1M";

const ASSET_TYPE_LABELS: Record<string, string> = {
  stock: "Stocks",
  etf: "ETFs",
  mutual_fund: "Mutual Funds",
  bond: "Bonds",
  crypto: "Cryptocurrency",
  option: "Options",
  other: "Other",
};

function allocateByAssetType(
  holdings: Holding[],
  totalValue: number,
): AllocationItem[] {
  const values = new Map<string, number>();
  for (const { assetType, totalValue: value } of holdings) {
    values.set(assetType, (values.get(assetType) ?? 0) + value);
  }
  return [...values]
    .map(([assetType, value]) => ({
      name: ASSET_TYPE_LABELS[assetType] ?? assetType,
      value,
      percentage: totalValue > 0 ? (value / totalValue) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  const period = request.nextUrl.searchParams.get("period") ?? DEFAULT_PERIOD;
  if (!isPortfolioPeriod(period)) {
    return NextResponse.json(
      { success: false, error: "Choose a period of 1W, 1M, 3M, 6M, 1Y or ALL." },
      { status: 400 },
    );
  }

  try {
    const { data, error } = await supabase
      .from("investment_holdings")
      .select("*")
      .eq("user_id", user.id);
    if (error) throw error;

    const holdings = ((data ?? []) as HoldingRow[]).map(toHolding);
    const totalValue = holdings.reduce((sum, h) => sum + h.totalValue, 0);
    const totalCost = holdings.reduce((sum, h) => sum + h.totalCost, 0);
    const totalGainLoss = totalValue - totalCost;
    const [dayChange, { performanceHistory, performanceDataSource }] =
      await Promise.all([
        readDayChange(holdings),
        readPerformanceHistory(holdings, period),
      ]);

    const portfolio: Portfolio = {
      userId: user.id,
      totalValue,
      totalCost,
      totalGainLoss,
      totalGainLossPercent:
        totalCost > 0 ? (totalGainLoss / totalCost) * 100 : 0,
      ...dayChange,
      holdings,
      allocation: allocateByAssetType(holdings, totalValue),
      performanceHistory,
      lastUpdated: new Date(),
    };

    return NextResponse.json({
      success: true,
      data: portfolio,
      performanceDataSource,
    });
  } catch (error) {
    console.error("Portfolio read failed:", error);
    return NextResponse.json(
      { success: false, error: "We could not load your portfolio." },
      { status: 500 },
    );
  }
});
