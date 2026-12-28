"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { ACTION_CLASS, LoadError, LoadingPanel } from "./LoadStates";
import { toCalendarDate } from "./calendarDate";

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
        "Failed to load your goals",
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
      required === null ? "" : `. ${formatCurrency(required)}/mo would reach it on time`;
    if (monthsBehind === null) {
      return `Nothing is being contributed${remedy}.`;
    }
    return `${monthsBehind} month${
      monthsBehind === 1 ? "" : "s"
    } late at the current contribution${remedy}.`;
  };

  const formatDate = (dateString: string): string => {
    return toCalendarDate(dateString).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    });
  };

  if (loading) return <LoadingPanel label="Loading your goals" />;

  if (degraded) {
    return (
      <div className="bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg shadow-lg p-6">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
          Goal progress check
        </h2>
        <p className="text-sm text-gray-600 dark:text-slate-300 mb-4">
          Your goals could not be loaded just now, so nothing here would be
          accurate. This is not a reading of your account.
        </p>
        <button
          onClick={fetchOptimizations}
          className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-semibold hover:bg-emerald-700 transition-colors text-sm"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <LoadError message="Your goals could not be loaded." onRetry={fetchOptimizations} />
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">Goal progress check</h2>
            <p className="text-sm text-gray-600 dark:text-slate-300">
              What you set aside, and whether it reaches each goal on time
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors text-sm font-medium"
        >
          {expanded ? "Collapse" : "Expand"}
        </button>
      </div>

      {expanded && (
        <>
          {/* Auto-Save Toggle & Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {/* A status, not a switch: no endpoint turns auto-save on for
                every goal at once, and nothing moves the money by itself. */}
            <div className="bg-gray-50 dark:bg-slate-900 rounded-lg p-4">
              <div className="text-sm font-medium text-gray-600 dark:text-slate-300 mb-2">
                Auto-save rules
              </div>
              <div className="text-4xl font-bold text-gray-900 dark:text-white">
                {data.autoSaveEnabled ? data.autoSaveRules.length : "None set"}
              </div>
            </div>

            {/* Monthly Auto-Savings */}
            <div className="bg-gray-50 dark:bg-slate-900 rounded-lg p-4">
              <div className="text-sm font-medium text-gray-600 dark:text-slate-300 mb-2">
                Planned per month
              </div>
              <div className="text-4xl font-bold text-gray-900 dark:text-white">
                {formatCurrency(data.totalAutoSavings)}
              </div>
              {/* This is the sum of the auto-save amounts the user configured,
                  normalised to a month. It was labelled "based on your
                  spending patterns", which described an analysis that never
                  ran. */}
              <div className="text-xs text-gray-600 dark:text-slate-300 mt-2">
                Total of the amounts you set in your rules
              </div>
            </div>
          </div>

          {/* Auto-Save Rules */}
          {data.autoSaveEnabled && data.autoSaveRules.length > 0 && (
            <section aria-labelledby="goals-autosave-rules" className="mb-6">
              <h3
                id="goals-autosave-rules"
                className="text-sm font-semibold mb-3 text-gray-900 dark:text-white"
              >
                Your auto-save rules
              </h3>
              <div className="space-y-2">
                {data.autoSaveRules
                  .slice(0, 3)
                  .map((rule) => (
                    <div
                      key={rule.id}
                      className="bg-gray-50 dark:bg-slate-900 rounded-lg p-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <div className="font-medium text-sm text-gray-900 dark:text-white">{rule.name}</div>
                          <div className="text-xs text-gray-600 dark:text-slate-300 mt-1">
                            Auto-save
                            {rule.linkedGoalName && ` → ${rule.linkedGoalName}`}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold">
                            {rule.monthlyAmount === null
                              ? "Not set"
                              : formatCurrency(rule.monthlyAmount)}
                          </div>
                          <div className="text-xs text-gray-600 dark:text-slate-300">per month</div>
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
              <h3
                id="goals-optimizations"
                className="text-sm font-semibold mb-3 text-gray-900 dark:text-white"
              >
                What each goal needs
              </h3>
              <div className="space-y-3">
                {data.optimizations.slice(0, 3).map((optimization) => (
                  <div
                    key={optimization.goalId}
                    className="bg-gray-50 dark:bg-slate-900 rounded-lg p-4 text-gray-900 dark:text-white"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <h4 className="font-semibold mb-2">
                          {optimization.goalName}
                        </h4>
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
                                : "Not set"}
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
              <h3
                id="goals-behind-schedule"
                className="text-sm font-semibold mb-3 text-gray-900 dark:text-white"
              >
                Behind the target date
              </h3>
              <div className="space-y-2">
                {data.behindSchedule.slice(0, 3).map((goal) => (
                  <div
                    key={goal.goalId}
                    className="bg-gray-50 dark:bg-slate-900 rounded-lg p-3"
                  >
                    <div className="font-medium text-sm text-gray-900 dark:text-white mb-1">
                      {goal.goalName}
                    </div>
                    <div className="text-xs text-gray-600 dark:text-slate-300">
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
            <Link
              href="/financial/savings"
              className={ACTION_CLASS}
            >
              View savings
            </Link>
            <button
              onClick={fetchOptimizations}
              className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg font-semibold transition-colors"
            >
              Refresh
            </button>
          </div>
        </>
      )}
    </div>
  );
}
