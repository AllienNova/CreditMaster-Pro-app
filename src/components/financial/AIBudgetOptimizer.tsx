"use client";

/**
 * Suggested budget changes from /api/financial/budgets/recommendations, which
 * compares each saved budget with what was spent against it.
 */

import { useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/ui/Toast";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

interface BudgetSuggestion {
  id: string;
  category?: string;
  currentAmount: number;
  suggestedAmount: number;
  reason: string;
}

const MAX_SHOWN = 4;

const loadSuggestions = async (): Promise<BudgetSuggestion[]> =>
  (
    await fetchJson<{ data?: BudgetSuggestion[] }>(
      "/api/financial/budgets/recommendations",
    )
  ).data ?? [];

async function applySuggestion(category: string, amount: number) {
  const response = await fetch("/api/financial/budgets/apply-recommendation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ category, amount }),
  });
  if (!response.ok) throw new Error(`Apply answered ${response.status}`);
}

export default function AIBudgetOptimizer() {
  const toast = useToast();
  const { data, loading, failed, reload } = useLoad(loadSuggestions);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const handleApply = async ({
    id,
    category,
    suggestedAmount,
  }: BudgetSuggestion) => {
    if (!category) return;

    setApplyingId(id);
    try {
      await applySuggestion(category, suggestedAmount);
      toast.success("Budget updated", `${category} budget changed`);
      await reload();
    } catch (error) {
      console.error("Error applying budget suggestion:", error);
      toast.error("Budget not changed", "Please try again");
    } finally {
      setApplyingId(null);
    }
  };

  if (loading) return <LoadingPanel label="Loading budget suggestions" />;
  if (failed || !data) {
    return (
      <LoadError
        message="We could not load budget suggestions."
        onRetry={() => void reload()}
      />
    );
  }

  if (data.length === 0) {
    return (
      <EmptyPanel title="No budget suggestions">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Suggestions appear when spending is far above or below a budget you
          set.
        </p>
        <Link href="/financial/budget" className={ACTION_CLASS}>
          Open budgets
        </Link>
      </EmptyPanel>
    );
  }

  return (
    <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        Budget suggestions
      </h2>
      <ul className="space-y-3">
        {data.slice(0, MAX_SHOWN).map((suggestion) => (
          <li
            key={suggestion.id}
            className="rounded-lg border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap items-start justify-between gap-4"
          >
            <div>
              <h3 className="font-semibold text-gray-900 dark:text-white capitalize">
                {(suggestion.category ?? "Budget").replace(/_/g, " ")}
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-300">
                {suggestion.reason}
              </p>
              <p className="mt-1 text-sm text-gray-900 dark:text-white">
                Now {formatUsd(suggestion.currentAmount)}, suggested{" "}
                {formatUsd(suggestion.suggestedAmount)}
              </p>
            </div>
            {suggestion.category && (
              <button
                type="button"
                onClick={() => void handleApply(suggestion)}
                disabled={applyingId !== null}
                className={`${ACTION_CLASS} disabled:opacity-50`}
              >
                {applyingId === suggestion.id ? "Applying..." : "Apply"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
