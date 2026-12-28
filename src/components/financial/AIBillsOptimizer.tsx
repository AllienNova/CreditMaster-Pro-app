"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { ACTION_CLASS, LoadError, LoadingPanel } from "./LoadStates";
import Link from "next/link";

/**
 * Mirrors what the server sends.
 *
 * The old shape carried `estimatedSavings`, `successProbability`,
 * `bestTimeToCall`, negotiation `tips`, `usageScore`, `lastUsed` and a
 * keep/downgrade/cancel `recommendation`. None of it came from anywhere: the
 * route returned a fixed object, so every user was told to phone their ISP
 * quoting "competitor pricing from Spectrum ($59.99/mo)" with an 85% chance
 * of success, and to cancel a streaming service last used "45 days ago".
 *
 * Those fields are gone rather than nulled. `null` here means a figure the
 * server could not compute for this user, and must never render as zero.
 */
interface BillMonthly {
  id: string;
  name: string;
  category: string;
  provider: string | null;
  amount: number;
  frequency: string | null;
  /** Null when the recorded frequency could not be read. */
  monthlyAmount: number | null;
  dueDay: number | null;
  isVariable: boolean;
}

interface CategoryTotal {
  category: string;
  monthlyAmount: number;
  billCount: number;
}

interface DueDateCluster {
  dayOfMonth: number;
  billCount: number;
  monthlyAmount: number;
  billNames: string[];
}

interface AmountIncrease {
  id: string;
  name: string;
  averageAmount: number;
  lastPaidAmount: number;
  increase: number;
  increasePercent: number;
}

interface NegotiationRecord {
  attempts: number;
  successes: number;
  successRate: number | null;
  totalMonthlySaved: number;
}

interface AIBillsData {
  bills: BillMonthly[];
  monthlyTotal: number;
  byCategory: CategoryTotal[];
  dueDateClusters: DueDateCluster[];
  amountIncreases: AmountIncrease[];
  variableBills: BillMonthly[];
  /** Null when the user has never recorded a negotiation. */
  negotiation: NegotiationRecord | null;
}

/**
 * 1st, 2nd, 3rd, 4th … for a day of the month.
 *
 * Exported so the 11th-to-13th exception can be tested directly rather than
 * by rendering the card once per day of the month.
 */
