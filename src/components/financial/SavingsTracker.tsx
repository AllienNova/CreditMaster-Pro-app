"use client";

import Link from "next/link";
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

type SavingsDashboard = Pick<
  FinancialDashboard,
  "accounts" | "cashFlow" | "savingsRate" | "monthlyIncome" | "monthlyTrend"
>;

const PROJECTION_MONTHS = 6;

const SAVING_BASICS = [
  "A transfer set for payday moves money before you can spend it.",
  "A common starting point for an emergency fund is three to six months of expenses.",
  "Compare the interest rate on your savings account with others before you move money.",
];

const loadSavings = async (): Promise<SavingsDashboard> =>
  (await fetchJson<{ data: SavingsDashboard }>("/api/financial/dashboard"))
    .data;

function CashFlowHistory({ months }: { months: SavingsDashboard["monthlyTrend"] }) {
  const largest = Math.max(1, ...months.map((m) => Math.abs(m.savings)));

  return (
    <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
        Money left over each month
      </h2>
      <p className="text-sm text-gray-600 dark:text-slate-300 mb-4">
        Income minus expenses on your linked accounts.
      </p>
      {months.length === 0 && (
        <p className="text-gray-600 dark:text-slate-300">
          No monthly history yet.
        </p>
      )}
      <ul className="space-y-3">
        {months.map((month) => (
          <li key={month.month}>
            <div className="flex justify-between text-gray-900 dark:text-white">
              <span>{month.month}</span>
              <span className="font-semibold">{formatUsd(month.savings)}</span>
            </div>
            <div
              className="mt-1 h-2 bg-gray-200 dark:bg-slate-700 rounded-full"
              aria-hidden="true"
            >
              <div
                className={`h-2 rounded-full ${month.savings >= 0 ? "bg-emerald-600" : "bg-red-500"}`}
                style={{ width: `${(Math.abs(month.savings) / largest) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function SavingsTracker() {
  const { data, loading, failed, reload } = useLoad(loadSavings);

  if (loading) return <LoadingPanel label="Loading your savings" />;
  if (failed || !data) {
    return (
      <LoadError
        message="We could not load your savings."
        onRetry={() => void reload()}
      />
    );
  }

  const cashAccounts = data.accounts.filter(
    (a) => a.accountType === "depository",
  );

  if (cashAccounts.length === 0) {
    return (
      <EmptyPanel title="No cash accounts linked">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Link a checking or savings account to see your cash here.
        </p>
        <Link href="/financial/accounts" className={ACTION_CLASS}>
          Link an account
        </Link>
      </EmptyPanel>
    );
  }

  const totalCash = cashAccounts.reduce((sum, a) => sum + a.currentBalance, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatTile
          label="Total in cash accounts"
          value={formatUsd(totalCash)}
          note="Checking and savings together"
        />
        <StatTile
          label="Left over, last 30 days"
          value={formatUsd(data.cashFlow)}
          note="Income minus expenses"
        />
        <StatTile
          label="Savings rate"
          value={
            data.monthlyIncome > 0 ? `${data.savingsRate.toFixed(1)}%` : "No data"
          }
          note={
            data.monthlyIncome > 0
              ? "Share of income left over"
              : "No income seen in the last 30 days"
          }
        />
      </div>

      <AccountRows title="Cash accounts" accounts={cashAccounts} />
      <CashFlowHistory months={data.monthlyTrend} />

      <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
          If every month went like the last 30 days
        </h2>
        <p className="text-gray-700 dark:text-slate-200">
          Your cash accounts would hold about{" "}
          <strong>
            {formatUsd(totalCash + data.cashFlow * PROJECTION_MONTHS)}
          </strong>{" "}
          in six months. This is arithmetic, not a forecast: it repeats one month
          and leaves out interest, fees and one-off costs.
        </p>
      </section>

      <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
          Saving basics
        </h2>
        <ul className="list-disc pl-5 space-y-2 text-gray-700 dark:text-slate-200">
          {SAVING_BASICS.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
