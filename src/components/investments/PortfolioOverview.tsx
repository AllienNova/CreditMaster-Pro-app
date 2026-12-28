"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PieChartComponent,
  AreaChartComponent,
  ChartContainer,
} from "@/components/charts";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
} from "@/components/financial/LoadStates";
import { fetchJson, useLoad } from "@/components/financial/useLoad";
import type { Portfolio } from "@/lib/investments/types/portfolio.types";
import { CHART_COLORS } from "@/lib/design-tokens/chart-colors";
import { FigureCard } from "./FigureCard";
import { HoldingsTable } from "./HoldingsTable";
import {
  isFigure,
  money,
  signedMoney,
  signedPercent,
  summarizeHoldings,
  type HoldingSummary,
} from "./holdingFigures";

// The API reads two years of prices for "ALL", so the button says two years.
const DATE_RANGES = [
  { value: "1M", label: "1M" },
  { value: "3M", label: "3M" },
  { value: "6M", label: "6M" },
  { value: "1Y", label: "1Y" },
  { value: "ALL", label: "2Y" },
] as const;

type DateRange = (typeof DATE_RANGES)[number]["value"];

const SECONDARY_ACTION =
  "px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors";
const CHART_MESSAGE = "text-sm text-gray-600 dark:text-slate-300";

interface PortfolioResponse {
  success: boolean;
  data?: Portfolio;
}

async function loadPortfolio(range: DateRange): Promise<Portfolio> {
  const result = await fetchJson<PortfolioResponse>(
    `/api/investments/portfolio?period=${range}`,
  );
  if (!result.success || !result.data) {
    throw new Error("The portfolio response had no data");
  }
  return result.data;
}

export default function PortfolioOverview() {
  const router = useRouter();
  const [dateRange, setDateRange] = useState<DateRange>("1M");
  const load = useCallback(() => loadPortfolio(dateRange), [dateRange]);
  const { data: portfolio, loading, failed, reload } = useLoad(load);

  if (failed) {
    return (
      <LoadError
        message="We could not load your portfolio."
        onRetry={() => void reload()}
      />
    );
  }

  if (!portfolio) return <LoadingPanel label="Loading your portfolio" />;

  if (portfolio.holdings.length === 0) {
    return (
      <EmptyPanel title="No holdings yet">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Add what you own to see its value and how it is split.
        </p>
        <button
          type="button"
          onClick={() => router.push("/investments/holdings")}
          className={ACTION_CLASS}
        >
          Add holding
        </button>
      </EmptyPanel>
    );
  }

  return (
    <div className="space-y-6" aria-busy={loading}>
      <PortfolioFigures
        portfolio={portfolio}
        summary={summarizeHoldings(portfolio.holdings)}
      />

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => router.push("/investments/holdings")}
          className={ACTION_CLASS}
        >
          Add holding
        </button>
        <button
          type="button"
          onClick={() => router.push("/investments/research")}
          className={SECONDARY_ACTION}
        >
          Research a stock
        </button>
        <button
          type="button"
          onClick={() => router.push("/investments/signals")}
          className={SECONDARY_ACTION}
        >
          View signals
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AllocationChart portfolio={portfolio} />
        <PerformanceChart
          portfolio={portfolio}
          loading={loading}
          selected={dateRange}
          onSelect={setDateRange}
        />
      </div>

      <HoldingsTable
        title="Holdings"
        holdings={portfolio.holdings}
        emptyMessage="No holdings yet."
        renderActions={(holding) => (
          <button
            type="button"
            onClick={() =>
              router.push(
                `/investments/analyze/${encodeURIComponent(holding.symbol)}`,
              )
            }
            aria-label={`Analyze ${holding.symbol}`}
            className="text-emerald-700 dark:text-emerald-400 hover:underline text-sm font-medium"
          >
            Analyze
          </button>
        )}
      />
    </div>
  );
}