export function ordinal(day: number): string {
  const rem100 = day % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export default function AIBillsOptimizer() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<AIBillsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(true);
  /**
   * The route answers 503 with `degraded: true` when its own read failed.
   * The flag, not the status, is what distinguishes it from any other 5xx. Without
   * this a failed read renders as "$0 a month across 0 bills", which reads as
   * a user who has no bills.
   */
  const [degraded, setDegraded] = useState(false);

  const fetchOptimizations = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      const response = await fetch("/api/financial/bills/optimizations");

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
        throw new Error("Failed to fetch bill optimizations");
      }

      setDegraded(false);
      setData(result.data);
    } catch (error) {
      console.error("Error fetching bill optimizations:", {
        message: error instanceof Error ? error.message : String(error),
      });
      toast.error("Failed to load bill analysis", "Please try again later");
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    if (user) {
      void fetchOptimizations();
    }
  }, [user, fetchOptimizations]);

  const formatCurrency = (amount: number): string =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      // Cents only when there are cents: a bill normalised from a weekly
      // charge is rarely a whole number, and rounding it hides the real figure.
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);

  if (loading) return <LoadingPanel label="Loading your bill analysis" />;

  if (degraded) {
    return (
      <div className="bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg shadow-lg p-6">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
          Bill Analysis
        </h2>
        <p className="text-sm text-gray-600 dark:text-slate-300 mb-4">
          Your bills could not be loaded just now, so nothing here would be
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
      <LoadError message="Your bill analysis could not be loaded." onRetry={fetchOptimizations} />
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">Bill Analysis</h2>
          <p className="text-sm text-gray-600 dark:text-slate-300">
            What your recurring bills cost, and where they land in the month
          </p>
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {/* Monthly total — a sum, not a score. The old card showed an
                "Optimization Score" out of 100 that nothing computed. */}
            <div className="bg-gray-50 dark:bg-slate-900 rounded-lg p-4">
              <div className="text-sm font-medium text-gray-600 dark:text-slate-300 mb-2">
                Recurring bills, per month
              </div>
              <div className="text-4xl font-bold text-gray-900 dark:text-white">
                {formatCurrency(data.monthlyTotal)}
              </div>
              <div className="text-xs text-gray-600 dark:text-slate-300 mt-2">
                {`Across ${data.bills.length} active bill${
                  data.bills.length === 1 ? "" : "s"
                }, each normalised to a month.`}
              </div>
            </div>

            {/* The user's own negotiation record, or an honest absence. The
                old card promised "Total Monthly Savings" from bills nobody
                had and negotiations nobody had made. */}
            <div className="bg-gray-50 dark:bg-slate-900 rounded-lg p-4">
              <div className="text-sm font-medium text-gray-600 dark:text-slate-300 mb-2">
                Your negotiation record
              </div>
              {data.negotiation === null ? (
                <>
                  <div className="text-2xl font-bold text-gray-900 dark:text-white">No attempts yet</div>
                  <div className="text-xs text-gray-600 dark:text-slate-300 mt-2">
                    Once you record a negotiation, its outcome appears here.
                  </div>
                </>
              ) : (
                <>
                  <div className="text-4xl font-bold text-gray-900 dark:text-white">
                    {formatCurrency(data.negotiation.totalMonthlySaved)}
                  </div>
                  <div className="text-xs text-gray-600 dark:text-slate-300 mt-2">
                    {`Saved per month across ${data.negotiation.successes} successful attempt${
                      data.negotiation.successes === 1 ? "" : "s"
                    } of ${data.negotiation.attempts}.`}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Charged above its own average */}
          {data.amountIncreases.length > 0 && (
            <section aria-labelledby="bills-increases" className="mb-6">
              <h3
                id="bills-increases"
                className="text-sm font-semibold mb-3 text-gray-900 dark:text-white"
              >
                Charged more than usual
              </h3>
              <div className="space-y-2">
                {data.amountIncreases.slice(0, 4).map((bill) => (
                  <div
                    key={bill.id}
                    className="bg-gray-50 dark:bg-slate-900 rounded-lg p-3 text-gray-900 dark:text-white"
                  >
                    <div className="font-medium text-sm text-gray-900 dark:text-white mb-1">{bill.name}</div>
                    {/* Compared against the bill's own rolling average — not
                        against a market rate this system does not have. */}
                    <div className="text-xs text-gray-600 dark:text-slate-300">
                      {`Last charged ${formatCurrency(bill.lastPaidAmount)}, against an average of ${formatCurrency(
                        bill.averageAmount,
                      )}. Up ${formatCurrency(bill.increase)} (${bill.increasePercent}%).`}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Where bills bunch up */}
          {data.dueDateClusters.length > 0 && (
            <section aria-labelledby="bills-clusters" className="mb-6">
              <h3
                id="bills-clusters"
                className="text-sm font-semibold mb-3 text-gray-900 dark:text-white"
              >
                Days your bills land together
              </h3>
              <div className="space-y-2">
                {data.dueDateClusters.slice(0, 3).map((cluster) => (
                  <div
                    key={cluster.dayOfMonth}
                    className="bg-gray-50 dark:bg-slate-900 rounded-lg p-3"
                  >
                    <div className="font-medium text-sm text-gray-900 dark:text-white mb-1">
                      {`${formatCurrency(cluster.monthlyAmount)} due on the ${ordinal(
                        cluster.dayOfMonth,
                      )}`}
                    </div>
                    {/* No recommended date: nothing here knows when the user
                        is paid. The old card claimed to, and named a
                        "paycheck schedule (1st and 15th)" for everyone. */}
                    <div className="text-xs text-gray-600 dark:text-slate-300">
                      {`${cluster.billCount} bills: ${cluster.billNames.join(", ")}`}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Variable bills */}
          {data.variableBills.length > 0 && (
            <section aria-labelledby="bills-variable" className="mb-6">
              <h3
                id="bills-variable"
                className="text-sm font-semibold mb-3 text-gray-900 dark:text-white"
              >
                Bills that change month to month
              </h3>
              <div className="flex flex-wrap gap-2">
                {data.variableBills.slice(0, 6).map((bill) => (
                  <span
                    key={bill.id}
                    className="bg-gray-50 dark:bg-slate-900 rounded-full px-3 py-1 text-xs"
                  >
                    {bill.monthlyAmount === null
                      ? bill.name
                      : `${bill.name}, ${formatCurrency(bill.monthlyAmount)}/mo`}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* By category */}
          {data.byCategory.length > 0 && (
            <section aria-labelledby="bills-categories">
              <h3
                id="bills-categories"
                className="text-sm font-semibold mb-3 text-gray-900 dark:text-white"
              >
                Where the money goes
              </h3>
              <div className="space-y-2">
                {data.byCategory.slice(0, 5).map((row) => (
                  <div
                    key={row.category}
                    className="flex items-center justify-between bg-gray-50 dark:bg-slate-900 rounded-lg px-3 py-2"
                  >
                    <span className="text-sm capitalize">{row.category}</span>
                    <span className="text-sm font-semibold">
                      {`${formatCurrency(row.monthlyAmount)}/mo`}
                      <span className="text-gray-600 dark:text-slate-300 font-normal">
                        {` (${row.billCount})`}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {data.bills.length === 0 && (
            <div className="bg-gray-50 dark:bg-slate-900 rounded-lg p-4 text-sm">
              No recurring bills are recorded yet. Once bills are added or
              detected, their cost and timing appear here.
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-6 flex gap-3 justify-center">
            <Link
              href="/budgeting/bills"
              className={ACTION_CLASS}
            >
              Manage bills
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
