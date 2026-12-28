"use client";

import { useState } from "react";
import Link from "next/link";
import HealthScoreCard from "./HealthScoreCard";
import { LoadError, LoadingPanel, formatUsd } from "./LoadStates";
import {
  useFinancialInsights,
  type FinancialInsight,
  type PredictiveMetric,
} from "./useFinancialInsights";

const TREND_TEXT = {
  up: "Higher than now",
  down: "Lower than now",
  stable: "About the same as now",
} as const;

const IMPACT_CLASS = {
  high: "bg-red-100 text-red-800",
  medium: "bg-yellow-100 text-yellow-800",
  low: "bg-blue-100 text-blue-800",
} as const;

function PredictionCard({ prediction }: { prediction: PredictiveMetric }) {
  return (
    <li className="rounded-lg border border-gray-200 dark:border-slate-700 p-4">
      <p className="text-sm text-gray-600 dark:text-slate-300">
        {prediction.metric}, {prediction.timeframe}
      </p>
      <p className="text-xl font-bold text-gray-900 dark:text-white">
        {formatUsd(prediction.predictedValue)}
      </p>
      <p className="text-sm text-gray-600 dark:text-slate-300">
        Now: {formatUsd(prediction.currentValue)}. {TREND_TEXT[prediction.trend]}.
      </p>
    </li>
  );
}

function InsightCard({ insight }: { insight: FinancialInsight }) {
  return (
    <li className="rounded-lg border border-gray-200 dark:border-slate-700 p-4">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h3 className="font-semibold text-gray-900 dark:text-white">
          {insight.title}
        </h3>
        <span
          className={`text-xs px-2 py-0.5 rounded-full font-medium ${IMPACT_CLASS[insight.impact]}`}
        >
          {insight.impact} impact
        </span>
      </div>
      <p className="text-sm text-gray-600 dark:text-slate-300">
        {insight.description}
      </p>
      {insight.actionable && insight.actionUrl && (
        <Link
          href={insight.actionUrl}
          className="mt-2 inline-block text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
        >
          {insight.actionLabel || "Take action"}
        </Link>
      )}
    </li>
  );
}

export default function AIInsightsPanel() {
  const { data, loading, failed, reload } = useFinancialInsights();
  const [expanded, setExpanded] = useState(true);

  if (loading) return <LoadingPanel label="Loading your insights" />;

  if (failed || !data) {
    return (
      <LoadError
        message="We could not load your score and insights."
        onRetry={() => void reload()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <HealthScoreCard score={data.healthScore} trend={data.healthTrend} />

      <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              AI Financial Insights
            </h2>
            <p className="text-sm text-gray-600 dark:text-slate-300">
              Generated from your linked accounts. Check anything important
              before acting on it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            className="px-4 py-2 rounded-lg bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200 text-sm font-medium"
          >
            {expanded ? "Collapse" : "Expand"}
          </button>
        </div>

        {expanded && (
          <div className="space-y-4">
            {data.predictions.length > 0 && (
              <div>
                <p className="text-sm text-gray-600 dark:text-slate-300 mb-2">
                  Estimates from your past transactions
                </p>
                <ul className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {data.predictions.slice(0, 3).map((prediction) => (
                    <PredictionCard
                      key={prediction.metric}
                      prediction={prediction}
                    />
                  ))}
                </ul>
              </div>
            )}

            {data.insights.length > 0 ? (
              <ul className="space-y-3">
                {data.insights.slice(0, 4).map((insight) => (
                  <InsightCard key={insight.id} insight={insight} />
                ))}
              </ul>
            ) : (
              <p className="text-gray-600 dark:text-slate-300">
                No insights yet. They appear once there are transactions to
                review.
              </p>
            )}

            <Link
              href="/financial/coach"
              className="inline-block text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              Open the financial coach
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
