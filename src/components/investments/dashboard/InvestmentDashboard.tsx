"use client";

/**
 * Investment dashboard: holdings, watchlist, one-symbol chart analysis and
 * saved alerts.
 *
 * Every figure comes from a stored holding or a quote. There is no day change
 * (nothing records one per account), no market-wide scan (no endpoint runs
 * one) and no "expected return": the recommendations endpoint feeds its engine
 * a constant trend strength and volatility, so its scores do not describe the
 * symbol asked about.
 */

import { useState } from "react";
import Link from "next/link";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "@/components/financial/LoadStates";
import { fetchJson, useLoad } from "@/components/financial/useLoad";
import type { Holding } from "@/lib/investments/types/portfolio.types";
import { AlertsPanel } from "../alerts/AlertsPanel";
import { AdvancedChartContainer } from "../charts/AdvancedChartContainer";

interface Quote {
  symbol: string;
  name?: string;
  price: number;
  change: number;
  changePercent: number;
}

interface WatchlistRow {
  symbol: string;
  /** Null when the quote service could not price the symbol. */
  quote: Quote | null;
}

interface Overview {
  holdings: Holding[];
  watchlist: WatchlistRow[];
}

interface DetectedPattern {
  type: string;
  direction: string;
  description?: string;
}

const TABS = ["overview", "analysis", "alerts"] as const;
type DashboardTab = (typeof TABS)[number];

/** Written by /investments/watchlist, which keeps the list in the browser. */
const WATCHLIST_KEY = "investment-watchlist";

const CARD = "bg-white dark:bg-slate-800 rounded-xl shadow p-6";
const HEADING = "text-lg font-semibold text-gray-900 dark:text-white";
const MUTED = "text-sm text-gray-600 dark:text-slate-300";

function readWatchlistSymbols(): string[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(WATCHLIST_KEY) ?? "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item: { symbol?: unknown } | null) => item?.symbol)
      .filter((symbol): symbol is string => typeof symbol === "string");
  } catch {
    return [];
  }
}

async function loadQuotes(symbols: string[]): Promise<WatchlistRow[]> {
  if (symbols.length === 0) return [];
  let quotes: Quote[] = [];
  try {
    const body = await fetchJson<{ data?: Quote[] }>(
      `/api/investments/quotes?symbols=${encodeURIComponent(symbols.join(","))}`,
    );
    quotes = body.data ?? [];
  } catch (error) {
    // The rows then say "Price unavailable"; the holdings are still good.
    console.error("Failed to load watchlist quotes:", error);
  }
  return symbols.map((symbol) => ({
    symbol,
    quote: quotes.find((q) => q.symbol === symbol && q.price > 0) ?? null,
  }));
}

async function loadOverview(): Promise<Overview> {
  const [holdings, watchlist] = await Promise.all([
    fetchJson<{ data?: Holding[] }>("/api/investments/holdings"),
    loadQuotes(readWatchlistSymbols()),
  ]);
  return { holdings: holdings.data ?? [], watchlist };
}

function signed(value: number, text: string): string {
  return value > 0 ? `+${text}` : text;
}

export function InvestmentDashboard({
  className = "",
}: {
  className?: string;
}) {
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [symbol, setSymbol] = useState<string | null>(null);
  const { data, loading, failed, reload } = useLoad(loadOverview);

  const analyze = (next: string) => {
    setSymbol(next);
    setActiveTab("analysis");
  };

  return (
    <div className={`space-y-6 ${className}`}>
      <div className="flex gap-2" role="group" aria-label="Dashboard view">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-lg text-sm font-medium capitalize ${
              activeTab === tab
                ? "bg-emerald-600 text-white"
                : "bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border border-gray-300 dark:border-slate-600"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === "overview" && loading && (
        <LoadingPanel label="Loading your investments" />
      )}
      {activeTab === "overview" && !loading && failed && (
        <LoadError
          message="We could not load your investments."
          onRetry={() => void reload()}
        />
      )}
      {activeTab === "overview" && !loading && !failed && data && (
        <OverviewTab overview={data} onAnalyze={analyze} />
      )}
      {activeTab === "analysis" && <AnalysisTab symbol={symbol} />}
      {activeTab === "alerts" && (
        <AlertsPanel
          symbol={symbol ?? undefined}
          isOpen
          embedded
          onClose={() => setActiveTab("overview")}
        />
      )}
    </div>
  );
}

function OverviewTab({
  overview,
  onAnalyze,
}: {
  overview: Overview;
  onAnalyze: (symbol: string) => void;
}) {
  return (
    <>
      {overview.holdings.length === 0 ? (
        <EmptyPanel title="No holdings yet">
          <p className={`${MUTED} mb-4`}>
            Add what you own to see its value and gain or loss here.
          </p>
          <Link href="/investments/add-holding" className={ACTION_CLASS}>
            Add a holding
          </Link>
        </EmptyPanel>
      ) : (
        <HoldingsSummary holdings={overview.holdings} />
      )}
      <Watchlist rows={overview.watchlist} onAnalyze={onAnalyze} />
    </>
  );
}

