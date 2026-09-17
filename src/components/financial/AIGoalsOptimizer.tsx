"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";

/**
 * Mirrors what the server sends. `confidence`, `probability` and `riskFactors`
 * are gone: the server can divide a remaining balance by a contribution, but it
 * has no model of income stability with which to attach a likelihood to the
 * answer. `null` means "not configured" and must not render as zero.
 */
interface GoalOptimization {
  goalId: string;
  goalName: string;
  currentContribution: number | null;
  requiredContribution: number | null;
  projectedCompletion: string | null;
  targetDate: string | null;
  monthsAtCurrentRate: number | null;
  monthsBehind: number | null;
}

interface AutoSaveRule {
  id: string;
  name: string;
  linkedGoalId?: string;
  linkedGoalName?: string;
  monthlyAmount: number | null;
}

interface AIGoalsData {
  autoSaveEnabled: boolean;
  autoSaveRules: AutoSaveRule[];
  totalAutoSavings: number;
  optimizations: GoalOptimization[];
  behindSchedule: {
    goalId: string;
    goalName: string;
    monthsBehind: number | null;
    requiredContribution: number | null;
  }[];
}

export default function AIGoalsOptimizer() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<AIGoalsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(true);
  const [enablingAutoSave, setEnablingAutoSave] = useState(false);
  /**
   * The route answers 503 with `degraded: true` when its own read failed.
   * The flag, not the status, is what distinguishes it from any other 5xx. Without
   * this flag a failed read renders as "Auto-Save: Not enabled, $0, no
   * goals" — indistinguishable from a new account, and the one thing this
   * screen must never say by accident.
   */
  const [degraded, setDegraded] = useState(false);

  const fetchOptimizations = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      const response = await fetch("/api/financial/goals/optimizations");

      // Parsed before the status check: a degraded read answers 503 so
      // monitoring can see it, but the body still says what happened, and
      // that is a better thing to show than a blank card.
      const result = await response.json().catch(() => null);

      if (result?.degraded) {
        setDegraded(true);
        setData(null);
        return;
      }

      if (!response.ok) {
        throw new Error("Failed to fetch goal optimizations");
      }

      setDegraded(false);
      setData(result.data);
    } catch (error) {
      console.error("Error fetching goal optimizations:", error);
      toast.error(
        "Failed to load AI recommendations",
        "Please try again later",
      );
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    if (user) {
      void fetchOptimizations();
    }
  }, [user, fetchOptimizations]);

  const handleToggleAutoSave = async () => {
    setEnablingAutoSave(true);

    try {
      const response = await fetch("/api/financial/savings/auto-save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: !data?.autoSaveEnabled,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to toggle auto-save");
      }

      toast.success(
        data?.autoSaveEnabled ? "Auto-save disabled" : "Auto-save enabled!",
        data?.autoSaveEnabled
          ? "You can re-enable it anytime"
          : "Your savings will grow automatically",
      );

      await fetchOptimizations();
    } catch (error) {
      console.error("Error toggling auto-save:", error);
      toast.error("Failed to update auto-save", "Please try again");
    } finally {
      setEnablingAutoSave(false);
    }
  };

  const formatCurrency = (amount: number): string => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      // Cents only when there are cents. A $350 target reads "$350", but a
      // weekly rule normalised to $4.35/mo must not round to "$4" — this is a
      // figure the user may budget against, and rounding it down under-funds
      // the goal the line is telling them how to reach.
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  };

  /**
   * One text node, not six, so it reads as a sentence to a screen reader and
   * can be matched as one string in a test.
   *
   * A goal with nothing going in has no finite number of months to report —
   * it says so, rather than printing "0 months late" or being dropped.
   */
  const behindSentence = (
    monthsBehind: number | null,
    required: number | null,
  ): string => {
    const remedy =
      required === null ? "" : ` — ${formatCurrency(required)}/mo would hit it`;
    if (monthsBehind === null) {
      return `Nothing is being contributed${remedy}.`;
    }
    return `${monthsBehind} month${
      monthsBehind === 1 ? "" : "s"
    } late at the current contribution${remedy}.`;
  };

  const formatDate = (dateString: string): string => {
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    });
  };

  if (loading) {
    return (
      <div className="bg-gradient-to-br from-blue-500 to-emerald-600 rounded-lg shadow-lg p-6 animate-pulse">
        <div className="h-6 bg-white dark:bg-slate-800/20 rounded w-1/3 mb-4"></div>
        <div className="space-y-3">
          <div className="h-4 bg-white dark:bg-slate-800/20 rounded w-full"></div>
          <div className="h-4 bg-white dark:bg-slate-800/20 rounded w-5/6"></div>
        </div>
      </div>
    );
  }

  if (degraded) {
    return (
      <div className="bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg shadow-lg p-6">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
          AI Goals Optimizer
        </h3>
        <p className="text-sm text-gray-600 dark:text-slate-300 mb-4">
          Your goals could not be loaded just now, so nothing here would be
          accurate. This is not a reading of your account.
        </p>
        <button
          onClick={fetchOptimizations}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition-colors text-sm"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  return (
    <div className="bg-gradient-to-br from-blue-500 to-emerald-600 rounded-lg shadow-lg p-6 text-white">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="text-3xl"></div>
          <div>
            <h3 className="text-xl font-bold">AI Goals Optimizer</h3>
            <p className="text-sm opacity-90">
              Auto-save and smart goal recommendations
            </p>
          </div>
        </div>
        {/* `bg-white/20`, not `bg-white`: this sits on a gradient card that
            sets `text-white`, so an opaque white surface hides its own label.
            See eslint-rules/no-invisible-on-white.js. */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="px-4 py-2 bg-white/20 hover:bg-white/30 dark:bg-slate-800/30 rounded-lg transition-colors text-sm font-medium"
        >
          {expanded ? "Collapse" : "Expand"}
        </button>
      </div>

      {expanded && (
        <>
          {/* Auto-Save Toggle & Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {/* Auto-Save Toggle */}
            <div className="bg-white dark:bg-slate-800/10 backdrop-blur-sm rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="text-sm font-medium opacity-90 mb-1">
                    Auto-Save
                  </div>
                  <div className="text-xs opacity-75">
                    {data.autoSaveEnabled ? "Actively saving" : "Not enabled"}
                  </div>
                </div>
                <button
                  onClick={handleToggleAutoSave}
                  disabled={enablingAutoSave}
                  className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors ${
                    data.autoSaveEnabled
                      ? "bg-green-500"
                      : "bg-white dark:bg-slate-800/30"
                  } ${enablingAutoSave ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <span
                    className={`inline-block h-6 w-6 transform rounded-full bg-white dark:bg-slate-800 transition-transform ${
                      data.autoSaveEnabled ? "translate-x-7" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
              {data.autoSaveEnabled && (
                <div className="text-sm">
                  <span className="opacity-75">Active rules:</span>{" "}
                  {/* Every rule the server sends has a contribution actually
                      configured, so the count is the length. */}
                  <span className="font-semibold">
                    {data.autoSaveRules.length}
                  </span>
                </div>
              )}
            </div>

            {/* Monthly Auto-Savings */}
            <div className="bg-white dark:bg-slate-800/10 backdrop-blur-sm rounded-lg p-4">
              <div className="text-sm font-medium opacity-90 mb-2">
                Estimated Monthly Auto-Savings
              </div>
              <div className="text-4xl font-bold">
                {formatCurrency(data.totalAutoSavings)}
              </div>
              {/* This is the sum of the auto-save amounts the user configured,
                  normalised to a month. It was labelled "based on your
                  spending patterns", which described an analysis that never
                  ran. */}
              <div className="text-xs opacity-75 mt-2">
                Total of your active auto-save rules
              </div>
            </div>
          </div>

          {/* Auto-Save Rules */}
          {data.autoSaveEnabled && data.autoSaveRules.length > 0 && (
            <section aria-labelledby="goals-autosave-rules" className="mb-6">
              <h4
                id="goals-autosave-rules"
                className="text-sm font-semibold mb-3 opacity-90"
              >
                Active Auto-Save Rules
              </h4>
              <div className="space-y-2">
                {data.autoSaveRules
                  .slice(0, 3)
                  .map((rule) => (
                    <div
                      key={rule.id}
                      className="bg-white dark:bg-slate-800/10 backdrop-blur-sm rounded-lg p-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <div className="font-medium text-sm">{rule.name}</div>
                          <div className="text-xs opacity-75 mt-1">
                            Auto-save
                            {rule.linkedGoalName && ` → ${rule.linkedGoalName}`}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold">
                            {rule.monthlyAmount === null
                              ? "—"
                              : formatCurrency(rule.monthlyAmount)}
                          </div>
                          <div className="text-xs opacity-75">per month</div>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </section>
          )}

          {/* Goal Optimizations */}
          {data.optimizations.length > 0 && (
            <section aria-labelledby="goals-optimizations" className="mb-6">
              <h4
                id="goals-optimizations"
                className="text-sm font-semibold mb-3 opacity-90"
              >
                Goal Optimization Recommendations
              </h4>
              <div className="space-y-3">
                {data.optimizations.slice(0, 3).map((optimization) => (
                  <div
                    key={optimization.goalId}
                    className="bg-white dark:bg-slate-800 rounded-lg p-4 text-gray-900 dark:text-white"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <h5 className="font-semibold mb-2">
                          {optimization.goalName}
                        </h5>
                        <div className="grid grid-cols-2 gap-4 text-sm mb-2">
                          <div>
                            <span className="text-gray-500 dark:text-slate-400">
                              Contributing:
                            </span>{" "}
                            <span className="font-semibold">
                              {optimization.currentContribution === null
                                ? "nothing set up"
                                : `${formatCurrency(optimization.currentContribution)}/mo`}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-500 dark:text-slate-400">
                              To hit the target date:
                            </span>{" "}
                            <span className="font-semibold text-blue-600">
                              {optimization.requiredContribution === null
                                ? "no target date set"
                                : `${formatCurrency(optimization.requiredContribution)}/mo`}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-500 dark:text-slate-400">
                              At this rate:
                            </span>{" "}
                            <span className="font-semibold">
                              {optimization.projectedCompletion
                                ? formatDate(optimization.projectedCompletion)
                                : "not on track to complete"}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-500 dark:text-slate-400">
                              Target date:
                            </span>{" "}
                            <span className="font-semibold text-green-600">
                              {optimization.targetDate
                                ? formatDate(optimization.targetDate)
                                : "—"}
                            </span>
                          </div>
                        </div>
                        {/* Stated as the arithmetic it is. There is no
                            confidence figure, because a division does not come
                            with one. */}
                        {optimization.monthsBehind !== null &&
                          optimization.monthsBehind > 0 && (
                            <div className="text-sm text-amber-600 font-medium">
                              {`${optimization.monthsBehind} month${
                                optimization.monthsBehind === 1 ? "" : "s"
                              } late at the current contribution.`}
                            </div>
                          )}
                        {optimization.monthsBehind !== null &&
                          optimization.monthsBehind <= 0 && (
                            <div className="text-sm text-green-600 font-medium">
                              On track to reach the target on time.
                            </div>
                          )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Goals that will miss their date.
              This replaced an "Achievement Predictions" panel showing a
              probability per goal. A likelihood needs a model of income
              stability and follow-through that nothing here has; whether the
              configured contribution arrives before the chosen date is simply
              arithmetic, and that is what is shown. */}
          {data.behindSchedule.length > 0 && (
            <section aria-labelledby="goals-behind-schedule">
              <h4
                id="goals-behind-schedule"
                className="text-sm font-semibold mb-3 opacity-90"
              >
                Behind the target date
              </h4>
              <div className="space-y-2">
                {data.behindSchedule.slice(0, 3).map((goal) => (
                  <div
                    key={goal.goalId}
                    className="bg-white dark:bg-slate-800/10 backdrop-blur-sm rounded-lg p-3"
                  >
                    <div className="font-medium text-sm mb-1">
                      {goal.goalName}
                    </div>
                    <div className="text-xs opacity-75">
                      {behindSentence(
                        goal.monthsBehind,
                        goal.requiredContribution,
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Action Buttons */}
          <div className="mt-6 flex gap-3 justify-center">
            <a
              href="/financial/savings"
              className="inline-flex items-center gap-2 px-6 py-3 bg-white text-blue-600 rounded-lg font-semibold hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition-colors"
            >
              <span>Manage Auto-Save Rules</span>
              <span>→</span>
            </a>
            {/* Was `bg-white text-white hover:bg-white` — invisible, and
                clickable, which is worse than absent. */}
            <button
              onClick={fetchOptimizations}
              className="inline-flex items-center gap-2 px-6 py-3 bg-white/20 text-white rounded-lg font-semibold hover:bg-white/30 dark:bg-slate-800/30 transition-colors"
            >
              Refresh
            </button>
          </div>
        </>
      )}
    </div>
  );
}
