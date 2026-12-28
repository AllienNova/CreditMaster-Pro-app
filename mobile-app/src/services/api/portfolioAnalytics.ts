/**
 * Portfolio analytics, as /api/investments/analytics/* returns it. "Your
 * account cannot answer this yet" (422) is kept apart from a failed request,
 * because only the second is worth trying again.
 */

import { api } from "./client";

export type AnalyticsPeriod = "1M" | "3M" | "6M" | "1Y" | "3Y" | "5Y";

export interface RiskReport {
  /** Dollars that about one day in twenty could lose. */
  valueAtRisk: { var95: number };
  conditionalVaR: { cvar95: number };
  /** Fractions: 0.12 is 12%. */
  maxDrawdown: number;
  volatility: { annualized: number };
  beta: number | null;
  sharpeRatio: number | null;
  metadata: { riskFreeRate: number; benchmark?: string; observedDays: number };
}

export interface ConcentrationReport {
  numberOfHoldings: number;
  largestHolding: { symbol: string; allocation: number };
  top5Allocation: number;
  numberOfSectors: number;
  sectors: Array<{ sector: string; allocation: number }>;
}

export interface CorrelationReport {
  correlations: Array<{ symbol1: string; symbol2: string; correlation: number }>;
}

export interface EqualSharesReport {
  equalAllocation: number;
  holdings: Array<{
    symbol: string;
    value: number;
    allocation: number;
    differenceValue: number;
  }>;
}

export type AnalyticsResult<T> =
  | { status: "ready"; data: T }
  | { status: "empty" }
  | { status: "unavailable"; note: string }
  | { status: "failed" };

const NOTES: Record<string, string> = {
  insufficient_holdings:
    "This compares holdings with each other, so it needs at least two.",
  insufficient_prices:
    "There isn't enough price history for one or more of your holdings yet.",
};

async function getReport<T>(
  path: string,
  portfolioId: string,
  period?: AnalyticsPeriod,
): Promise<AnalyticsResult<T>> {
  const query = new URLSearchParams({ portfolioId });
  if (period) query.set("timeHorizon", period);

  const response = await api.get<T>(`${path}?${query}`);
  if (response.success && response.data) {
    return { status: "ready", data: response.data };
  }
  if (response.error?.code === "HTTP_404") return { status: "empty" };

  const note = NOTES[String(response.error?.details?.reason)];
  return note ? { status: "unavailable", note } : { status: "failed" };
}

export const portfolioAnalyticsApi = {
  /** The id of the caller's first portfolio, null when there is none. */
  getPortfolioId: async (): Promise<string | null> => {
    const response = await api.get<{ portfolioId: string | null }>(
      "/investments/portfolio/default",
    );
    if (!response.success || !response.data) {
      throw new Error(response.error?.message ?? "Portfolio lookup failed");
    }
    return response.data.portfolioId;
  },
  getRisk: (portfolioId: string, period: AnalyticsPeriod) =>
    getReport<RiskReport>("/investments/analytics/risk", portfolioId, period),
  getConcentration: (portfolioId: string) =>
    getReport<ConcentrationReport>("/investments/analytics/diversification", portfolioId),
  getCorrelation: (portfolioId: string, period: AnalyticsPeriod) =>
    getReport<CorrelationReport>("/investments/analytics/correlation", portfolioId, period),
  getEqualShares: (portfolioId: string) =>
    getReport<EqualSharesReport>("/investments/analytics/rebalance", portfolioId),
};
