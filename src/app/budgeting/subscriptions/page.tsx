"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CreditCard,
  Search,
  AlertTriangle,
  Lightbulb,
  RefreshCw,
  Calendar,
  DollarSign,
  BarChart3,
  X,
} from "lucide-react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type {
  RecurringCharge,
  SubscriptionRecommendation,
} from "@/lib/financial/types/savings.types";

interface Subscription {
  id: string;
  name: string;
  merchantName: string;
  amount: number;
  frequency: "weekly" | "biweekly" | "monthly" | "quarterly" | "annually";
  category: string;
  status: "active" | "paused" | "cancelled";
  nextBillingDate: Date;
  logoUrl?: string;
}

interface SubscriptionInsight {
  id: string;
  title: string;
  description: string;
  /** Monthly cost of the subscription itself; null unless the suggestion is to cancel. */
  monthlyCost: number | null;
  priority: "low" | "medium" | "high";
}

interface DetectedSubscription {
  merchantName: string;
  amount: number;
  frequency: string;
  chargeCount: number;
  category: string;
}

/**
 * Shape of GET /api/financial/savings/subscriptions
 * (withPermission("financial:read"), Bearer-authenticated). Verified against
 * `src/app/api/financial/savings/subscriptions/route.ts` — the route returns
 * `{ success, data: { recurringCharges, subscriptions, recommendations,
 * summary } }`. All three arrays are auto-detected from the user's transaction
 * history by `SavingsOptimizer`; there is no user-managed subscription table.
 * Fields are declared optional here purely as defensive parsing (the route
 * always includes them on success).
 */
interface SubscriptionsApiResponse {
  success?: boolean;
  data?: {
    recurringCharges?: RecurringCharge[];
    subscriptions?: RecurringCharge[];
    recommendations?: SubscriptionRecommendation[];
  };
}

/** Recommendation action → human-readable insight title verb. */
const RECOMMENDATION_ACTION_LABEL: Record<
  SubscriptionRecommendation["type"],
  string
> = {
  cancel: "Cancel",
  downgrade: "Downgrade",
  consolidate: "Consolidate",
  negotiate: "Negotiate",
};

/** Recommendation importance → the page's insight priority. */
const IMPORTANCE_PRIORITY: Record<
  SubscriptionRecommendation["importance"],
  SubscriptionInsight["priority"]
> = {
  unnecessary: "high",
  optional: "medium",
  useful: "low",
  essential: "low",
};

/**
 * Per-frequency multiplier that normalizes a charge to its monthly-equivalent
 * amount. Mirrors the factors the API route uses to compute
 * `summary.totalMonthlySubscriptionSpending`, so the client total matches the
 * server total (weekly ×4.33, biweekly ×2.17, quarterly ÷3, annually ÷12).
 */
const MONTHLY_EQUIVALENT_FACTOR: Record<Subscription["frequency"], number> = {
  weekly: 4.33,
  biweekly: 2.17,
  monthly: 1,
  quarterly: 1 / 3,
  annually: 1 / 12,
};

/**
 * Map a detected recurring charge to the page's Subscription shape. Field
 * provenance (verified against `savings.types.ts` `RecurringCharge`):
 * - `name`/`merchantName` ← `merchantName` (detection keys on a single merchant).
 * - `frequency`/`amount`/`category` map 1:1.
 * - `nextBillingDate` ← `new Date(nextExpectedAt ?? lastChargeAt)` (dates arrive
 *   as ISO strings over JSON; `nextExpectedAt` is optional, `lastChargeAt` is
 *   always present as the fallback).
 * - `status`: `RecurringCharge` carries no lifecycle status. Every charge here
 *   is, by construction, an active recurring charge (it has recent transactions
 *   and a computed next-expected date), so `"active"` is entailed, not
 *   fabricated. The API exposes no paused/cancelled state on this path.
 * - There is NO autopay signal in the API, so the page renders no autopay badge
 *   (the former hardcoded `autopay` field was removed rather than faked).
 */
function mapRecurringChargeToSubscription(rc: RecurringCharge): Subscription {
  return {
    id: rc.id,
    name: rc.merchantName,
    merchantName: rc.merchantName,
    amount: rc.amount,
    frequency: rc.frequency,
    category: rc.category,
    status: "active",
    nextBillingDate: new Date(rc.nextExpectedAt ?? rc.lastChargeAt),
  };
}

