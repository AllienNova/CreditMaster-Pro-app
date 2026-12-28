/**
 * The reader's recorded bureau scores, history and alerts, from
 * GET /api/credit-monitoring. Dates arrive as JSON strings.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import type { CreditMonitoringDashboard as DashboardData } from "@/lib/credit-monitoring/credit-monitoring-service";
import {
  BODY_CLASS,
  EmptyPanel,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PANEL_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";
import { useAuth } from "@/hooks/useAuth";
import AICreditInsights from "./AICreditInsights";
import CreditAlertsList from "./CreditAlertsList";
import CreditScoreCard from "./CreditScoreCard";
import CreditScoreChart from "./CreditScoreChart";
import MonitoringSettings from "./MonitoringSettings";

const REFRESH_MS = 5 * 60 * 1000;
const BUREAUS = ["experian", "equifax", "transunion"] as const;

async function fetchDashboard(): Promise<DashboardData> {
  const response = await fetch("/api/credit-monitoring");
  if (!response.ok) throw new Error(`Status ${response.status}`);
  const body = (await response.json()) as { data?: DashboardData };
  if (!body.data) throw new Error("The response had no dashboard");
  return body.data;
}

function latestDate(
  history: DashboardData["history"],
  bureau: string,
): string | undefined {
  const times = (history.find((h) => h.bureau === bureau)?.scores ?? []).map(
    (s) => new Date(s.date).getTime(),
  );
  return times.length > 0
    ? new Date(Math.max(...times)).toLocaleDateString()
    : undefined;
}

const signed = (change: number): string =>
  change > 0 ? `up ${change}` : change < 0 ? `down ${-change}` : "no change";

function Scores({ dashboard }: { dashboard: DashboardData }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {BUREAUS.map((bureau) => (
          <CreditScoreCard
            key={bureau}
            bureau={bureau}
            score={dashboard.currentScores[bureau]}
            recordedOn={latestDate(dashboard.history, bureau)}
          />
        ))}
      </div>
      <div className={PANEL_CLASS}>
        <h3 className={SUBHEADING_CLASS}>Average across bureaus</h3>
        <p className="mt-2 text-4xl font-bold text-gray-900 dark:text-white">
          {dashboard.averageScore}
        </p>
        <p className={`mt-1 ${BODY_CLASS}`}>
          Last 30 days: {signed(dashboard.scoreChange30Days)}. Last 90 days:{" "}
          {signed(dashboard.scoreChange90Days)}.
        </p>
      </div>
      <div className={PANEL_CLASS}>
        <h3 className={`mb-4 ${SUBHEADING_CLASS}`}>Score history</h3>
        <CreditScoreChart history={dashboard.history} />
      </div>
    </>
  );
}

function RecentChanges({ changes }: { changes: DashboardData["recentChanges"] }) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Recent changes</h2>
      <ul className="mt-3 divide-y divide-gray-200 dark:divide-slate-700">
        {changes.map((change, index) => (
          <li key={index} className="py-3">
            <p className="font-medium text-gray-900 dark:text-white">
              {change.type}
            </p>
            <p className={BODY_CLASS}>{change.description}</p>
            <p className={`capitalize ${BODY_CLASS}`}>
              {change.bureau}, {new Date(change.date).toLocaleDateString()}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CreditMonitoringDashboard() {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const load = useCallback(async () => {
    try {
      setDashboard(await fetchDashboard());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    void load();
    const interval = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(interval);
  }, [userId, load]);

  if (!authLoading && !userId) {
    return (
      <EmptyPanel
        title="Sign in to see your scores"
        actions={[{ href: "/auth/login", label: "Sign in" }]}
      >
        Your scores and alerts are only shown to you.
      </EmptyPanel>
    );
  }
  if (failed) {
    return (
      <ErrorPanel message="We could not load your credit scores." onRetry={load} />
    );
  }
  if (!dashboard) return <LoadingPanel label="Loading your credit scores..." />;

  const hasScore = BUREAUS.some((bureau) => dashboard.currentScores[bureau]);
  const unread = dashboard.alerts.filter((alert) => !alert.read).length;

  return (
    <div className="space-y-6">
      {hasScore ? (
        <section className="space-y-6">
          <h2 className={HEADING_CLASS}>Your credit scores</h2>
          <Scores dashboard={dashboard} />
        </section>
      ) : (
        <EmptyPanel
          title="No credit scores yet"
          actions={[{ href: "/credit-reports", label: "Go to credit reports" }]}
        >
          When a bureau score is on your account, it will show here with its
          history.
        </EmptyPanel>
      )}

      <AICreditInsights />

      <section className={PANEL_CLASS}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className={HEADING_CLASS}>Alerts</h2>
          <div className="flex items-center gap-3">
            <span className={BODY_CLASS}>{unread} unread</span>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className={SECONDARY_BUTTON_CLASS}
            >
              Alert settings
            </button>
          </div>
        </div>
        <CreditAlertsList alerts={dashboard.alerts} onRefresh={load} />
      </section>

      {dashboard.recentChanges.length > 0 && (
        <RecentChanges changes={dashboard.recentChanges} />
      )}

      {showSettings && (
        <MonitoringSettings
          onClose={() => setShowSettings(false)}
          onSave={() => {
            setShowSettings(false);
            void load();
          }}
        />
      )}
    </div>
  );
}
