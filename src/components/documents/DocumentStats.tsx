"use client";

import { useState, useEffect, useCallback } from "react";
import { DocumentType } from "@/lib/documents/document-service";
import { useAuth } from "@/hooks/useAuth";
import { Icon } from "@/components/ui/Icon";

interface DocumentStatsType {
  total: number;
  byType: Record<DocumentType, number>;
  totalSize: number;
}

export default function DocumentStats() {
  const { user, loading: authLoading } = useAuth();
  const [stats, setStats] = useState<DocumentStatsType | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    if (!user) return;

    try {
      const response = await fetch(`/api/documents`);
      if (!response.ok) throw new Error("load failed");
      const data = await response.json();
      setStats(data.stats ?? null);
    } catch {
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (user) void fetchStats();
    else setLoading(false);
  }, [authLoading, user, fetchStats]);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading document totals"
        className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8 animate-pulse"
      >
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
          >
            <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-1/2 mb-4"></div>
            <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-3/4"></div>
          </div>
        ))}
      </div>
    );
  }

  if (!user) return null;

  if (!stats) {
    return (
      <p role="alert" className="mb-8 text-sm text-gray-900 dark:text-white">
        We could not load your document totals.
      </p>
    );
  }

  const statCards = [
    {
      label: "Total Documents",
      value: stats.total,
      icon: "document-text",
      color: "bg-blue-50 text-blue-700",
    },
    {
      label: "Credit Reports",
      value: stats.byType.credit_report || 0,
      icon: "document-chart",
      color: "bg-green-50 text-green-700",
    },
    {
      label: "Dispute Letters",
      value: stats.byType.dispute_letter || 0,
      icon: "envelope",
      color: "bg-blue-50 text-blue-700",
    },
    {
      label: "Total Storage",
      value: formatFileSize(stats.totalSize),
      icon: "document",
      color: "bg-orange-50 text-orange-700",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6 mb-8">
      {statCards.map((card, index) => (
        <div
          key={index}
          className="bg-white dark:bg-slate-800 rounded-lg shadow p-4 md:p-6"
        >
          <div className="flex items-start justify-between gap-2 mb-4">
            <span className="text-sm font-medium text-gray-600 dark:text-slate-300">
              {card.label}
            </span>
            <span className={`${card.color} flex shrink-0 rounded-lg p-2`}>
              <Icon name={card.icon} className="w-6 h-6" />
            </span>
          </div>
          <div className="text-3xl font-bold text-gray-900 dark:text-white">
            {card.value}
          </div>
        </div>
      ))}
    </div>
  );
}