function valueNote({ totalValue, atCostCount }: HoldingSummary): string {
  if (totalValue === null) return "Some holding figures are missing";
  if (atCostCount === 0) return "At the last saved prices";
  const noun = atCostCount === 1 ? "holding" : "holdings";
  return `${atCostCount} ${noun} with no saved price, valued at cost`;
}

function PortfolioFigures({
  portfolio,
  summary,
}: {
  portfolio: Portfolio;
  summary: HoldingSummary;
}) {
  const count = portfolio.holdings.length;
  // The API answers zero both for a flat day and when no quote came back.
  const dayChange = portfolio.dayChange || null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <FigureCard
        title="Total Value"
        value={money(summary.totalValue)}
        note={valueNote(summary)}
        valueTestId="portfolio-value"
      />
      <FigureCard
        title="Day Change"
        value={dayChange ? signedMoney(dayChange) : "No change reported"}
        note={dayChange ? signedPercent(portfolio.dayChangePercent) : undefined}
        trend={dayChange}
      />
      <FigureCard
        title="Total Cost"
        value={money(summary.totalCost)}
        note={`${count} ${count === 1 ? "holding" : "holdings"}`}
      />
      <FigureCard
        title="Total Return"
        value={signedPercent(summary.gainPercent)}
        note={
          summary.gain === null
            ? "Needs a saved price"
            : `${signedMoney(summary.gain)} on holdings with a saved price`
        }
        trend={summary.gain}
        valueTestId="total-gain-loss"
      />
    </div>
  );
}

function AllocationChart({ portfolio }: { portfolio: Portfolio }) {
  const slices = portfolio.allocation
    .filter((item) => isFigure(item.value) && item.value > 0)
    .map((item) => ({ name: item.name, value: item.value }));

  return (
    <div data-testid="asset-allocation">
      <ChartContainer
        title="Asset Allocation"
        titleLevel={2}
        height="auto"
        className="h-full"
      >
        {slices.length === 0 ? (
          <p className={CHART_MESSAGE}>
            The split is not available because some holding values are missing.
          </p>
        ) : (
          <PieChartComponent
            data={slices}
            height={320}
            showLabels
            showLegend
            innerRadius={60}
            outerRadius={100}
            currency
            ariaLabel="Value of your holdings by asset type"
          />
        )}
      </ChartContainer>
    </div>
  );
}

interface PerformanceChartProps {
  portfolio: Portfolio;
  loading: boolean;
  selected: DateRange;
  onSelect: (range: DateRange) => void;
}

function PerformanceChart({
  portfolio,
  loading,
  selected,
  onSelect,
}: PerformanceChartProps) {
  const points = portfolio.performanceHistory
    .filter((point) => isFigure(point.value))
    .map((point) => ({ label: point.date, value: point.value }));
  const hasHistory = !loading && points.length > 1;
  const message = loading
    ? "Loading price history"
    : "No price history is available for this period.";

  return (
    <div data-testid="performance-chart">
      <ChartContainer
        title="Performance"
        titleLevel={2}
        subtitle="What you hold now, at past prices. It leaves out purchases and sales."
        height="auto"
        className="h-full"
        actions={<DateRangeSelector selected={selected} onSelect={onSelect} />}
      >
        {hasHistory ? (
          <AreaChartComponent
            data={points}
            areas={[
              {
                dataKey: "value",
                name: "Portfolio value",
                color: CHART_COLORS.blue,
              },
            ]}
            height={300}
            currency
            showLegend={false}
            ariaLabel="Value of your current holdings at past prices"
          />
        ) : (
          <p className={CHART_MESSAGE} role="status">
            {message}
          </p>
        )}
      </ChartContainer>
    </div>
  );
}

function DateRangeSelector({
  selected,
  onSelect,
}: {
  selected: DateRange;
  onSelect: (range: DateRange) => void;
}) {
  return (
    <div className="flex gap-1" role="group" aria-label="Period">
      {DATE_RANGES.map(({ value, label }) => (
        <button
          type="button"
          key={value}
          onClick={() => onSelect(value)}
          aria-pressed={selected === value}
          className={`px-3 py-1 text-sm rounded ${selected === value ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