/**
 * Map a recommendation to a "Suggestions" card. Title is composed from the
 * action verb + merchant (e.g. "Cancel Netflix"); `description` ← `reason`;
 * priority ← `importance`.
 *
 * Only a cancellation carries an amount: cancelling saves what the user
 * already pays. For the other types the server multiplies the price by an
 * assumed 30%, which is not the user's figure, so none is shown.
 */
function mapRecommendationToInsight(
  rec: SubscriptionRecommendation,
): SubscriptionInsight {
  return {
    id: rec.id,
    title: `${RECOMMENDATION_ACTION_LABEL[rec.type]} ${rec.merchantName}`,
    description: rec.reason,
    monthlyCost: rec.type === "cancel" ? rec.potentialMonthlySavings : null,
    priority: IMPORTANCE_PRIORITY[rec.importance],
  };
}

/**
 * Map a detected recurring charge to the "Detected Subscriptions" modal row.
 * `chargeCount` ← `transactionCount`; all other fields map 1:1. The modal shows
 * the full detection result (every recurring charge found in transaction
 * history), which is exactly what a "detect subscriptions" scan surfaces.
 */
function mapRecurringChargeToDetected(
  rc: RecurringCharge,
): DetectedSubscription {
  return {
    merchantName: rc.merchantName,
    amount: rc.amount,
    frequency: rc.frequency,
    chargeCount: rc.transactionCount,
    category: rc.category,
  };
}

interface SubscriptionsView {
  subscriptions: Subscription[];
  insights: SubscriptionInsight[];
  detected: DetectedSubscription[];
}

/**
 * Session-guarded fetch of the subscription audit. Returns `null` when the user
 * is not signed in (so the caller can render an honest sign-in prompt), throws
 * on a non-ok response or network failure (no mock fallback).
 */
