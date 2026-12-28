"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import {
  IncomeHistory,
  IncomeHistoryMonths,
  incomeHistorySchema,
} from "@/lib/financial/income-history";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
function money(cents: number) {
  return currency.format(cents / 100);
}
function dateLabel(date: string, monthOnly = false) {
  return new Date(
    `${date}${monthOnly ? "-01" : ""}T00:00:00Z`,
  ).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    ...(monthOnly ? {} : { day: "numeric" as const }),
  });
}

type LoadState = { key: string; data?: IncomeHistory; error?: string };

export default function IncomeTracking() {
  const { user, loading: authLoading } = useAuth();
  const [months, setMonths] = useState<IncomeHistoryMonths>("6");
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<LoadState>({ key: "" });
  const userId = user?.id;
  const key = `${userId ?? ""}:${months}:${retry}`;

  useEffect(() => {
    if (authLoading || !userId) return;
    const controller = new AbortController();
    let active = true;
    async function load() {
      try {
        const response = await fetch(
          `/api/financial/income/history?months=${months}`,
          { signal: controller.signal, cache: "no-store" },
        );
        if (!response.ok)
          throw new Error("Unable to load income history. Please try again.");
        const payload: unknown = await response.json();
        const data = incomeHistorySchema.parse(
          payload && typeof payload === "object" && "data" in payload
            ? payload.data
            : undefined,
        );
        if (data.months.length !== Number(months))
          throw new Error("Unexpected history period");
        if (active) setState({ key, data });
      } catch {
        if (active)
          setState({
            key,
            error: "Unable to load income history. Please try again.",
          });
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, userId, months, retry, key]);

  if (!authLoading && !userId)
    return <p role="status">Sign in to view your income history.</p>;
  const current = state.key === key ? state : undefined;
  const history = current?.data;
  const loading = authLoading || (!history && !current?.error);
  const largestMonth = history
    ? Math.max(1, ...history.months.map((month) => month.totalCents))
    : 1;

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-semibold text-gray-900 dark:text-white">
            Time period
          </span>
          <div
            className="flex gap-2"
            role="group"
            aria-label="Income history period"
          >
            {(["3", "6", "12"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={months === value}
                onClick={() => setMonths(value)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold ${months === value ? "bg-emerald-600 text-white" : "bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200"}`}
              >
                {value === "12" ? "1 year" : `${value} months`}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
          The last {months} complete calendar months. Includes posted
          transactions categorized as income; excludes pending payments,
          unclassified deposits, and internal transfers.
        </p>
      </div>
      {loading && (
        <div
          role="status"
          aria-label="Loading income history"
          className="grid grid-cols-1 md:grid-cols-3 gap-6"
        >
          {[1, 2, 3].map((index) => (
            <div
              key={index}
              className="h-32 bg-gray-200 dark:bg-slate-700 rounded-lg animate-pulse"
            />
          ))}
        </div>
      )}
      {current?.error && (
        <div
          role="alert"
          className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
        >
          <p>{current.error}</p>
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="mt-3 px-4 py-2 rounded-lg bg-emerald-600 text-white"
          >
            Try again
          </button>
        </div>
      )}
      {history && (
        <>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {dateLabel(history.startDate)} through{" "}
            {dateLabel(history.endDateExclusive)} (end date excluded)
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              [
                "Total income",
                history.totalCents,
                `Over ${months} complete months`,
              ],
              [
                "Average monthly income",
                history.averageMonthlyCents,
                "Includes months with no income",
              ],
              [
                "Projected annual income",
                history.projectedAnnualCents,
                "Estimate based on this period; not guaranteed",
              ],
            ].map(([label, cents, description]) => (
              <div
                key={label}
                className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
              >
                <h2 className="text-sm font-semibold text-gray-600 dark:text-gray-300">
                  {label}
                </h2>
                <p className="mt-2 text-3xl font-bold text-green-700 dark:text-green-400">
                  {money(cents as number)}
                </p>
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                  {description}
                </p>
              </div>
            ))}
          </div>
          <section
            className="bg-white dark:bg-slate-800 rounded-lg shadow"
            aria-labelledby="income-sources-heading"
          >
            <h2
              id="income-sources-heading"
              className="p-6 text-xl font-bold border-b border-gray-200 dark:border-slate-700"
            >
              Income sources
            </h2>
            {history.sources.length === 0 ? (
              <p className="p-6 text-gray-600 dark:text-gray-300">
                No categorized income was found for this period. Transactions
                must be synced and categorized as income to appear here.
              </p>
            ) : (
              <ul className="divide-y divide-gray-200 dark:divide-slate-700">
                {history.sources.map((source) => (
                  <li
                    key={source.name}
                    className="p-6 flex flex-wrap justify-between gap-3"
                  >
                    <div>
                      <h3 className="text-lg font-semibold">{source.name}</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        {source.paymentCount}{" "}
                        {source.paymentCount === 1 ? "payment" : "payments"} ·
                        Last received {dateLabel(source.lastReceived)}
                      </p>
                    </div>
                    <p className="text-2xl font-bold text-green-700 dark:text-green-400">
                      {money(source.totalCents)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section
            className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
            aria-labelledby="income-trend-heading"
          >
            <h2 id="income-trend-heading" className="text-xl font-bold mb-4">
              Monthly income
            </h2>
            <ul className="space-y-4">
              {history.months.map((month) => (
                <li key={month.month}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span>{dateLabel(month.month, true)}</span>
                    <span>{money(month.totalCents)}</span>
                  </div>
                  <div
                    className="mt-2 h-3 rounded-full bg-gray-100 dark:bg-slate-700"
                    aria-hidden="true"
                  >
                    <div
                      className="h-3 rounded-full bg-green-600"
                      style={{
                        width: `${(month.totalCents / largestMonth) * 100}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
