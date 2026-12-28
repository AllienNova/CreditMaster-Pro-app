"use client";

/**
 * Portfolio Analytics: risk, concentration, correlation and a comparison with
 * equal shares. Each section loads and fails on its own, so one missing price
 * history does not hide the other three.
 */

import { useState } from "react";
import Link from "next/link";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
} from "@/components/financial/LoadStates";
import { useLoad } from "@/components/financial/useLoad";
import type { TimeHorizon } from "@/lib/investments/types/advanced-analytics.types";
import { loadOverview } from "./reports";
import {
  ConcentrationSection,
  CorrelationSection,
  EqualSharesSection,
  RiskSection,
} from "./sections";

const PERIODS: ReadonlyArray<{ value: TimeHorizon; label: string }> = [
  { value: "1M", label: "1 month" },
  { value: "3M", label: "3 months" },
  { value: "6M", label: "6 months" },
  { value: "1Y", label: "1 year" },
  { value: "3Y", label: "3 years" },
  { value: "5Y", label: "5 years" },
];

export default function PortfolioAnalyticsPage() {
  const [timeHorizon, setTimeHorizon] = useState<TimeHorizon>("1Y");
  const { data: overview, loading, failed, reload } = useLoad(loadOverview);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white">
            Portfolio Analytics
          </h1>
          <p className="mt-2 text-gray-600 dark:text-slate-300">
            How much your holdings swing, and how much rests on each one.
          </p>
        </div>
        {overview?.hasHoldings && (
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">
            Price history
            <select
              value={timeHorizon}
              onChange={(event) =>
                setTimeHorizon(event.target.value as TimeHorizon)
              }
              className="mt-1 block rounded-lg border border-gray-400 bg-white px-4 py-2 text-base text-gray-900 dark:border-slate-500 dark:bg-slate-800 dark:text-white"
            >
              {PERIODS.map((period) => (
                <option key={period.value} value={period.value}>
                  {period.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {loading && <LoadingPanel label="Loading your portfolio" />}
      {!loading && failed && (
        <LoadError
          message="Your portfolio could not be loaded."
          onRetry={() => void reload()}
        />
      )}
      {!loading && !failed && overview && !overview.hasHoldings && (
        <EmptyPanel title="No holdings yet">
          <p className="mb-4 text-gray-600 dark:text-slate-300">
            Add what you own to see its risk and how it is spread.
          </p>
          <Link href="/investments/add-holding" className={ACTION_CLASS}>
            Add a holding
          </Link>
        </EmptyPanel>
      )}
      {!loading && !failed && overview?.hasHoldings && (
        <div className="space-y-6">
          <RiskSection
            portfolioId={overview.portfolioId}
            timeHorizon={timeHorizon}
          />
          <ConcentrationSection report={overview.concentration} />
          <CorrelationSection
            portfolioId={overview.portfolioId}
            timeHorizon={timeHorizon}
          />
          <EqualSharesSection portfolioId={overview.portfolioId} />
        </div>
      )}
    </div>
  );
}
