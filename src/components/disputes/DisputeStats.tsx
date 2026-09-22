"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Icon } from "@/components/ui/Icon";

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

  const fetchStats = useCallback(async () => {
    if (!user) return;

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
    } catch (_error) {
      // Error logged
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      void fetchStats();
    }
  }, [authLoading, user, fetchStats]);

  if (loading || !stats) {
    return null; // Skeleton is shown by parent
  }

  const statCards = [
    {
      label: "Total Disputes",
      value: stats.total,
      icon: "document-text",
      color: "bg-blue-50 text-blue-700",
    },
    {
      label: "Active Disputes",
      value: stats.active,
      icon: "clock",
      color: "bg-yellow-50 text-yellow-700",
    },
    {
      label: "Resolved",
      value: stats.resolved,
      icon: "check",
      color: "bg-green-50 text-green-700",
    },
    {
      label: "Success Rate",
      value: `${Math.round(stats.successRate)}%`,
      icon: "chart-bar",
      color: "bg-blue-50 text-blue-700",
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
      {statCards.map((stat, index) => (
        <div key={index} className={`rounded-lg shadow p-6 ${stat.color}`}>
          <div className="flex items-center justify-between mb-2">
            <Icon name={stat.icon} className="text-2xl inline-block" />
            <span className="text-3xl font-bold">{stat.value}</span>
          </div>
          <p className="text-sm font-medium opacity-80">{stat.label}</p>
        </div>
      ))}
    </div>
  );
}
