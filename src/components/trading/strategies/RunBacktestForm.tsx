"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { CREDIT_COSTS } from "@/lib/credits/credit-costs";

const COST = CREDIT_COSTS.backtest_standard;
const MAX_SYMBOLS = 5;
const MIN_CASH = 100;
const MAX_CASH = 10_000_000;
const PERIODS = [
  { months: 6, label: "Last 6 months" },
  { months: 12, label: "Last year" },
  { months: 24, label: "Last 2 years" },
];

const FIELD =
  "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600 dark:border-slate-600 dark:bg-slate-900 dark:text-white";
const LABEL = "block text-sm font-medium text-gray-900 dark:text-white";
const HINT = "mt-1 text-xs text-gray-600 dark:text-gray-400";

interface SymbolResult {
  symbol: string;
  totalReturnPercent: number;
  maxDrawdownPercent: number;
  winRate: number;
  totalTrades: number;
}

interface Outcome {
  results: SymbolResult[];
  saved: boolean;
}

interface Failure {
  message: string;
  needsCredits: boolean;
}

const readSymbols = (text: string): string[] => [
  ...new Set(text.toUpperCase().split(/[\s,]+/).filter(Boolean)),
];

function problemWith(symbols: string[], cash: number): string | null {
  if (symbols.length === 0) return "Enter at least one stock symbol.";
  if (symbols.length > MAX_SYMBOLS) return `Enter up to ${MAX_SYMBOLS} symbols.`;
  if (!(cash >= MIN_CASH && cash <= MAX_CASH)) {
    return `Starting money must be between $${MIN_CASH} and $${MAX_CASH.toLocaleString("en-US")}.`;
  }
  return null;
}

function startOf(months: number): string {
  const date = new Date();
  date.setMonth(date.getMonth() - months);
  return date.toISOString().slice(0, 10);
}

async function requestBacktest(body: Record<string, unknown>): Promise<Outcome | Failure> {
  try {
    const res = await fetch("/api/trading/backtest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "run", ...body }),
    });
    const answer = await res.json();
    if (res.ok) return answer.data as Outcome;
    const needsCredits = answer.code === "INSUFFICIENT_CREDITS";
    return {
      needsCredits,
      message: needsCredits
        ? `This test costs ${COST} credits and you don't have enough left.`
        : (answer.error ?? "The test didn't run. Try again."),
    };
  } catch {
    return { needsCredits: false, message: "We couldn't reach the server. Try again." };
  }
}

export function RunBacktestForm({
  strategyId,
  strategyName,
  suggestedSymbols,
}: {
  strategyId: string;
  strategyName: string;
  suggestedSymbols: string[];
}) {
  const [symbols, setSymbols] = useState(suggestedSymbols[0] ?? "");
  const [months, setMonths] = useState(12);
  const [cash, setCash] = useState("10000");
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (running) return;
    setOutcome(null);
    setFailure(null);
    const list = readSymbols(symbols);
    const problem = problemWith(list, Number(cash));
    if (problem) {
      setFailure({ message: problem, needsCredits: false });
      return;
    }
    setRunning(true);
    const answer = await requestBacktest({
      strategyId,
      symbols: list,
      startDate: startOf(months),
      initialCapital: Number(cash),
    });
    if ("results" in answer) setOutcome(answer);
    else setFailure(answer);
    setRunning(false);
  };

  return (
    <section
      id="backtest"
      aria-labelledby="backtest-title"
      className="mb-6 scroll-mt-24 rounded-xl border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800"
    >
      <h2 id="backtest-title" className="text-lg font-semibold text-gray-900 dark:text-white">
        Test it on past prices
      </h2>
      <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-300">
        See what these rules would have done with real daily prices. This is for learning, not
        advice, and past results don&apos;t predict future ones.
      </p>

      <form onSubmit={submit} noValidate className="mt-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="backtest-symbols" className={LABEL}>
              Stock symbols
            </label>
            <input
              id="backtest-symbols"
              value={symbols}
              onChange={(e) => setSymbols(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="backtest-symbols-hint"
              className={`${FIELD} uppercase`}
            />
            <p id="backtest-symbols-hint" className={HINT}>
              Up to {MAX_SYMBOLS}, separated by commas
              {suggestedSymbols.length > 1 && `. Often used: ${suggestedSymbols.join(", ")}`}
            </p>
          </div>
          <div>
            <label htmlFor="backtest-period" className={LABEL}>
              Period
            </label>
            <select
              id="backtest-period"
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className={FIELD}
            >
              {PERIODS.map((period) => (
                <option key={period.months} value={period.months}>
                  {period.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="backtest-cash" className={LABEL}>
              Starting money ($)
            </label>
            <input
              id="backtest-cash"
              type="number"
              inputMode="numeric"
              min={MIN_CASH}
              max={MAX_CASH}
              value={cash}
              onChange={(e) => setCash(e.target.value)}
              aria-describedby="backtest-cash-hint"
              className={FIELD}
            />
            <p id="backtest-cash-hint" className={HINT}>
              Pretend money. Each symbol starts with this amount.
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="submit"
            disabled={running}
            className="min-h-[44px] rounded-lg bg-emerald-700 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running ? "Running…" : "Run test"}
          </button>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Costs {COST} credits. You&apos;re only charged if it runs.
          </p>
        </div>
      </form>

      <div role="status">
        {outcome && <Results outcome={outcome} strategyName={strategyName} />}
      </div>
      {failure && (
        <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-300">
          {failure.message}{" "}
          {failure.needsCredits && (
            <Link href="/settings/credits" className="font-medium underline">
              Get more credits
            </Link>
          )}
        </p>
      )}
    </section>
  );
}

const signed = (percent: number): string =>
  `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`;

function Results({ outcome, strategyName }: { outcome: Outcome; strategyName: string }) {
  return (
    <div className="mt-5 border-t border-gray-200 pt-5 dark:border-slate-700">
      <h3 className="font-semibold text-gray-900 dark:text-white">Result</h3>
      <ul className="mt-2 divide-y divide-gray-100 dark:divide-slate-700">
        {outcome.results.map((result) => (
          <li key={result.symbol} className="py-3 text-sm text-gray-700 dark:text-gray-300">
            <span className="font-semibold text-gray-900 dark:text-white">{result.symbol}</span>{" "}
            {result.totalTrades === 0
              ? "The rules never bought anything in this period."
              : `${signed(result.totalReturnPercent)} over ${result.totalTrades} ${
                  result.totalTrades === 1 ? "trade" : "trades"
                }. ${Math.round(result.winRate * 100)}% made money. Biggest drop along the way: ${result.maxDrawdownPercent.toFixed(1)}%.`}
          </li>
        ))}
      </ul>
      {outcome.saved ? (
        <Link
          href={`/trading/backtest?strategy=${encodeURIComponent(strategyName)}`}
          className="mt-2 inline-block text-sm font-medium text-emerald-700 underline dark:text-emerald-400"
        >
          See the full result
        </Link>
      ) : (
        <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">
          We couldn&apos;t save this result, so it won&apos;t appear in your history.
        </p>
      )}
    </div>
  );
}
