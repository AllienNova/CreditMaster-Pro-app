/**
 * Spending AI Insights API Route
 *
 * GET /api/financial/spending/ai-insights
 *
 * This route previously returned a hardcoded `mockData` object: three invented
 * anomalies (including "Unusually large dining transaction at Fancy Restaurant,
 * Amount: $450"), four invented category trends, and three invented reduction
 * recommendations with dollar figures. It performed no data access of any kind.
 * Every authenticated user saw the same fabricated analysis of their own
 * finances — confirmed in a browser against an account with zero transactions.
 *
 * It now reads spendingAnalysisService, which already computed all of this and
 * was never called from here.
 */

import { NextRequest, NextResponse } from "next/server";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { spendingAnalysisService } from "@/lib/financial/spending-analysis-service";
import type {
  AnomalyType,
  SpendingAnomaly,
  SpendingAnalysisResult,
} from "@/lib/financial/spending-analysis-service";

/** The service's six anomaly types onto the four the screen renders. */
const ANOMALY_TYPE: Record<AnomalyType, string> = {
  unusual_large_transaction: "unusual_large",
  duplicate_charge: "duplicate_charge",
  subscription_increase: "subscription_spike",
  unusual_category: "category_spike",
  unusual_merchant: "category_spike",
  unusual_frequency: "category_spike",
};

const SEVERITY_WEIGHT = { high: 25, medium: 10, low: 5 } as const;

/**
 * 0-100, lower is better. Derived from the anomalies actually detected, so an
 * account with none scores 0 rather than being assigned a plausible number.
 */
function anomalyScore(anomalies: SpendingAnomaly[]): number {
  const raw = anomalies.reduce(
    (sum, a) => sum + (SEVERITY_WEIGHT[a.severity] ?? 0),
    0,
  );
  return Math.min(100, raw);
}

function toCategoryInsights(result: SpendingAnalysisResult) {
  const previousByCategory = new Map(
    result.comparison.categoryChanges.map((c) => [c.category, c]),
  );

  return result.byCategory.map((cat) => {
    const change = previousByCategory.get(cat.category);
    const previous = change?.previousAmount ?? 0;
    const percentChange = change?.changePercent ?? 0;

    return {
      category: cat.displayName || cat.category,
      currentSpending: cat.amount,
      averageSpending: previous,
      trend: cat.trend,
      percentChange,
      // A statement of what the numbers are, not advice invented to fill the
      // field. There is no service producing per-category advice.
      recommendation:
        previous === 0
          ? "No comparable spending in the previous period."
          : `${percentChange >= 0 ? "Up" : "Down"} ${Math.abs(percentChange).toFixed(1)}% versus the previous period.`,
      // Not computed anywhere. Zero is the honest value; a figure here would be
      // a savings claim about someone's money that nothing supports.
      potentialSavings: 0,
    };
  });
}

export const GET = withPermission(
  "financial:read",
  async (request: NextRequest, user: AuthedUser) => {
    try {
      const { searchParams } = new URL(request.url);
      const days = Math.min(
        365,
        Math.max(1, Number.parseInt(searchParams.get("days") || "90", 10) || 90),
      );

      const endDate = new Date();
      const startDate = new Date(endDate);
      startDate.setDate(startDate.getDate() - days);

      const result = await spendingAnalysisService.analyzeSpending(user.id, {
        startDate,
        endDate,
      });

      const anomalies = result.anomalies.map((a) => ({
        id: a.id,
        type: ANOMALY_TYPE[a.type] ?? "category_spike",
        severity: a.severity,
        description: a.description,
        amount: a.amount,
        expectedAmount: a.expectedAmount,
        category: a.category ?? "",
        merchant: a.merchant ?? "",
        date: a.detectedAt.toISOString(),
        actionable: Boolean(a.transactionId),
      }));

      return NextResponse.json({
        success: true,
        data: {
          anomalies,
          categoryInsights: toCategoryInsights(result),
          // No service produces reduction recommendations. Empty is the honest
          // answer; the screen renders nothing rather than invented savings.
          reductionRecommendations: [],
          totalPotentialSavings: 0,
          anomalyScore: anomalyScore(result.anomalies),
        },
      });
    } catch (error) {
      console.error("Error fetching spending AI insights:", error);
      return NextResponse.json(
        { error: "Failed to fetch spending insights" },
        { status: 500 },
      );
    }
  },
);
