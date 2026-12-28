"use client";

/**
 * Unusual charges and category changes over the last 90 days.
 *
 * Source: GET /api/financial/spending/ai-insights. The server computes no
 * savings and no reduction advice, so neither is shown. Its 0-100 "anomaly
 * score" is a weighted count of the charges listed here; the count says the
 * same thing without looking like a grade.
 */

import { ACTION_CLASS, LoadError, LoadingPanel, formatUsd } from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

interface UnusualCharge {
  id: string;
  severity: "high" | "medium" | "low";
  description: string;
  amount: number;
  expectedAmount?: number;
  category: string;
  merchant: string;
}

interface CategoryChange {
  category: string;
  currentSpending: number;
  /** Spending in the previous period of the same length, despite its name. */
  averageSpending: number;
  percentChange: number;
}

interface SpendingInsights {
  anomalies: UnusualCharge[];
  categoryInsights: CategoryChange[];
}

const SEVERITY_LABEL: Record<UnusualCharge["severity"], string> = {
  high: "Check first",
  medium: "Worth a look",
  low: "Minor",
};

const SECTION_HEADING =
  "text-lg font-semibold text-gray-900 dark:text-white mb-3";

async function loadInsights(): Promise<SpendingInsights> {
  const body = await fetchJson<{ data: SpendingInsights }>(
    "/api/financial/spending/ai-insights",
  );
  return body.data;
}

function ChargeRow({ charge }: { charge: UnusualCharge }) {
  const facts = [
    formatUsd(charge.amount, 2),
    charge.expectedAmount
      ? `usually about ${formatUsd(charge.expectedAmount, 2)}`
      : null,
    charge.merchant || null,
    charge.category || null,
  ].filter(Boolean);

  return (
    <li className="border border-gray-200 dark:border-slate-700 rounded-lg p-4">
      <p className="text-sm font-medium text-red-600">
        {SEVERITY_LABEL[charge.severity]}
      </p>
      <p className="font-medium text-gray-900 dark:text-white">
        {charge.description}
      </p>
      <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
        {facts.join(", ")}
      </p>
    </li>
  );
}

function describeChange(change: CategoryChange): string {
  if (change.averageSpending === 0) {
    return "Nothing in the previous 90 days to compare with.";
  }
  const direction = change.percentChange >= 0 ? "Up" : "Down";
  return `${direction} ${Math.abs(change.percentChange).toFixed(1)}% from ${formatUsd(change.averageSpending)} in the previous 90 days`;
}

export default function AISpendingInsights() {
  const { data, loading, failed, reload } = useLoad(loadInsights);

  if (loading) return <LoadingPanel label="Loading spending insights" />;
  if (failed || !data) {
    return (
      <LoadError
        message="Spending insights could not be loaded."
        onRetry={reload}
      />
    );
  }

  const isEmpty =
    data.anomalies.length === 0 && data.categoryInsights.length === 0;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-gray-900 dark:text-white">
          What changed in the last 90 days
        </h2>
        <button type="button" onClick={reload} className={ACTION_CLASS}>
          Refresh
        </button>
      </div>

      {isEmpty && (
        <p className="text-gray-600 dark:text-slate-300">
          No spending recorded in the last 90 days yet.
        </p>
      )}

      {data.anomalies.length > 0 && (
        <section aria-labelledby="unusual-charges">
          <h3 id="unusual-charges" className={SECTION_HEADING}>
            Unusual charges ({data.anomalies.length})
          </h3>
          <ul className="space-y-3">
            {data.anomalies.map((charge) => (
              <ChargeRow key={charge.id} charge={charge} />
            ))}
          </ul>
        </section>
      )}

      {data.categoryInsights.length > 0 && (
        <section aria-labelledby="category-changes">
          <h3 id="category-changes" className={SECTION_HEADING}>
            Spending by category
          </h3>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.categoryInsights.map((change) => (
              <li
                key={change.category}
                className="border border-gray-200 dark:border-slate-700 rounded-lg p-4"
              >
                <p className="text-sm text-gray-600 dark:text-slate-300">
                  {change.category}
                </p>
                <p className="text-xl font-bold text-gray-900 dark:text-white">
                  {formatUsd(change.currentSpending)}
                </p>
                <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
                  {describeChange(change)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
