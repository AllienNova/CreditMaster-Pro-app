"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";

/** What GET /api/user/analytics answers; anything else is a failed load. */
const analyticsSchema = z.object({
  creditHistory: z.array(z.object({ date: z.string(), score: z.number() })),
  disputeStats: z.object({
    total: z.number(),
    resolved: z.number(),
    pending: z.number(),
    successRate: z.number(),
  }),
  scoreFactors: z.array(
    z.object({
      factor: z.string(),
      impact: z.number(),
      status: z.enum(["positive", "negative", "neutral"]),
    }),
  ),
  recommendations: z.array(z.string()),
  timeRange: z.string(),
});

type AnalyticsData = z.infer<typeof analyticsSchema>;

/** A load's result, bound to the range and the attempt it was for; null data: it failed. */
type Loaded = { range: string; attempt: number; data: AnalyticsData | null };

/** The figures for a range, or null when the route did not give them. */
async function loadAnalytics(
  range: string,
  signal: AbortSignal,
): Promise<AnalyticsData | null> {
  try {
    const response = await fetch(`/api/user/analytics?range=${range}`, { signal });
    if (!response.ok) return null;
    const answer = analyticsSchema.safeParse(await response.json());
    // Figures for another range are not this range's figures.
    return answer.success && answer.data.timeRange === range ? answer.data : null;
  } catch {
    return null;
  }
}

export default function UserAnalyticsPage() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [timeRange, setTimeRange] = useState("6m");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    void loadAnalytics(timeRange, request.signal).then((data) => {
      // A newer range, a retry or leaving the page replaced this request:
      // however it ended, it must not touch what was asked for since.
      if (request.signal.aborted) return;
      setLoaded({ range: timeRange, attempt, data });
    });
    return () => request.abort();
  }, [timeRange, attempt]);

  // What is drawn belongs to the range and the attempt now chosen, or the
  // page is loading: the render that changes them shows no figures of the
  // last, whenever its request ends. Nothing stands in for the user's
  // figures: the page shows only what the route returned, or says it could
  // not get them.
  const current = loaded?.range === timeRange && loaded.attempt === attempt ? loaded : null;
  const status = current === null ? "loading" : current.data ? "ready" : "failed";
  const data = current?.data ?? null;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      {/* Header */}
      <div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap justify-between items-center gap-4 pt-8">
            <div className="flex items-center space-x-4">
              <Link
                href="/dashboard"
                className="text-gray-600 hover:text-gray-900 dark:text-white dark:hover:text-white"
              >
                ← Back
              </Link>
              <h1 className="text-xl font-bold text-gray-900 dark:text-white">
                Credit Analytics
              </h1>
            </div>
            <select
              aria-label="Time period"
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 bg-white dark:bg-slate-800 text-gray-900 dark:text-white focus:ring-emerald-500"
            >
              <option value="3m">Last 3 months</option>
              <option value="6m">Last 6 months</option>
              <option value="1y">Last year</option>
            </select>
          </div>
        </div>
      </div>

      <div
        role="region"
        aria-label="Credit analytics results"
        aria-busy={status === "loading"}
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6"
      >
        {status === "loading" && (
          <div
            role="status"
            aria-label="Loading credit analytics"
            className="animate-pulse grid grid-cols-2 gap-6">
            {[...Array(4)].map((_, i) => (
              <div
                key={i}
                className="h-64 bg-gray-200 dark:bg-slate-700 rounded-lg"
              ></div>
            ))}
          </div>
        )}

        {status === "failed" && (
          <div
            role="alert"
            className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6 text-center"
          >
            <p className="text-gray-900 dark:text-white mb-4">
              We couldn&apos;t load your credit analytics.
            </p>
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 focus:ring-2 focus:ring-emerald-500"
            >
              Try again
            </button>
          </div>
        )}

        {data && (
          <>
            {/* Score Progress. The route blends the bureaus that reported in a
            month into one point, so a difference between two months can be
            a change of bureau rather than of score: no "points gained". */}
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
                Credit Score Progress
              </h2>
              <p className="text-sm text-gray-600 dark:text-slate-300 mb-4">
                Average of the bureau scores recorded each month
              </p>
              {data.creditHistory.length === 0 ? (
                <p role="status" className="text-gray-600 dark:text-slate-300">
                  No credit scores were recorded in this period.
                </p>
              ) : (
                <div className="h-48 flex items-end justify-between gap-2">
                  {data.creditHistory.map((item, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center">
                      <span className="text-sm font-medium text-gray-900 dark:text-white mb-1">
                        {item.score}
                      </span>
                      <div
                        className="w-full bg-emerald-600 rounded-t"
                        style={{
                          height: `${((item.score - 300) / 550) * 100}%`,
                        }}
                      ></div>
                      <span className="text-xs text-gray-500 dark:text-slate-400 mt-2">
                        {item.date}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Dispute Stats */}
              <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
                  Dispute Performance
                </h2>
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div className="text-center p-4 bg-blue-50 rounded-lg">
                    <p className="text-3xl font-bold text-blue-600">
                      {data.disputeStats.total}
                    </p>
                    <p className="text-sm text-gray-600 dark:text-slate-300">
                      Total Disputes
                    </p>
                  </div>
                  <div className="text-center p-4 bg-green-50 rounded-lg">
                    <p className="text-3xl font-bold text-green-600">
                      {data.disputeStats.resolved}
                    </p>
                    <p className="text-sm text-gray-600 dark:text-slate-300">
                      Resolved
                    </p>
                  </div>
                  <div className="text-center p-4 bg-yellow-50 rounded-lg">
                    <p className="text-3xl font-bold text-yellow-600">
                      {data.disputeStats.pending}
                    </p>
                    <p className="text-sm text-gray-600 dark:text-slate-300">
                      Pending
                    </p>
                  </div>
                  <div className="text-center p-4 bg-blue-50 rounded-lg">
                    <p className="text-3xl font-bold text-blue-600">
                      {data.disputeStats.successRate}%
                    </p>
                    <p className="text-sm text-gray-600 dark:text-slate-300">
                      Success Rate
                    </p>
                  </div>
                </div>
              </div>

              {/* Score Factors */}
              <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
                  Score Factors
                </h2>
                <div className="space-y-3">
                  {data.scoreFactors.map((factor, i) => (
                    <div key={i} className="flex items-center">
                      <span className="w-32 text-sm text-gray-600 dark:text-slate-300">
                        {factor.factor}
                      </span>
                      <div className="flex-1 h-4 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden mx-3">
                        <div
                          className={`h-full rounded-full ${
                            factor.status === "positive"
                              ? "bg-green-500"
                              : factor.status === "negative"
                                ? "bg-red-500"
                                : "bg-yellow-500"
                          }`}
                          style={{ width: `${factor.impact}%` }}
                        ></div>
                      </div>
                      <span className="w-10 text-right text-sm font-medium">
                        {factor.impact}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* The route's general tips, the same for everyone: not AI output. */}
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
                Credit-building tips
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.recommendations.map((rec, i) => (
                  <div
                    key={i}
                    className="flex items-start p-4 bg-gray-50 dark:bg-slate-700 rounded-lg"
                  >
                    <p className="text-sm text-gray-700 dark:text-slate-200">
                      {rec}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
