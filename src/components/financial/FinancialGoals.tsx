"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { EmptyState } from "@/components/ui/EmptyState";
import AIGoalsOptimizer from "./AIGoalsOptimizer";
import { StatTile } from "./AccountRows";
import { ACTION_CLASS, LoadError, LoadingPanel } from "./LoadStates";

interface FinancialGoal {
  id: string;
  type: "emergency_fund" | "debt_payoff" | "savings" | "investment" | "custom";
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string | null;
  status: "active" | "completed" | "paused";
  createdAt: Date;
}

export default function FinancialGoals() {
  const { user } = useAuth();
  const userId = user?.id;
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newGoal, setNewGoal] = useState({
    type: "savings" as FinancialGoal["type"],
    name: "",
    targetAmount: "",
    currentAmount: "",
    targetDate: "",
  });

  const fetchGoals = useCallback(async () => {
    if (!userId) return;

    try {
      setLoading(true);

      const response = await fetch(`/api/financial/goals`);
      if (!response.ok) throw new Error("Failed to fetch goals");

      const data = await response.json();
      setGoals(data.data);
      setFailed(false);
    } catch (err) {
      console.error("Failed to load goals:", err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void fetchGoals();
  }, [fetchGoals]);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();

    setCreateError(null);
    try {
      const response = await fetch("/api/financial/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: newGoal.type,
          name: newGoal.name,
          targetAmount: parseFloat(newGoal.targetAmount),
          currentAmount: newGoal.currentAmount
            ? parseFloat(newGoal.currentAmount)
            : 0,
          targetDate: new Date(newGoal.targetDate),
        }),
      });

      // 403 is about the account, so changing the form would not help.
      if (response.status === 403) {
        setCreateError("Your account does not include creating goals.");
        return;
      }
      if (!response.ok) throw new Error("Failed to create goal");

      await fetchGoals();
      setShowCreateModal(false);
      setNewGoal({
        type: "savings",
        name: "",
        targetAmount: "",
        currentAmount: "",
        targetDate: "",
      });
    } catch (err) {
      console.error("Failed to create goal:", err);
      setCreateError(
        "The goal could not be created. Check the target date is in the future and try again.",
      );
    }
  };

  const formatCurrency = (amount: number): string => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 0,
    }).format(amount);
  };

  const getProgress = (current: number, target: number): number => {
    return target > 0 ? Math.min((current / target) * 100, 100) : 0;
  };

  const getDaysRemaining = (targetDate: string | null): number | null => {
    if (!targetDate) return null;
    const targetTime = new Date(targetDate).getTime();
    if (!Number.isFinite(targetTime)) return null;
    const now = new Date();
    const diff = targetTime - now.getTime();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  };

  const getStatusColor = (status: string): string => {
    switch (status) {
      case "completed":
        return "bg-green-100 text-green-800";
      case "active":
        return "bg-blue-100 text-blue-800";
      case "paused":
        return "bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-slate-100";
      default:
        return "bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-slate-100";
    }
  };

  if (loading) return <LoadingPanel label="Loading your goals" />;
  if (failed) {
    return (
      <LoadError
        message="Your goals could not be loaded."
        onRetry={() => void fetchGoals()}
      />
    );
  }

  const activeGoals = goals.filter((g) => g.status === "active");
  const completedGoals = goals.filter((g) => g.status === "completed");
  const totalTarget = goals.reduce((sum, g) => sum + g.targetAmount, 0);
  const totalCurrent = goals.reduce((sum, g) => sum + g.currentAmount, 0);

  return (
    <div className="space-y-6">
      <AIGoalsOptimizer />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatTile
          label="Total Goals"
          value={String(goals.length)}
          note={`${activeGoals.length} active`}
        />
        <StatTile
          label="Target Amount"
          value={formatCurrency(totalTarget)}
          note="Across all goals"
        />
        <StatTile
          label="Current Progress"
          value={formatCurrency(totalCurrent)}
          note={`${getProgress(totalCurrent, totalTarget).toFixed(1)}% of your targets`}
        />
        <StatTile
          label="Completed"
          value={String(completedGoals.length)}
          note="Goals reached"
        />
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          data-testid="create-goal-button"
          className={ACTION_CLASS}
        >
          Create goal
        </button>
      </div>

      {/* Goals List */}
      {goals.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 rounded-lg shadow">
          <EmptyState
            type="no-goals"
            title="No goals yet"
            description="Set your first financial goal and start working towards it"
            primaryAction={{
              label: "Create Your First Goal",
              onClick: () => setShowCreateModal(true),
            }}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {goals.map((goal) => {
            const progress = getProgress(goal.currentAmount, goal.targetAmount);
            const daysRemaining = getDaysRemaining(goal.targetDate);
            const remaining = Math.max(
              0,
              goal.targetAmount - goal.currentAmount,
            );

            return (
              <div
                key={goal.id}
                className="bg-white dark:bg-slate-800 rounded-lg shadow p-6 hover:shadow-lg transition-shadow"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div>
                      {/*
                        /financial/coach/goal-detail/[id] existed with nothing
                        linking to it, so a goal could be listed but never
                        opened. The name is the affordance a user reaches for.
                      */}
                      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                        <Link
                          href={`/financial/coach/goal-detail/${goal.id}`}
                          className="hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                        >
                          {goal.name}
                        </Link>
                      </h2>
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className={`px-2 py-1 rounded text-xs font-semibold capitalize ${getStatusColor(goal.status)}`}
                        >
                          {goal.status}
                        </span>
                        <span className="text-xs text-gray-500 dark:text-slate-400 capitalize">
                          {goal.type.replaceAll("_", " ")}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-semibold text-gray-600 dark:text-slate-300">
                        Progress
                      </span>
                      <span className="text-sm font-bold text-gray-900 dark:text-white">
                        {progress.toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 dark:bg-slate-700 rounded-full h-4">
                      <div
                        className="bg-emerald-600 h-4 rounded-full transition-all duration-500"
                        style={{ width: `${progress}%` }}
                      ></div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs text-gray-500 dark:text-slate-400 mb-1">
                        Current
                      </div>
                      <div className="text-lg font-bold text-blue-600">
                        {formatCurrency(goal.currentAmount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-500 dark:text-slate-400 mb-1">
                        Target
                      </div>
                      <div className="text-lg font-bold text-gray-900 dark:text-white">
                        {formatCurrency(goal.targetAmount)}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-gray-200 dark:border-slate-700">
                    <div className="flex items-center justify-between text-sm">
                      <div>
                        <span className="text-gray-600 dark:text-slate-300">
                          Remaining:{" "}
                        </span>
                        <span className="font-bold text-gray-900 dark:text-white">
                          {formatCurrency(remaining)}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-600 dark:text-slate-300">
                          Due:{" "}
                        </span>
                        <span
                          className={`font-bold ${daysRemaining !== null && daysRemaining < 30 ? "text-red-600" : "text-gray-900 dark:text-white"}`}
                        >
                          {daysRemaining === null
                            ? "No target date"
                            : daysRemaining > 0
                              ? `${daysRemaining} days`
                              : "Overdue"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Goal Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-goal-title"
            className="bg-white dark:bg-slate-800 rounded-lg max-w-md w-full max-h-full overflow-y-auto p-6"
            data-testid="goal-modal"
          >
            <h2
              id="create-goal-title"
              className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
              Create Financial Goal
            </h2>

            <form onSubmit={handleCreateGoal} className="space-y-4">
              <div>
                <label
                  htmlFor="goal-type"
                  className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2">
                  Goal Type
                </label>
                <select
                  id="goal-type"
                  value={newGoal.type}
                  onChange={(e) =>
                    setNewGoal({
                      ...newGoal,
                      type: e.target.value as FinancialGoal["type"],
                    })
                  }
                  className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                >
                  <option value="emergency_fund">Emergency Fund</option>
                  <option value="debt_payoff">Debt Payoff</option>
                  <option value="savings">Savings</option>
                  <option value="investment">Investment</option>
                  <option value="custom">Custom</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="goal-name"
                  className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2">
                  Goal Name
                </label>
                <input
                  id="goal-name"
                  type="text"
                  value={newGoal.name}
                  onChange={(e) =>
                    setNewGoal({ ...newGoal, name: e.target.value })
                  }
                  name="goalName"
                  data-testid="goal-name-input"
                  required
                  placeholder="e.g., Save for vacation"
                  className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>

              <div>
                <label
                  htmlFor="goal-target-amount"
                  className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2">
                  Target Amount
                </label>
                <input
                  id="goal-target-amount"
                  type="number"
                  value={newGoal.targetAmount}
                  onChange={(e) =>
                    setNewGoal({ ...newGoal, targetAmount: e.target.value })
                  }
                  name="targetAmount"
                  data-testid="goal-target-amount-input"
                  required
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>

              <div>
                <label
                  htmlFor="goal-current-amount"
                  className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2">
                  Current Amount
                </label>
                <input
                  id="goal-current-amount"
                  type="number"
                  value={newGoal.currentAmount}
                  onChange={(e) =>
                    setNewGoal({ ...newGoal, currentAmount: e.target.value })
                  }
                  name="currentAmount"
                  data-testid="goal-current-amount-input"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>

              <div>
                <label
                  htmlFor="goal-target-date"
                  className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2">
                  Target Date
                </label>
                <input
                  id="goal-target-date"
                  type="date"
                  value={newGoal.targetDate}
                  onChange={(e) =>
                    setNewGoal({ ...newGoal, targetDate: e.target.value })
                  }
                  name="targetDate"
                  data-testid="goal-target-date-input"
                  required
                  className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>

              {createError && (
                <p role="alert" className="text-red-700 dark:text-red-300">
                  {createError}
                </p>
              )}

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="save-goal-button"
                  className="flex-1 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
                >
                  Create Goal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
