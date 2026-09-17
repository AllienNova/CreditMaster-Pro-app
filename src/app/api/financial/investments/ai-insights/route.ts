import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import {
  analysePortfolio,
  type InsightHolding,
} from "@/lib/investments/portfolio-insights";

/**
 * GET /api/financial/investments/ai-insights
 *
 * Observations about the caller's own holdings.
 *
 * This route used to perform no data access and return a fixed object to every
 * user: "buy AAPL, current $178.25, target $195.50, 82% confidence", a risk
 * score of 58, a health score of 78. Fabricated investment advice with
 * specific price targets is the most harmful thing in the tracked mock
 * baseline, which is why it was taken next.
 *
 * It now reads `investment_holdings` and computes concentration, breadth,
 * sector and asset-class spread, and unrealised gain — arithmetic on columns
 * the table really stores. Sector is one of them, so the old claim that "45%
 * of portfolio in technology sector" is now measured instead of asserted.
 *
 * **Three fields are returned empty on purpose**, and the response says so
 * rather than leaving the caller to guess:
 *
 * - `recommendations` — buy/sell calls with price targets need an analyst
 *   feed this product does not have.
 * - `marketPredictions` and `performanceForecasts` — nothing the system knows
 *   supports a forecast.
 *
 * `src/lib/investments/ai-stock-analyst.ts` looks like it would fill these in,
 * and has 85 `Math.random()` sites. Using it would relocate the fabrication,
 * not remove it.
 */

/** Names the response uses for the fields it cannot honestly populate. */
const UNSUPPORTED = [
  "recommendations",
  "marketPredictions",
  "performanceForecasts",
] as const;

type HoldingRow = {
  symbol: string;
  name: string | null;
  asset_type: string | null;
  sector: string | null;
  quantity: number | string;
  average_cost: number | string;
  current_price: number | string | null;
  current_value: number | string | null;
};

const num = (v: number | string | null | undefined): number => {
  if (v === null || v === undefined) return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

const optionalNum = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

function toInsightHolding(row: HoldingRow): InsightHolding {
  return {
    symbol: row.symbol,
    name: row.name,
    assetType: row.asset_type,
    sector: row.sector,
    quantity: num(row.quantity),
    averageCost: num(row.average_cost),
    currentPrice: optionalNum(row.current_price),
    currentValue: optionalNum(row.current_value),
  };
}

export const GET = withPermission(
  "financial:read",
  async (_request: NextRequest, user: AuthedUser) => {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
      );

      const { data, error } = await supabase
        .from("investment_holdings")
        .select(
          "symbol, name, asset_type, sector, quantity, average_cost, current_price, current_value",
        )
        .eq("user_id", user.id);

      // A failed query is not an empty portfolio. Returning zeros here would
      // render as "your portfolio is fine and empty", which is a lie twice.
      if (error) {
        throw new Error(`Failed to load holdings: ${error.message}`);
      }

      const holdings = ((data ?? []) as HoldingRow[]).map(toInsightHolding);
      const insights = analysePortfolio(holdings);

      const diversificationSuggestions = [
        ...insights.sectorAllocations,
        ...insights.allocations,
      ].map((slice, index) => ({
        id: `alloc-${index}`,
        assetClass: slice.assetClass,
        currentAllocation: slice.currentAllocation,
        value: slice.value,
      }));

      return NextResponse.json({
        success: true,
        data: {
          // Derived from the caller's real holdings.
          riskAnalysis: {
            overallRisk: insights.overallRisk,
            riskScore: Math.max(0, 100 - insights.healthScore),
            factors: insights.riskFactors,
            recommendations: insights.observations,
          },
          diversificationSuggestions,
          portfolioHealthScore: insights.healthScore,
          aiInsights: insights.observations,
          holdingsSummary: {
            holdingCount: insights.holdingCount,
            totalValue: insights.totalValue,
            totalCost: insights.totalCost,
            unrealisedGain: insights.unrealisedGain,
            unrealisedGainPercent: insights.unrealisedGainPercent,
            largestPositionSymbol: insights.largestPositionSymbol,
            largestPositionPercent: insights.largestPositionPercent,
            concentrationIndex: insights.concentrationIndex,
          },

          // Not derivable. Empty, and declared as unsupported below so the
          // client renders nothing rather than an empty promise.
          recommendations: [],
          marketPredictions: [],
          performanceForecasts: [],
        },
        _meta: {
          generatedAt: new Date().toISOString(),
          holdingsAnalyzed: holdings.length,
          dataSourcesUsed: ["investment_holdings"],
          unsupportedFields: UNSUPPORTED,
          unsupportedReason:
            "Price targets and forecasts require a market-analyst data source this product does not have.",
        },
      });
    } catch (error) {
      console.error("Error building investment insights:", error);

      // Degraded, and says so: a failure must not be readable as "no risks".
      return NextResponse.json({
        degraded: true,
        success: true,
        data: {
          riskAnalysis: {
            overallRisk: "low" as const,
            riskScore: 0,
            factors: [],
            recommendations: [],
          },
          diversificationSuggestions: [],
          portfolioHealthScore: 0,
          aiInsights: [],
          holdingsSummary: null,
          recommendations: [],
          marketPredictions: [],
          performanceForecasts: [],
        },
        _meta: {
          generatedAt: new Date().toISOString(),
          fallback: true,
          unsupportedFields: UNSUPPORTED,
        },
      });
    }
  },
);
