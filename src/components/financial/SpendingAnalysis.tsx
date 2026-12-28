"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  spendingAnalysisResponseSchema,
  toSpendingView,
  type SpendingAnalysisResponse,
} from "@/lib/financial/spending-analysis-view";
import { useAuth } from "@/hooks/useAuth";
import {
  PieChartComponent,
  LineChartComponent,
  BarChartComponent,
  AreaChartComponent,
  ChartContainer,
} from "@/components/charts";
import AISpendingInsights from "./AISpendingInsights";
import { StatTile } from "./AccountRows";
import { EmptyPanel, LoadError, LoadingPanel } from "./LoadStates";
import { CHART_COLORS } from "@/lib/design-tokens/chart-colors";

// The category, merchant, month and view shapes now live with the adapter in
// @/lib/financial/spending-analysis-view, next to the schema that validates
// them. Declaring them here is what allowed the screen's expectations to drift
// away from the endpoint unnoticed for the life of the feature.

interface CashFlowData {
  monthlyData: Array<{
    month: string;
    monthLabel: string;
    income: number;
    expenses: number;
    netFlow: number;
    savingsRate: number;
  }>;
  summary: {
    totalIncome: number;
    totalExpenses: number;
    totalNetFlow: number;
    avgMonthlyIncome: number;
    avgMonthlyExpenses: number;
    avgSavingsRate: number;
  };
  trends: {
    income: "increasing" | "decreasing" | "stable";
    expenses: "increasing" | "decreasing" | "stable";
    netFlow: "increasing" | "decreasing" | "stable";
  };
  recommendations: string[];
}

interface ForecastData {
  forecastId: string;
  generatedAt: string;
  forecastPeriod: {
    startDate: string;
    endDate: string;
    months: number;
  };
  predictions: Array<{
    month: string;
    monthLabel: string;
    predictedSpending: number;
    predictedIncome: number;
    predictedNetFlow: number;
    confidenceInterval: { low: number; high: number; confidence: number };
    trend: "increasing" | "decreasing" | "stable";
    seasonalFactor: number;
  }>;
  categoryForecasts: Array<{
    category: string;
    displayName: string;
    currentMonthlyAvg: number;
    predictedMonthlyAvg: number;
    trend: "increasing" | "decreasing" | "stable";
    percentChange: number;
    confidenceInterval: { low: number; high: number; confidence: number };
  }>;
  accuracy: {
    overallScore: number;
    mape: number;
    rmse: number;
    dataQuality: "excellent" | "good" | "fair" | "poor";
    historicalMonths: number;
  };
  insights: Array<{
    id: string;
    type: string;
    title: string;
    description: string;
    impact: "positive" | "negative" | "neutral";
    confidence: number;
    relatedCategory?: string;
    potentialSavings?: number;
  }>;
  recommendations: string[];
}

/** Below this the service returns a flat average with a made-up 30% range. */
const MIN_FORECAST_MONTHS = 3;

const CARD = "bg-white dark:bg-slate-800 rounded-lg shadow p-6";
const HEADING = "text-xl font-bold text-gray-900 dark:text-white mb-4";
const LIST =
  "list-disc list-inside space-y-2 text-gray-700 dark:text-slate-200";