function HoldingsSummary({ holdings }: { holdings: Holding[] }) {
  const value = holdings.reduce((sum, h) => sum + h.totalValue, 0);
  const cost = holdings.reduce((sum, h) => sum + h.totalCost, 0);
  const gain = value - cost;

  return (
    <section className={CARD}>
      <h2 className={`${HEADING} mb-4`}>Your holdings</h2>
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Figure label="Value" value={formatUsd(value, 2)} />
        <Figure label="What you paid" value={formatUsd(cost, 2)} />
        <Figure
          label="Gain or loss"
          value={signed(gain, formatUsd(gain, 2))}
          note={
            cost > 0
              ? signed(gain, `${((gain / cost) * 100).toFixed(2)}%`)
              : undefined
          }
        />
      </dl>
      <p className={`${MUTED} mt-4`}>
        A holding with no current price is counted at what you paid for it.
      </p>
    </section>
  );
}

function Figure({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div>
      <dt className={MUTED}>{label}</dt>
      <dd className="text-2xl font-bold text-gray-900 dark:text-white">
        {value}
      </dd>
      {note && <dd className={MUTED}>{note}</dd>}
    </div>
  );
}

function Watchlist({
  rows,
  onAnalyze,
}: {
  rows: WatchlistRow[];
  onAnalyze: (symbol: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <EmptyPanel title="Your watchlist is empty">
        <Link href="/investments/watchlist" className={ACTION_CLASS}>
          Add symbols
        </Link>
      </EmptyPanel>
    );
  }

  return (
    <section className={CARD}>
      <h2 className={`${HEADING} mb-4`}>Watchlist</h2>
      <ul className="divide-y divide-gray-200 dark:divide-slate-700">
        {rows.map(({ symbol, quote }) => (
          <li
            key={symbol}
            className="py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <p className="font-medium text-gray-900 dark:text-white">
                {symbol}
              </p>
              {quote?.name && <p className={MUTED}>{quote.name}</p>}
            </div>
            <p className="text-gray-900 dark:text-white">
              {quote
                ? `${formatUsd(quote.price, 2)} (${signed(quote.change, `${quote.changePercent.toFixed(2)}%`)})`
                : "Price unavailable"}
            </p>
            <button
              type="button"
              onClick={() => onAnalyze(symbol)}
              aria-label={`Analyze ${symbol}`}
              className={ACTION_CLASS}
            >
              Analyze
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AnalysisTab({ symbol }: { symbol: string | null }) {
  const [patterns, setPatterns] = useState<DetectedPattern[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!symbol) {
    return (
      <EmptyPanel title="Choose a symbol">
        <p className={MUTED}>
          Pick Analyze next to a symbol in your watchlist.
        </p>
      </EmptyPanel>
    );
  }

  const scan = async () => {
    setScanning(true);
    setFailed(false);
    try {
      const response = await fetch("/api/investments/patterns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol }),
      });
      if (!response.ok) throw new Error(`patterns: ${response.status}`);
      const body = (await response.json()) as { patterns?: DetectedPattern[] };
      setPatterns(body.patterns ?? []);
    } catch (error) {
      console.error("Pattern scan failed:", error);
      setPatterns(null);
      setFailed(true);
    } finally {
      setScanning(false);
    }
  };

  return (
    <>
      <section className={CARD}>
        <div className="flex items-center justify-between mb-4">
          <h2 className={HEADING}>Chart for {symbol}</h2>
          <button
            type="button"
            onClick={() => void scan()}
            disabled={scanning}
            className={`${ACTION_CLASS} disabled:opacity-50`}
          >
            {scanning ? "Checking..." : "Find patterns"}
          </button>
        </div>
        <AdvancedChartContainer
          symbol={symbol}
          initialTimeframe="1d"
          height={500}
          showToolbar
          showIndicatorPanel
        />
      </section>

      {failed && (
        <LoadError
          message={`We could not check ${symbol} for patterns.`}
          onRetry={() => void scan()}
        />
      )}
      {patterns && <PatternList patterns={patterns} />}
    </>
  );
}

function PatternList({ patterns }: { patterns: DetectedPattern[] }) {
  return (
    <section className={CARD}>
      <h2 className={`${HEADING} mb-2`}>Patterns found ({patterns.length})</h2>
      <p className={`${MUTED} mb-4`}>
        Shapes in past prices. They do not say what the price will do next.
      </p>
      <ul className="space-y-3">
        {patterns.map((pattern, index) => (
          <li key={`${pattern.type}-${index}`}>
            <p className="font-medium text-gray-900 dark:text-white capitalize">
              {pattern.type.replace(/_/g, " ")} ({pattern.direction})
            </p>
            {pattern.description && (
              <p className={MUTED}>{pattern.description}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default InvestmentDashboard;
