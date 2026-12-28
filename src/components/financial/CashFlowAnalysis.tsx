"use client";

import Link from "next/link";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { StatTile } from "./AccountRows";
import { fetchJson, useLoad } from "./useLoad";

interface MonthRow {
  month: string;
  income: number;
  expenses: number;
}

interface CashFlowDashboard {
  monthlyIncome: number;
  monthlyExpenses: number;
  cashFlow: number;
  savingsRate: number;
  monthlyTrend: MonthRow[];
}

const PROJECTION_MONTHS = 6;
const HIGH_EXPENSE_SHARE = 0.9;
const CARD = "bg-white dark:bg-slate-800 rounded-lg shadow p-6";
const HEADING = "text-xl font-bold text-gray-900 dark:text-white";

async function loadCashFlow(): Promise<CashFlowDashboard> {
  const body = await fetchJson<{ data: CashFlowDashboard }>(
    "/api/financial/dashboard",
  );
  return body.data;
}

/** Running total if every coming month matches the recent monthly average. */
function projectSteadyMonths(monthlyCashFlow: number) {
  return Array.from({ length: PROJECTION_MONTHS }, (_, index) => {
    // Day 1, so adding months from the 31st never skips a short month.
    const today = new Date();
    const date = new Date(today.getFullYear(), today.getMonth() + index + 1, 1);
    return {
      month: date.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      }),
      total: monthlyCashFlow * (index + 1),
    };
  });
}

function describeCashFlow(data: CashFlowDashboard): string[] {
  const notes: string[] = [];
  if (data.cashFlow < 0) {
    notes.push(
      `You spend ${formatUsd(Math.abs(data.cashFlow))} a month more than comes in, on average.`,
    );
  } else if (data.monthlyExpenses > data.monthlyIncome * HIGH_EXPENSE_SHARE) {
    notes.push("Spending takes up more than 90% of what comes in each month.");
  }
  if (data.cashFlow > 0) {
    notes.push(
      `About ${formatUsd(data.cashFlow)} a month is left after spending.`,
    );
  }
  return notes;
}

function MonthBar({ income, expenses }: MonthRow) {
  const total = income + expenses;
  const incomeShare = total > 0 ? (income / total) * 100 : 0;
  return (
    <div
      className="flex gap-1 h-8 bg-gray-100 dark:bg-slate-700 rounded overflow-hidden"
      aria-hidden="true"
    >
      {total > 0 && (
        <>
          <div className="bg-green-500" style={{ width: `${incomeShare}%` }} />
          <div
            className="bg-red-500"
            style={{ width: `${100 - incomeShare}%` }}
          />
        </>
      )}
    </div>
  );
}

function MonthlyTrend({ months }: { months: MonthRow[] }) {
  return (
    <section className={CARD}>
      <h2 className={`${HEADING} mb-6`}>Money in and out by month</h2>
      <ul className="space-y-4">
        {months.map((row) => (
          <li key={row.month}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-gray-900 dark:text-white">
              <span className="font-semibold">{row.month}</span>
              <span className="text-sm">
                In {formatUsd(row.income)}, out {formatUsd(row.expenses)}, net{" "}
                <strong>{formatUsd(row.income - row.expenses)}</strong>
              </span>
            </div>
            <MonthBar {...row} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SteadyProjection({ cashFlow }: { cashFlow: number }) {
  return (
    <section className={CARD}>
      <h2 className={HEADING}>If the next six months match your average</h2>
      <p className="mt-1 mb-6 text-sm text-gray-600 dark:text-slate-300">
        Adds up {formatUsd(cashFlow)} for each month. This is arithmetic, not a
        forecast: it does not know about bills or income that will change.
      </p>
      <ul className="space-y-3">
        {projectSteadyMonths(cashFlow).map((row) => (
          <li
            key={row.month}
            className="flex justify-between text-gray-900 dark:text-white"
          >
            <span>{row.month}</span>
            <span className="font-semibold">{formatUsd(row.total)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CashFlowAnalysis() {
  const { data, loading, failed, reload } = useLoad(loadCashFlow);

  if (loading) return <LoadingPanel label="Loading your cash flow" />;
  if (failed || !data) {
    return (
      <LoadError
        message="Your cash flow could not be loaded."
        onRetry={() => void reload()}
      />
    );
  }

  if (data.monthlyIncome === 0 && data.monthlyExpenses === 0) {
    return (
      <EmptyPanel title="No income or spending recorded yet">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Connect an account and your monthly cash flow will appear here.
        </p>
        <Link href="/financial/accounts" className={ACTION_CLASS}>
          Connect an account
        </Link>
      </EmptyPanel>
    );
  }

  const notes = describeCashFlow(data);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatTile
          label="Monthly Income"
          value={formatUsd(data.monthlyIncome)}
          note="Average per month"
        />
        <StatTile
          label="Monthly Expenses"
          value={formatUsd(data.monthlyExpenses)}
          note="Average per month"
        />
        <StatTile
          label="Net Cash Flow"
          value={formatUsd(data.cashFlow)}
          note="Average per month"
        />
        <StatTile
          label="Savings Rate"
          value={
            data.monthlyIncome > 0
              ? `${data.savingsRate.toFixed(1)}%`
              : "Needs income"
          }
          note="Share of income left after spending"
        />
      </div>

      {data.monthlyTrend.length > 0 && (
        <MonthlyTrend months={data.monthlyTrend} />
      )}
      <SteadyProjection cashFlow={data.cashFlow} />

      {notes.length > 0 && (
        <section className={CARD}>
          <h2 className={`${HEADING} mb-4`}>What this shows</h2>
          <ul className="space-y-2 text-gray-700 dark:text-slate-200">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