async function fetchSubscriptionsView(): Promise<SubscriptionsView | null> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    return null;
  }

  const res = await fetch("/api/financial/savings/subscriptions", {
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to load subscriptions (${res.status})`);
  }

  const body = (await res.json()) as SubscriptionsApiResponse;
  const data = body.data;

  return {
    subscriptions: (data?.subscriptions ?? []).map(
      mapRecurringChargeToSubscription,
    ),
    insights: (data?.recommendations ?? []).map(mapRecommendationToInsight),
    detected: (data?.recurringCharges ?? []).map(mapRecurringChargeToDetected),
  };
}

export default function SubscriptionTrackerPage() {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [insights, setInsights] = useState<SubscriptionInsight[]>([]);
  const [detectedSubs, setDetectedSubs] = useState<DetectedSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [showDetectedModal, setShowDetectedModal] = useState(false);
  const [isScanning, setIsScanning] = useState(false);

  const loadSubscriptions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const view = await fetchSubscriptionsView();
      if (!view) {
        setSubscriptions([]);
        setInsights([]);
        setDetectedSubs([]);
        setError("Sign in to view your subscriptions.");
        return;
      }
      setSubscriptions(view.subscriptions);
      setInsights(view.insights);
      setDetectedSubs(view.detected);
    } catch (err) {
      setSubscriptions([]);
      setInsights([]);
      setDetectedSubs([]);
      setError(
        err instanceof Error ? err.message : "Failed to load subscriptions.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubscriptions();
  }, [loadSubscriptions]);

  const filteredSubscriptions = subscriptions.filter((sub) => {
    const matchesSearch = sub.name
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
    const matchesCategory =
      selectedCategory === "all" || sub.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const totalMonthly = subscriptions
    .filter((s) => s.status === "active")
    .reduce(
      (sum, s) => sum + s.amount * MONTHLY_EQUIVALENT_FACTOR[s.frequency],
      0,
    );

  const totalAnnual = totalMonthly * 12;
  const costToReview = insights.reduce(
    (sum, i) => sum + (i.monthlyCost ?? 0),
    0,
  );

  const categories = ["all", ...new Set(subscriptions.map((s) => s.category))];

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  const getCategoryLabel = (category: string) => {
    const labels: Record<string, string> = {
      all: "All",
      streaming: "Streaming",
      music: "Music",
      fitness: "Fitness",
      cloud_storage: "Cloud Storage",
      software: "Software",
      entertainment: "Entertainment",
      health: "Health",
      insurance: "Insurance",
      professional: "Professional",
      other: "Other",
    };
    return labels[category] || category;
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "high":
        return "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300";
      case "medium":
        return "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300";
      case "low":
        return "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300";
      default:
        return "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200";
    }
  };

  const scanForSubscriptions = async () => {
    setIsScanning(true);
    try {
      const view = await fetchSubscriptionsView();
      if (!view) {
        setError("Sign in to scan for subscriptions.");
        return;
      }
      setSubscriptions(view.subscriptions);
      setInsights(view.insights);
      setDetectedSubs(view.detected);
      setShowDetectedModal(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to scan for subscriptions.",
      );
    } finally {
      setIsScanning(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mx-auto mb-4" />
          <p role="status" className="text-gray-600 dark:text-slate-400">
            Loading your subscriptions...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-8 max-w-md w-full text-center">
          <div className="p-3 bg-red-100 dark:bg-red-900/30 rounded-full w-fit mx-auto mb-4">
            <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
          </div>
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
            Couldn&apos;t load your subscriptions
          </h1>
          <p role="alert" className="text-gray-600 dark:text-slate-400 mb-6">
            {error}
          </p>
          <button
            onClick={loadSubscriptions}
            className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700 transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                <CreditCard className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
                Subscription Tracker
              </h1>
            </div>
            <p className="text-gray-600 dark:text-slate-400">
              Recurring charges found in your transactions
            </p>
          </div>

          <div className="flex items-center gap-3 mt-4 sm:mt-0">
            <button
              onClick={scanForSubscriptions}
              disabled={isScanning}
              className="flex items-center gap-2 px-4 py-2 border border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400 rounded-lg font-medium hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors disabled:opacity-50"
            >
              {isScanning ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  Detect Subscriptions
                </>
              )}
            </button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <div className="shrink-0 p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                <DollarSign className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Monthly Spend
                </p>
                <p className="text-xl font-bold text-gray-900 dark:text-white">
                  {formatCurrency(totalMonthly)}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <div className="shrink-0 p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                <Calendar className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Annual Spend
                </p>
                <p className="text-xl font-bold text-gray-900 dark:text-white">
                  {formatCurrency(totalAnnual)}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <div className="shrink-0 p-2 bg-green-100 dark:bg-green-900 rounded-lg">
                <BarChart3 className="w-5 h-5 text-green-600 dark:text-green-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Active Subscriptions
                </p>
                <p className="text-xl font-bold text-gray-900 dark:text-white">
                  {subscriptions.filter((s) => s.status === "active").length}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <div className="shrink-0 p-2 bg-amber-100 dark:bg-amber-900 rounded-lg">
                <Lightbulb className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Suggested to cancel
                </p>
                <p className="text-xl font-bold text-amber-600">
                  {formatCurrency(costToReview)}/mo
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Subscriptions List */}
          <div className="lg:col-span-2 space-y-6">
            {/* Search & Filter */}
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search subscriptions..."
                    className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                    aria-label="Search subscriptions"
                  />
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      aria-pressed={selectedCategory === cat}
                      className={`px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${selectedCategory === cat ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-600 dark:text-slate-400 hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"}`}
                    >
                      {getCategoryLabel(cat)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Subscription Cards */}
            {subscriptions.length === 0 ? (
              <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-12 text-center">
                <div className="p-3 bg-blue-100 dark:bg-blue-900/30 rounded-full w-fit mx-auto mb-4">
                  <CreditCard className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                  No subscriptions detected
                </h2>
                <p className="text-gray-600 dark:text-slate-400">
                  We didn&apos;t find any recurring subscriptions in your recent
                  transactions. Connect more accounts or check back after your
                  next billing cycle.
                </p>
                <Link
                  href="/financial/accounts"
                  className="mt-6 inline-flex rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700"
                >
                  Connect an account
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSubscriptions.map((sub) => (
                  <motion.div
                    key={sub.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-gray-100 dark:bg-slate-700 rounded-xl flex items-center justify-center">
                          <CreditCard className="w-6 h-6 text-gray-500 dark:text-slate-400" />
                        </div>
                        <div>
                          <h2 className="font-semibold text-gray-900 dark:text-white">
                            {sub.name}
                          </h2>
                          <p className="text-sm text-gray-500 dark:text-slate-400">
                            Next charge expected:{" "}
                            {sub.nextBillingDate.toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold text-gray-900 dark:text-white">
                          {formatCurrency(sub.amount)}
                        </p>
                        <p className="text-sm text-gray-500 dark:text-slate-400">
                          /{sub.frequency}
                        </p>
                      </div>
                    </div>

                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* Sidebar - Insights */}
          <div className="space-y-6">
            {/* Suggestions */}
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-4">
              <div className="flex items-center gap-2 mb-4">
                <Lightbulb className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h2 className="font-semibold text-gray-900 dark:text-white">
                  Suggestions
                </h2>
              </div>

              <div className="space-y-3">
                {insights.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-slate-400">
                    No savings opportunities found in your recent transactions.
                  </p>
                ) : (
                  insights.map((insight) => (
                    <div
                      key={insight.id}
                      className="p-3 bg-gray-50 dark:bg-slate-700/50 rounded-lg"
                    >
                      <div className="flex items-start justify-between mb-2">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium ${getPriorityColor(insight.priority)}`}
                        >
                          {insight.priority}
                        </span>
                        {insight.monthlyCost !== null && (
                          <span className="text-sm font-semibold text-gray-900 dark:text-white">
                            Costs {formatCurrency(insight.monthlyCost)}/mo
                          </span>
                        )}
                      </div>
                      <h3 className="font-medium text-gray-900 dark:text-white text-sm">
                        {insight.title}
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                        {insight.description}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Next steps */}
            <nav
              aria-label="Related pages"
              className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-4 space-y-2"
            >
              <Link
                href="/subscriptions"
                className="block rounded-lg p-3 hover:bg-gray-50 dark:hover:bg-slate-700"
              >
                <span className="block text-sm font-medium text-gray-900 dark:text-white">
                  Cancel a subscription
                </span>
                <span className="block text-xs text-gray-500 dark:text-slate-400">
                  Steps and contact details
                </span>
              </Link>
              <Link
                href="/budgeting/bills"
                className="block rounded-lg p-3 hover:bg-gray-50 dark:hover:bg-slate-700"
              >
                <span className="block text-sm font-medium text-gray-900 dark:text-white">
                  Bill calendar
                </span>
                <span className="block text-xs text-gray-500 dark:text-slate-400">
                  See bills by due date
                </span>
              </Link>
            </nav>
          </div>
        </div>
      </div>

      {/* Detected Subscriptions Modal */}
      <AnimatePresence>
        {showDetectedModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
            onClick={() => setShowDetectedModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="detected-title"
              className="bg-white dark:bg-slate-800 rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h2
                  id="detected-title"
                  className="text-xl font-semibold text-gray-900 dark:text-white"
                >
                  Detected Subscriptions
                </h2>
                <button
                  onClick={() => setShowDetectedModal(false)}
                  className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
                  aria-label="Close modal"
                >
                  <X className="w-5 h-5 text-gray-500 dark:text-slate-400" />
                </button>
              </div>

              {detectedSubs.length === 0 ? (
                <p className="text-gray-600 dark:text-slate-400 mb-6">
                  We didn&apos;t detect any recurring charges in your transaction
                  history yet.
                </p>
              ) : (
                <>
                  <p className="text-gray-600 dark:text-slate-400 mb-4">
                    We found {detectedSubs.length} recurring charge
                    {detectedSubs.length === 1 ? "" : "s"} in your transaction
                    history:
                  </p>

                  <div className="space-y-3 mb-6">
                    {detectedSubs.map((sub, index) => (
                      <div
                        key={index}
                        className="flex items-center justify-between p-4 bg-gray-50 dark:bg-slate-700/50 rounded-lg"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900 rounded-lg flex items-center justify-center">
                            <CreditCard className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                          </div>
                          <div>
                            <h3 className="font-medium text-gray-900 dark:text-white">
                              {sub.merchantName}
                            </h3>
                            <p className="text-sm text-gray-500 dark:text-slate-400">
                              {sub.chargeCount} charges found
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-gray-900 dark:text-white">
                            {formatCurrency(sub.amount)}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-slate-400">
                            /{sub.frequency}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div>
                <button
                  onClick={() => setShowDetectedModal(false)}
                  className="w-full py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg font-medium hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
