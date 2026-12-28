"use client";

/**
 * Budget totals, spending by category, and suggested changes.
 *
 * Totals come from the person's own budget rows. The previous version read
 * /api/financial/budgets/analyze, whose fields it did not match, and opened an
 * editor that expected a different budget shape, so both failed on real data.
 * Editing lives on /financial/budget.
 */

import { useState } from "react";
import Link from "next/link";
import CategoryBreakdown from "./CategoryBreakdown";
import AIBudgetRecommendations from "./AIBudgetRecommendations";
import { StatTile } from "./AccountRows";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

const PERIOD_LABELS = {
  weekly: "Weekly",
  biweekly: "Every two weeks",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
} as const;
type Period = keyof typeof PERIOD_LABELS;
const PERIODS = Object.keys(PERIOD_LABELS) as Period[];

const NEAR_LIMIT_PERCENT = 90;
const ON_TRACK_PERCENT = 75;

interface BudgetRow {
  id: string;
  name: string;
  category: string;
  period: Period;
  budgetedAmount: number;
  spentAmount: number;
  rolloverEnabled?: boolean;
  rolloverAmount?: number;
}

async function loadBudgets(): Promise<BudgetRow[]> {
  const body = await fetchJson<{ data?: BudgetRow[] }>(
    "/api/financial/budgets?activeOnly=true",
  );
  return body.data ?? [];
}

async function applySuggestions(): Promise<void> {
  const response = await fetch("/api/financial/budgets/adjust", {
    method: "POST",
  });
  if (!response.ok) throw new Error("Failed to apply budget suggestions");
}

function budgetStatus(percentUsed: number) {
  if (percentUsed > 100) return "over_budget" as const;
  if (percentUsed >= NEAR_LIMIT_PERCENT) return "near_limit" as const;
  if (percentUsed >= ON_TRACK_PERCENT) return "on_track" as const;
  return "under_budget" as const;
}

function toCategory(row: BudgetRow) {
  const budgeted =
    row.budgetedAmount + (row.rolloverEnabled ? (row.rolloverAmount ?? 0) : 0);
  const percentUsed = budgeted > 0 ? (row.spentAmount / budgeted) * 100 : 0;
  return {
    id: row.id,
    category: row.name || row.category,
    budgeted,
    spent: row.spentAmount,
    remaining: budgeted - row.spentAmount,
    percentUsed,
    status: budgetStatus(percentUsed),
  };
}

function BudgetFigures({ rows, period }: { rows: BudgetRow[]; period: Period }) {
  const categories = rows
    .filter((row) => row.period === period)
    .map(toCategory);

  if (categories.length === 0) {
    return (
      <EmptyPanel
        title={`No ${PERIOD_LABELS[period].toLowerCase()} budgets yet`}
      >
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Create a budget to see spending against it here.
        </p>
        <Link href="/financial/budget" className={ACTION_CLASS}>
          Create a budget
        </Link>
      </EmptyPanel>
    );
  }

  const budgeted = categories.reduce((sum, item) => sum + item.budgeted, 0);
  const spent = categories.reduce((sum, item) => sum + item.spent, 0);
  const overCount = categories.filter((item) => item.remaining < 0).length;

  return (
    <div className="space-y-6">
      <div
        className="grid grid-cols-2 md:grid-cols-4 gap-6"
        data-testid="budget-overview"
      >
        <StatTile label="Budgeted" value={formatUsd(budgeted)} />
        <StatTile label="Spent" value={formatUsd(spent)} />
        <StatTile label="Remaining" value={formatUsd(budgeted - spent)} />
        <StatTile
          label="Over budget"
          value={`${overCount} of ${categories.length}`}
        />
      </div>
      <CategoryBreakdown categories={categories} />
    </div>
  );
}

export default function SmartBudgetManagement() {
  const { data, loading, failed, reload } = useLoad(loadBudgets);
  const [period, setPeriod] = useState<Period>("monthly");

  const handleApply = async () => {
    await applySuggestions();
    void reload();
  };

  if (loading && !data) return <LoadingPanel label="Loading your budgets" />;
  if (failed || !data) {
    return (
      <LoadError message="Your budgets could not be loaded." onRetry={reload} />
    );
  }

  return (
    <div className="space-y-6" data-testid="smart-budget-page">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <label
            htmlFor="smart-budget-period"
            className="mr-3 font-medium text-gray-900 dark:text-white"
          >
            Budget period
          </label>
          <select
            id="smart-budget-period"
            value={period}
            onChange={(event) => setPeriod(event.target.value as Period)}
            data-testid="budget-period-select"
            className="px-4 py-2 border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-gray-900 dark:text-white rounded-lg"
          >
            {PERIODS.map((value) => (
              <option key={value} value={value}>
                {PERIOD_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
        <Link
          href="/financial/budget"
          data-testid="edit-budget-button"
          className={ACTION_CLASS}
        >
          Edit budgets
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <BudgetFigures rows={data} period={period} />
        </div>
        <AIBudgetRecommendations onApply={handleApply} />
      </div>
    </div>
  );
}
