"use client";

/**
 * Net worth from linked accounts, and its history from the daily snapshots in
 * net_worth_history. Anything the person has not linked is not counted, and the
 * screen says so.
 */

import Link from "next/link";
import AreaChartComponent from "@/components/charts/AreaChart";
import type { FinancialDashboard } from "@/lib/financial/financial-service";
import { AccountRows, StatTile } from "./AccountRows";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

interface TrendPoint {
  date: string;
  value: number;
}

interface AggregatedTrends {
  data?: { trends?: { netWorthTrend?: { values?: TrendPoint[] } } };
}

type NetWorthSummary = Pick<
  FinancialDashboard,
  "netWorth" | "totalAssets" | "totalLiabilities" | "accounts"
>;

const MIN_TREND_POINTS = 2;

const loadSummary = async (): Promise<NetWorthSummary> =>
  (await fetchJson<{ data: NetWorthSummary }>("/api/financial/dashboard")).data;

const loadTrend = async (): Promise<TrendPoint[]> => {
  const result = await fetchJson<AggregatedTrends>(
    "/api/financial/aggregated?trends=true&dateRange=1y",
  );
  return result.data?.trends?.netWorthTrend?.values ?? [];
};

function toChartPoint({ date, value }: TrendPoint) {
  const label = new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return { label, netWorth: value };
}

function NetWorthHistory() {
  const { data, loading, failed, reload } = useLoad(loadTrend);

  if (loading) return <LoadingPanel label="Loading net worth history" />;
  if (failed || !data) {
    return (
      <LoadError
        message="We could not load your net worth history."
        onRetry={() => void reload()}
      />
    );
  }

  return (
    <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        History
      </h2>
      {data.length < MIN_TREND_POINTS ? (
        <p className="text-gray-600 dark:text-slate-300">
          No history yet. We record your net worth daily and draw the chart once
          there are at least two days to compare.
        </p>
      ) : (
        <>
          <AreaChartComponent
            data={data.map(toChartPoint)}
            areas={[{ dataKey: "netWorth", name: "Net worth" }]}
            currency
            ariaLabel="Net worth over time"
          />
          <p className="mt-3 text-sm text-gray-600 dark:text-slate-300">
            From {formatUsd(data[0].value)} to{" "}
            {formatUsd(data[data.length - 1].value)} over the period shown.
          </p>
        </>
      )}
    </section>
  );
}

const isLiability = ({ accountType }: { accountType: string }) =>
  accountType === "credit" || accountType === "loan";

export default function NetWorthTracker() {
  const { data, loading, failed, reload } = useLoad(loadSummary);

  if (loading) return <LoadingPanel label="Loading your net worth" />;
  if (failed || !data) {
    return (
      <LoadError
        message="We could not load your net worth."
        onRetry={() => void reload()}
      />
    );
  }

  if (data.accounts.length === 0) {
    return (
      <EmptyPanel title="No linked accounts yet">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Net worth is what you own minus what you owe. Link an account to start
          tracking it.
        </p>
        <Link href="/financial/accounts" className={ACTION_CLASS}>
          Link an account
        </Link>
      </EmptyPanel>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatTile label="Net worth" value={formatUsd(data.netWorth)} />
        <StatTile label="Total assets" value={formatUsd(data.totalAssets)} />
        <StatTile
          label="Total liabilities"
          value={formatUsd(data.totalLiabilities)}
        />
      </div>
      <p className="text-sm text-gray-600 dark:text-slate-300">
        Linked accounts only. Property and crypto you track elsewhere are not
        included. See{" "}
        <Link
          href="/financial/real-estate"
          className="text-emerald-700 dark:text-emerald-400 underline"
        >
          real estate
        </Link>{" "}
        and{" "}
        <Link
          href="/financial/crypto"
          className="text-emerald-700 dark:text-emerald-400 underline"
        >
          crypto
        </Link>
        .
      </p>

      <NetWorthHistory />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AccountRows
          title="Assets"
          accounts={data.accounts.filter((a) => !isLiability(a))}
          emptyText="No linked asset accounts."
        />
        <AccountRows
          title="Liabilities"
          accounts={data.accounts.filter(isLiability)}
          emptyText="No linked credit or loan accounts."
        />
      </div>
    </div>
  );
}
