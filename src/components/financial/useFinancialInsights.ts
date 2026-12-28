"use client";

/**
 * Loads /api/financial/ai-insights.
 *
 * The route answers an internal failure with HTTP 200 and `degraded: true` plus
 * a zero score, so that flag is an error here: a zero from an outage must not
 * be shown as the person's score.
 */

import { fetchJson, useLoad } from "./useLoad";

export interface FinancialInsight {
  id: string;
  type: "opportunity" | "warning" | "tip" | "prediction";
  title: string;
  description: string;
  impact: "high" | "medium" | "low";
  actionable: boolean;
  actionUrl?: string;
  actionLabel?: string;
}

export interface PredictiveMetric {
  metric: string;
  currentValue: number;
  predictedValue: number;
  timeframe: string;
  trend: "up" | "down" | "stable";
}

export interface FinancialInsightsData {
  insights: FinancialInsight[];
  predictions: PredictiveMetric[];
  healthScore: number | null;
  healthTrend: "improving" | "declining" | "stable";
}

async function loadInsights(): Promise<FinancialInsightsData> {
  const result = await fetchJson<{
    degraded?: boolean;
    data?: FinancialInsightsData;
  }>("/api/financial/ai-insights");
  if (result.degraded || !result.data) {
    throw new Error("/api/financial/ai-insights answered degraded");
  }
  return result.data;
}

export function useFinancialInsights() {
  return useLoad(loadInsights);
}
