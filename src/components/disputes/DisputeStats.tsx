"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { ErrorPanel } from "@/components/credit/ScreenParts";

/**
 * What `GET /api/disputes/stats` actually sends.
 *
 * Deliberately NOT `DisputeStats` from dispute-service: the route renames
 * `averageResolutionDays` to `avgResolutionDays` on the way out, so borrowing
 * the service type would assert a field the response does not carry.
 */
interface DisputeStatsPayload {
  total: number;
  active: number;
  resolved: number;
  successRate: number;
  avgResolutionDays: number;
}

export default function DisputeStats() {
  const { user, loading: authLoading } = useAuth();
  const [stats, setStats] = useState<DisputeStatsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const fetchStats = useCallback(async () => {
    if (!user) return;

    setFailed(false);
    try {
      // This asked `/api/disputes` — the paginated LIST — for `.stats`, a key
      // it has never returned. `stats` stayed null, and the guard below renders
      // null when it is, so the entire stats row was silently absent from the
      // disputes page. The stats route it should have been calling was already
      // here.
      const response = await fetch("/api/disputes/stats");

      if (!response.ok) {
        throw new Error("Failed to fetch stats");
      }

      const body = (await response.json()) as {
        data?: DisputeStatsPayload;
      } | null;
      setStats(body?.data ?? null);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      void fetchStats();
    }
  }, [authLoading, user, fetchStats]);

  if (loading) return null; // The page shows a skeleton first.
  if (failed || !stats) {
    return (
      <div className="mb-8">
        <ErrorPanel
          message="Your dispute summary could not be loaded."
          onRetry={() => void fetchStats()}
        />
      </div>
    );
  }

  const rows = [
    { label: "Disputes", value: stats.total },
    { label: "With a bureau now", value: stats.active },
    { label: "Resolved", value: stats.resolved },
    {
      label: "Resolved in your favor",
      value:
        stats.resolved > 0 ? `${Math.round(stats.successRate)}%` : "None yet",
    },
  ];

  return (
    <dl className="mb-8 grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl border border-gray-200 bg-white p-6 md:grid-cols-4 dark:border-slate-700 dark:bg-slate-800">
      {rows.map((row) => (
        <div key={row.label}>
          <dt className="text-sm text-gray-600 dark:text-slate-300">
            {row.label}
          </dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
