"use client";

/**
 * Suggested changes to the person's budget amounts.
 *
 * Source: GET /api/financial/budgets/adjust, which compares each budget with
 * what was spent against it. The confidence figure it sends is a formula on
 * the overspend, not a likelihood, so it is not shown.
 */

import { useState } from "react";
import Link from "next/link";
import {
  ACTION_CLASS,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

interface BudgetSuggestion {
  id?: string;
  category?: string;
  currentAmount?: number;
  suggestedAmount?: number;
  reason: string;
}

interface AIBudgetRecommendationsProps {
  /** Applies every suggestion. Must reject when nothing was saved. */
  onApply: () => Promise<void>;
}

async function loadSuggestions(): Promise<BudgetSuggestion[]> {
  const body = await fetchJson<{ data?: BudgetSuggestion[] }>(
    "/api/financial/budgets/adjust",
  );
  return body.data ?? [];
}

function SuggestionRow({ item }: { item: BudgetSuggestion }) {
  const { currentAmount, suggestedAmount } = item;
  const hasAmounts =
    typeof currentAmount === "number" && typeof suggestedAmount === "number";

  return (
    <li className="p-4 border border-gray-200 dark:border-slate-700 rounded-lg">
      <p className="font-medium text-gray-900 dark:text-white capitalize">
        {(item.category ?? "general").replace(/_/g, " ")}
      </p>
      <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
        {item.reason}
      </p>
      {hasAmounts && (
        <p className="mt-2 text-sm text-gray-900 dark:text-white">
          Now {formatUsd(currentAmount)}, suggested {formatUsd(suggestedAmount)}
        </p>
      )}
    </li>
  );
}

export default function AIBudgetRecommendations({
  onApply,
}: AIBudgetRecommendationsProps) {
  const { data, loading, failed, reload } = useLoad(loadSuggestions);
  const [applying, setApplying] = useState(false);
  const [applyFailed, setApplyFailed] = useState(false);

  const handleApply = async () => {
    setApplying(true);
    setApplyFailed(false);
    try {
      await onApply();
      await reload();
    } catch (error) {
      console.error("Failed to apply budget suggestions:", error);
      setApplyFailed(true);
    } finally {
      setApplying(false);
    }
  };

  if (loading) return <LoadingPanel label="Loading budget suggestions" />;
  if (failed || !data) {
    return (
      <LoadError
        message="Budget suggestions could not be loaded."
        onRetry={reload}
      />
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        Suggested budget changes
      </h2>
      {data.length === 0 ? (
        <>
          <p className="text-gray-600 dark:text-slate-300 mb-4">
            No suggestions right now. They appear when spending in a category is
            well above or below its budget.
          </p>
          <Link href="/financial/budget" className={ACTION_CLASS}>
            Go to budgets
          </Link>
        </>
      ) : (
        <>
          <ul className="space-y-4 mb-6">
            {data.map((item, index) => (
              <SuggestionRow key={item.id ?? index} item={item} />
            ))}
          </ul>
          <button
            type="button"
            onClick={handleApply}
            disabled={applying}
            className={`${ACTION_CLASS} w-full disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {applying ? "Applying..." : "Apply all suggestions"}
          </button>
          <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
            This changes the amounts on budgets you already have. It never adds
            a new one.
          </p>
        </>
      )}
      {applyFailed && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          The suggestions could not be applied. Please try again.
        </p>
      )}
    </div>
  );
}
