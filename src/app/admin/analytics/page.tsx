"use client";

import { useCallback, useEffect, useState } from "react";
import { ModelMonitoring } from "@/components/admin";

interface AnalyticsData {
  userGrowth: { date: string; count: number }[];
  revenueByMonth: { month: string; revenue: number }[];
  disputesByStatus: { status: string; count: number }[];
  subscriptionsByTier: { tier: string; count: number }[];
  topFeatures: { feature: string; usage: number }[];
}

interface Point {
  label: string;
  value: number;
}

interface Report {
  growth: Point[];
  revenue: Point[];
  disputes: Point[];
  tiers: Point[];
  features: Point[];
}

const CARD =
  "bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-6";

const formatCount = (value: number) => value.toLocaleString("en-US");
const formatUsd = (value: number) =>
  value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });

/** An all-zero series draws empty bars rather than dividing by zero. */
const shareOfLargest = (value: number, points: Point[]): string =>
  `${(value / Math.max(1, ...points.map((p) => p.value))) * 100}%`;

function Section({
  title,
  note,
  points,
  children,
}: {
  title: string;
  note?: string;
  points: Point[];
  children: React.ReactNode;
}) {
  const hasData = points.some((p) => p.value > 0);
  return (
    <section className={CARD}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
        {title}
      </h2>
      {note && (
        <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">{note}</p>
      )}
      <div className="mt-4">
        {hasData ? (
          children
        ) : (
          <p className="text-sm text-gray-600 dark:text-slate-300">
            Nothing recorded for this period.
          </p>
        )}
      </div>
    </section>
  );
}

function Columns({
  points,
  format,
}: {
  points: Point[];
  format: (value: number) => string;
}) {
  return (
    <ul className="flex gap-2">
      {points.map((point, index) => (
        <li key={index} className="flex min-w-0 flex-1 flex-col items-center">
          <span className="text-xs tabular-nums text-gray-900 dark:text-white">
            {format(point.value)}
          </span>
          <span className="mt-1 flex h-32 w-full items-end" aria-hidden="true">
            <span
              className="w-full rounded-t bg-emerald-500"
              style={{ height: shareOfLargest(point.value, points) }}
            />
          </span>
          <span className="mt-1 text-center text-xs text-gray-600 dark:text-slate-300">
            {point.label}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Rows({ points }: { points: Point[] }) {
  return (
    <ul className="space-y-3">
      {points.map((point) => (
        <li key={point.label} className="flex items-center gap-3 text-sm">
          <span className="w-28 capitalize text-gray-600 dark:text-slate-300">
            {point.label}
          </span>
          <span
            className="h-3 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-slate-700"
            aria-hidden="true"
          >
            <span
              className="block h-full rounded-full bg-emerald-500"
              style={{ width: shareOfLargest(point.value, points) }}
            />
          </span>
          <span className="w-12 text-right font-medium tabular-nums text-gray-900 dark:text-white">
            {formatCount(point.value)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ReportSections({ report }: { report: Report }) {
  const { growth, revenue, disputes, tiers, features } = report;
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Section title="New users" points={growth}>
        <Columns points={growth} format={formatCount} />
      </Section>
      <Section
        title="New subscription value"
        note="Monthly list price of active subscriptions, by the month they started. Not money received."
        points={revenue}
      >
        <Columns points={revenue} format={formatUsd} />
      </Section>
      <Section title="Disputes by status" note="All time." points={disputes}>
        <Rows points={disputes} />
      </Section>
      <Section title="Subscriptions by plan" note="All time." points={tiers}>
        <Rows points={tiers} />
      </Section>
      <Section
        title="Feature use"
        note="All time. Only disputes are counted today."
        points={features}
      >
        <Rows points={features} />
      </Section>
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState("30d");

  const load = useCallback(async () => {
    setReport(null);
    setFailed(false);
    try {
      const response = await fetch(`/api/admin/analytics?range=${range}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as AnalyticsData;
      setReport({
        growth: body.userGrowth.map((d) => ({ label: d.date, value: d.count })),
        revenue: body.revenueByMonth.map((d) => ({
          label: d.month,
          value: d.revenue,
        })),
        disputes: body.disputesByStatus.map((d) => ({
          label: d.status.replaceAll("_", " "),
          value: d.count,
        })),
        tiers: body.subscriptionsByTier.map((d) => ({
          label: d.tier.replaceAll("-", " "),
          value: d.count,
        })),
        features: body.topFeatures.map((d) => ({
          label: d.feature,
          value: d.usage,
        })),
      });
    } catch {
      setFailed(true);
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Analytics
        </h1>
        <select
          aria-label="Time range"
          value={range}
          onChange={(e) => setRange(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
        >
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="1y">Last year</option>
        </select>
      </div>

      {failed && (
        <div role="alert" className={CARD}>
          <p className="font-medium text-gray-900 dark:text-white">
            We could not load analytics.
          </p>
          <button
            onClick={() => void load()}
            className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Try again
          </button>
        </div>
      )}
      {!failed && !report && (
        <p role="status" className="text-gray-600 dark:text-slate-300">
          Loading analytics
        </p>
      )}
      {report && <ReportSections report={report} />}

      <ModelMonitoring />
    </div>
  );
}