export default function SpendingAnalysis() {
  const { user } = useAuth();
  const userId = user?.id;
  // The validated server response, kept separate from the view the screen
  // renders. Spending and cash flow are two independent requests; deriving the
  // view from both means neither arrival order leaves a field undefined.
  const [spending, setSpending] = useState<SpendingAnalysisResponse | null>(
    null,
  );
  const [cashFlowData, setCashFlowData] = useState<CashFlowData | null>(null);
  const [forecastData, setForecastData] = useState<ForecastData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [cashFlowFailed, setCashFlowFailed] = useState(false);
  const [forecastFailed, setForecastFailed] = useState(false);
  const [dateRange, setDateRange] = useState<"30" | "90" | "180" | "365">("90");
  const [activeTab, setActiveTab] = useState<
    "spending" | "cashflow" | "forecast"
  >("spending");

  // byMonth, income and cashFlow come from the cash-flow request; the rest from
  // the spending request. Recomputing here keeps every field defined from the
  // first render, whichever request lands first.
  const data = useMemo(
    () =>
      spending
        ? toSpendingView(spending, cashFlowData?.monthlyData ?? [])
        : null,
    [spending, cashFlowData],
  );

  const fetchSpendingData = useCallback(async () => {
    if (!userId) return;

    try {
      setLoading(true);

      const response = await fetch(`/api/financial/spending?days=${dateRange}`);

      if (!response.ok) {
        throw new Error("Failed to fetch spending data");
      }

      const result = await response.json();
      // Validate at the boundary. A response missing a required scalar is a
      // broken endpoint and belongs in the error state below, not rendered as
      // zeroes — and a missing array now defaults to empty instead of reaching
      // the render tree as undefined and throwing on .slice().
      setSpending(spendingAnalysisResponseSchema.parse(result.data));
      setFailed(false);
    } catch (err) {
      console.error("Failed to load spending:", err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [userId, dateRange]);

  const fetchCashFlowData = useCallback(async () => {
    if (!userId) return;

    try {
      const months =
        dateRange === "30"
          ? 1
          : dateRange === "90"
            ? 3
            : dateRange === "180"
              ? 6
              : 12;
      const response = await fetch(
        `/api/financial/spending/cashflow?months=${months}`,
      );

      if (!response.ok) {
        throw new Error(`Cash flow: ${response.status}`);
      }

      const result = await response.json();
      if (!result.success) throw new Error("Cash flow was not returned");
      setCashFlowData(result.data);
      setCashFlowFailed(false);
    } catch (err) {
      console.error("Failed to load cash flow:", err);
      setCashFlowData(null);
      setCashFlowFailed(true);
    }
  }, [userId, dateRange]);

  const fetchForecastData = useCallback(async () => {
    if (!userId) return;

    try {
      const months =
        dateRange === "30"
          ? 1
          : dateRange === "90"
            ? 3
            : dateRange === "180"
              ? 6
              : 12;
      const response = await fetch(
        `/api/financial/spending/forecast?months=${Math.min(months, 6)}&includeCategories=true`,
      );

      if (!response.ok) throw new Error(`Forecast: ${response.status}`);

      setForecastData(await response.json());
      setForecastFailed(false);
    } catch (err) {
      console.error("Failed to load forecast:", err);
      setForecastData(null);
      setForecastFailed(true);
    }
  }, [userId, dateRange]);

  useEffect(() => {
    void fetchSpendingData();
    void fetchCashFlowData();
    void fetchForecastData();
  }, [
    fetchSpendingData,
    fetchCashFlowData,
    fetchForecastData,
  ]);

  const formatCurrency = (amount: number): string => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const getCategoryColor = (index: number): string => {
    const colors = [
      "bg-blue-500",
      "bg-blue-500",
      "bg-emerald-500",
      "bg-orange-500",
      "bg-green-500",
      "bg-yellow-500",
      "bg-red-500",
      "bg-blue-500",
      "bg-teal-500",
      "bg-blue-500",
    ];
    return colors[index % colors.length];
  };

  const hasForecast =
    (forecastData?.accuracy.historicalMonths ?? 0) >= MIN_FORECAST_MONTHS;

  // Prepare chart data
  const pieChartData =
    data?.byCategory.slice(0, 8).map((cat) => ({
      name: cat.category,
      value: cat.amount,
    })) || [];

  const lineChartData =
    data?.byMonth.map((m) => ({
      label: m.month,
      spending: m.amount,
    })) || [];

  const lineConfig = [
    { dataKey: "spending", name: "Spending", color: CHART_COLORS.blue, dot: true },
  ];

  const barChartData =
    data?.topMerchants.slice(0, 6).map((m) => ({
      label: m.name.length > 12 ? m.name.substring(0, 12) + "..." : m.name,
      value: m.amount,
    })) || [];

  // Cash flow chart data
  const cashFlowChartData =
    cashFlowData?.monthlyData.map((m) => ({
      label: m.monthLabel,
      income: m.income,
      expenses: m.expenses,
      netFlow: m.netFlow,
    })) || [];

  const cashFlowAreaConfig = [
    { dataKey: "income", name: "Income", color: CHART_COLORS.emerald, fillOpacity: 0.3 },
    {
      dataKey: "expenses",
      name: "Expenses",
      color: CHART_COLORS.red,
      fillOpacity: 0.3,
    },
  ];

  if (loading) return <LoadingPanel label="Loading your spending" />;
  if (failed) {
    return (
      <LoadError
        message="Your spending could not be loaded."
        onRetry={() => {
          void fetchSpendingData();
          void fetchCashFlowData();
          void fetchForecastData();
        }}
      />
    );
  }

  if (!data) {
    return null;
  }

  return (
    <div className="space-y-6">
      <AISpendingInsights />

      {/* Tab Selector and Date Range */}
      <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-4">
        <div className="flex flex-col gap-4">
          {/* Tab Buttons */}
          <div className="flex gap-2 border-b border-gray-200 dark:border-slate-700 pb-4">
            <button
              type="button"
              aria-pressed={activeTab === "spending"}
              onClick={() => setActiveTab("spending")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${activeTab === "spending" ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"}`}
            >
              Spending Analysis
            </button>
            <button
              type="button"
              aria-pressed={activeTab === "cashflow"}
              onClick={() => setActiveTab("cashflow")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${activeTab === "cashflow" ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"}`}
            >
              Cash Flow
            </button>
            <button
              type="button"
              aria-pressed={activeTab === "forecast"}
              onClick={() => setActiveTab("forecast")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${activeTab === "forecast" ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"}`}
            >
              Forecast
            </button>
          </div>

          {/* Date Range Selector */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Time Period
            </h2>
            <div className="flex flex-wrap gap-2">
              {(["30", "90", "180", "365"] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  aria-pressed={dateRange === days}
                  onClick={() => setDateRange(days)}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${dateRange === days ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"}`}
                >
                  {days === "30"
                    ? "30 Days"
                    : days === "90"
                      ? "3 Months"
                      : days === "180"
                        ? "6 Months"
                        : "1 Year"}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  window.location.href = `/api/financial/export?type=spending&format=csv&days=${dateRange}`;
                }}
                className="px-3 py-2 bg-gray-100 text-gray-700 dark:text-slate-300 rounded-lg hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600 flex items-center gap-2 text-sm"
                aria-label="Export to CSV"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                  />
                </svg>
                Export
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Cash Flow Tab Content */}
      {activeTab === "cashflow" && cashFlowData && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="Average Monthly Income"
              value={formatCurrency(cashFlowData.summary.avgMonthlyIncome)}
              note={`Trend: ${cashFlowData.trends.income}`}
            />
            <StatTile
              label="Average Monthly Expenses"
              value={formatCurrency(cashFlowData.summary.avgMonthlyExpenses)}
              note={`Trend: ${cashFlowData.trends.expenses}`}
            />
            <StatTile
              label="Net Cash Flow"
              value={formatCurrency(cashFlowData.summary.totalNetFlow)}
              note="Total for period"
            />
            <StatTile
              label="Savings Rate"
              value={
                cashFlowData.summary.totalIncome > 0
                  ? `${cashFlowData.summary.avgSavingsRate.toFixed(1)}%`
                  : "Needs income"
              }
              note="Average share of income left"
            />
          </div>

          {/* Cash Flow Chart */}
          <ChartContainer title="Income vs Expenses Over Time" height={350}>
            <AreaChartComponent
              data={cashFlowChartData}
              areas={cashFlowAreaConfig}
              currency
            />
          </ChartContainer>

          {cashFlowData.recommendations.length > 0 && (
            <section className={CARD}>
              <h2 className={HEADING}>Things to consider</h2>
              <ul className={LIST}>
                {cashFlowData.recommendations.map((rec) => (
                  <li key={rec}>{rec}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Spending Tab Content */}
      {activeTab === "spending" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="Total Spending"
              value={formatCurrency(data.totalSpending)}
              note={`Last ${dateRange} days`}
            />
            <StatTile
              label="Income"
              value={
                data.income === undefined
                  ? "Not available"
                  : formatCurrency(data.income)
              }
              note={`Last ${dateRange} days`}
            />
            <StatTile
              label="Left after spending"
              value={
                data.cashFlow === undefined
                  ? "Not available"
                  : formatCurrency(data.cashFlow)
              }
              note={`Last ${dateRange} days`}
            />
            <StatTile
              label="Transactions"
              value={String(data.transactionCount)}
              note={`Average ${formatCurrency(data.averageTransaction)}`}
            />
          </div>

          {data.transactionCount === 0 ? (
            <EmptyPanel title="No spending in this period">
              <p className="text-gray-600 dark:text-slate-300">
                Choose a longer period, or connect an account to see where your
                money goes.
              </p>
            </EmptyPanel>
          ) : (
            <>
            {/* Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Spending by Category - Pie Chart */}
              <ChartContainer title="Spending by Category" height={350}>
                <PieChartComponent data={pieChartData} showLegend showLabels />
              </ChartContainer>

              {/* Monthly Trend - Line Chart */}
              <ChartContainer title="Monthly Spending Trend" height={350}>
                <LineChartComponent
                  data={lineChartData}
                  lines={lineConfig}
                  currency
                />
              </ChartContainer>
            </div>

            {/* Category Breakdown List */}
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-6">
                Category Breakdown
              </h2>
              <div className="space-y-4">
                {data.byCategory.slice(0, 8).map((cat, index) => {
                  const widthPercent = Math.min(100, Math.max(0, cat.percentage));
                  return (
                    <div key={cat.category}>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-gray-900 dark:text-white">
                            {cat.category}
                          </span>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-gray-900 dark:text-white">
                            {formatCurrency(cat.amount)}
                          </div>
                          <div className="text-sm text-gray-500 dark:text-slate-400">
                            {cat.percentage.toFixed(1)}%
                          </div>
                        </div>
                      </div>
                      <div className="w-full bg-gray-200 dark:bg-slate-700 rounded-full h-3 overflow-hidden">
                        <div
                          className={`${getCategoryColor(index)} h-3 rounded-full transition-all duration-500`}
                          style={{ width: `${widthPercent}%` }}
                        />
                      </div>
                      <div className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                        {cat.transactionCount} transactions
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top Merchants - Bar Chart */}
            <ChartContainer title="Top Merchants" height={300}>
              <BarChartComponent data={barChartData} useCategyColors />
            </ChartContainer>

            {/* Top Merchants List */}
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-6">
                Top Merchants
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.topMerchants.slice(0, 6).map((merchant, index) => (
                  <div
                    key={merchant.name}
                    className="border-2 border-gray-200 dark:border-slate-700 rounded-lg p-4 hover:border-emerald-500 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="w-10 h-10 bg-emerald-600 rounded-full flex items-center justify-center text-white font-bold text-lg">
                        #{index + 1}
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-bold text-gray-900 dark:text-white">
                          {formatCurrency(merchant.amount)}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-slate-400">
                          {merchant.transactionCount} transactions
                        </div>
                      </div>
                    </div>
                    <div className="font-semibold text-gray-900 dark:text-white truncate">
                      {merchant.name}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            </>
          )}

          {data.insights.length > 0 && (
            <section className={CARD}>
              <h2 className={HEADING}>What stands out</h2>
              <ul className={LIST}>
                {data.insights.map((insight) => (
                  <li key={insight}>{insight}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Forecast Tab Content */}
      {activeTab === "forecast" && forecastData && hasForecast && (
        <>
          <p className="text-gray-700 dark:text-slate-200">
            An estimate that extends the trend in your last{" "}
            {forecastData.accuracy.historicalMonths} months. November and
            December are adjusted upward for holiday spending. Actual months can
            fall outside the range.
          </p>

          {/* Forecast Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {forecastData.predictions.slice(0, 4).map((pred) => (
              <div
                key={pred.month}
                className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
              >
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-sm font-semibold text-gray-600 dark:text-slate-400">
                    {pred.monthLabel}
                  </h2>
                </div>
                <div className="text-2xl font-bold text-gray-900 dark:text-white mb-1">
                  {formatCurrency(pred.predictedSpending)}
                </div>
                <div className="text-xs text-gray-500 dark:text-slate-400">
                  Range: {formatCurrency(pred.confidenceInterval.low)} -{" "}
                  {formatCurrency(pred.confidenceInterval.high)}
                </div>
                <div
                  className={`text-sm mt-2 ${
                    pred.predictedNetFlow >= 0
                      ? "text-green-600"
                      : "text-red-600"
                  }`}
                >
                  Net: {formatCurrency(pred.predictedNetFlow)}
                </div>
              </div>
            ))}
          </div>

          {/* Forecast Chart */}
          <ChartContainer title="Spending Forecast" height={350}>
            <AreaChartComponent
              data={forecastData.predictions.map((p) => ({
                label: p.monthLabel,
                predicted: p.predictedSpending,
                low: p.confidenceInterval.low,
                high: p.confidenceInterval.high,
              }))}
              areas={[
                {
                  dataKey: "predicted",
                  name: "Predicted",
                  color: CHART_COLORS.blue,
                  fillOpacity: 0.3,
                },
                {
                  dataKey: "low",
                  name: "Lower Bound",
                  color: CHART_COLORS.lightBlue,
                  fillOpacity: 0.1,
                },
                {
                  dataKey: "high",
                  name: "Upper Bound",
                  color: CHART_COLORS.lightBlue,
                  fillOpacity: 0.1,
                },
              ]}
              currency
            />
          </ChartContainer>

          {/* Category Forecasts */}
          {forecastData.categoryForecasts.length > 0 && (
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
                Category Forecasts
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {forecastData.categoryForecasts.slice(0, 6).map((cat) => (
                  <div
                    key={cat.category}
                    className="border dark:border-slate-700 rounded-lg p-4"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {cat.displayName}
                      </span>
                      <span
                        className={`text-sm px-2 py-1 rounded ${cat.trend === "increasing" ? "bg-red-100 text-red-700" : cat.trend === "decreasing" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300"}`}
                      >
                        {cat.trend === "increasing"
                          ? "↑"
                          : cat.trend === "decreasing"
                            ? "↓"
                            : "→"}{" "}
                        {Math.abs(cat.percentChange).toFixed(0)}%
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600 dark:text-slate-400">
                        Current: {formatCurrency(cat.currentMonthlyAvg)}/mo
                      </span>
                      <span className="text-gray-900 dark:text-white font-medium">
                        Predicted: {formatCurrency(cat.predictedMonthlyAvg)}/mo
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {forecastData.insights.length > 0 && (
            <section className={CARD}>
              <h2 className={HEADING}>What the estimate shows</h2>
              <ul className={LIST}>
                {forecastData.insights
                  // "You're on track to save": a falling estimate is not a saving.
                  .filter((insight) => !insight.potentialSavings)
                  .map((insight) => (
                    <li key={insight.id}>
                      <strong>{insight.title}.</strong> {insight.description}
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </>
      )}

      {activeTab === "cashflow" && cashFlowFailed && (
        <LoadError
          message="Your cash flow could not be loaded."
          onRetry={() => void fetchCashFlowData()}
        />
      )}
      {activeTab === "cashflow" && !cashFlowFailed && !cashFlowData && (
        <LoadingPanel label="Loading your cash flow" />
      )}

      {activeTab === "forecast" && forecastFailed && (
        <LoadError
          message="Your forecast could not be loaded."
          onRetry={() => void fetchForecastData()}
        />
      )}
      {activeTab === "forecast" && !forecastFailed && !forecastData && (
        <LoadingPanel label="Loading your forecast" />
      )}
      {activeTab === "forecast" && forecastData && !hasForecast && (
        <EmptyPanel title="Not enough history for a forecast yet">
          <p className="text-gray-600 dark:text-slate-300">
            A forecast needs at least {MIN_FORECAST_MONTHS} months of
            transactions. You have {forecastData.accuracy.historicalMonths}.
          </p>
        </EmptyPanel>
      )}
    </div>
  );
}
