"use client";

import React, { useState, useEffect, useCallback } from "react";
import { FadeIn, StaggerList } from "@/components/ui/animations";
import {
  ArrowTrendingUpIcon as TrendingUp,
  ArrowTrendingDownIcon as TrendingDown,
  ChartBarIcon as Activity,
  ExclamationTriangleIcon as AlertTriangle,
  ShieldCheckIcon as Shield,
  BoltIcon as Zap,
  ArrowPathIcon as RefreshCw,
  PlusIcon as Plus,
  ClockIcon as Clock,
  CurrencyDollarIcon as DollarSign,
  ArrowUpRightIcon as ArrowUpRight,
  ArrowDownRightIcon as ArrowDownRight,
} from "@heroicons/react/24/outline";
import OrderEntryModal from "@/components/trading/order/OrderEntryModal";
import { formatUsd } from "@/components/financial/LoadStates";

// ============================================================================
// TYPES
// ============================================================================

interface Position {
  id: string;
  symbol: string;
  side: "long" | "short";
  quantity: number;
  avgEntryPrice: number;
  currentPrice: number;
  unrealizedPL: number;
  unrealizedPLPercent: number;
  marketValue: number;
}

interface Order {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  type: string;
  quantity: number;
  limitPrice?: number;
  status: string;
  createdAt: string;
}

interface Signal {
  id: string;
  symbol: string;
  side: "long" | "short";
  source: string;
  confidence: number;
  entryPrice?: number;
  stopLoss?: number;
  targets?: number[];
}

interface RiskMetrics {
  portfolioHeat: number | null;
  maxHeat: number;
  heatUtilization: number | null;
  currentDrawdown: number | null;
  dailyPL: number;
  dailyPLPercent: number | null;
  /** Null while no account equity is on file. */
  riskLevel: "low" | "medium" | "high" | "critical" | null;
  canTrade: boolean;
  blockReasons: string[];
  killSwitch: { active: boolean; reason?: string };
}

// ============================================================================
// TRADING DASHBOARD PAGE
// ============================================================================

const NOT_MEASURED = "Not measured";
const NEUTRAL_TONE = "text-gray-900 dark:text-white";

const heatLabel = (ratio: number | null): string =>
  ratio === null ? NOT_MEASURED : `${(ratio * 100).toFixed(1)}%`;

/** Zero is neither a gain nor a loss, so it carries no sign and no colour. */
const amountTone = (amount: number): string => {
  if (amount === 0) return NEUTRAL_TONE;
  return amount > 0 ? "text-green-600" : "text-red-600";
};

const signedUsd = (amount: number): string => {
  const sign = amount > 0 ? "+" : amount < 0 ? "-" : "";
  return `${sign}$${Math.abs(amount).toFixed(2)}`;
};

type Section = "positions" | "orders" | "signals" | "risk";

const SECTION_NAMES: Record<Section, string> = {
  positions: "positions",
  orders: "orders",
  signals: "signals",
  risk: "risk figures",
};

const NOT_LOADED = "--";

/** The payload's `data`, or null when the request failed in any way. */
async function readData<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: T };
    return body.data ?? null;
  } catch {
    return null;
  }
}

export default function TradingDashboardPage() {
  const [positions, setPositions] = useState<Position[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [riskMetrics, setRiskMetrics] = useState<RiskMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState<Section[]>([]);
  const [showOrderEntry, setShowOrderEntry] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "positions" | "orders" | "signals"
  >("positions");

  // Fetch data
  const fetchData = useCallback(async () => {
    const [posData, ordData, sigData, riskData] = await Promise.all([
      readData<{ openPositions?: Position[] }>("/api/trading/positions"),
      readData<{ openOrders?: Order[] }>("/api/trading/orders"),
      readData<{ signals?: Signal[] }>("/api/trading/signals?action=active"),
      readData<RiskMetrics>("/api/trading/risk?action=metrics"),
    ]);

    // A failed section is cleared, not kept: a stale balance on a trading
    // screen reads as the current one.
    setPositions(posData?.openPositions ?? []);
    setOrders(ordData?.openOrders ?? []);
    setSignals(sigData?.signals ?? []);
    setRiskMetrics(riskData);
    setFailed([
      ...(posData ? [] : (["positions"] as const)),
      ...(ordData ? [] : (["orders"] as const)),
      ...(sigData ? [] : (["signals"] as const)),
      ...(riskData ? [] : (["risk"] as const)),
    ]);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 5000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Calculate totals
  const totalUnrealizedPL = positions.reduce(
    (sum, p) => sum + p.unrealizedPL,
    0,
  );
  const totalMarketValue = positions.reduce((sum, p) => sum + p.marketValue, 0);
  const [topSignal] = [...signals].sort((a, b) => b.confidence - a.confidence);
  const isKnown = (section: Section) =>
    !isLoading && !failed.includes(section);
  const countOf = (section: Section, count: number) =>
    isKnown(section) ? count : NOT_LOADED;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      {/* Header */}
      <div className="bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 px-4 sm:px-6 py-4">
        {/* "Trading Dashboard · Live" plus the action buttons overflow a 390px
            phone by 30px in one row. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Trading Dashboard
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={fetchData}
              className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
              aria-label="Refresh data"
              title="Refresh data"
            >
              <RefreshCw
                className={`w-5 h-5 text-gray-600 dark:text-slate-400 ${isLoading ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>
      </div>

      <div className="p-6">
        {failed.length > 0 && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-900/20"
          >
            <p className="text-sm text-red-700 dark:text-red-400">
              We could not load your{" "}
              {failed.map((section) => SECTION_NAMES[section]).join(", ")}.
            </p>
            <button
              onClick={fetchData}
              className="text-sm font-medium text-red-700 underline dark:text-red-400"
            >
              Try again
            </button>
          </div>
        )}

        {/* Risk Banner */}
        {riskMetrics && !riskMetrics.canTrade && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
              <div>
                <p className="font-semibold text-red-800 dark:text-red-300">
                  Trading Restricted
                </p>
                <p className="text-sm text-red-600 dark:text-red-400">
                  {riskMetrics.blockReasons.join(". ")}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Stats Cards */}
        <StaggerList className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {/* Portfolio Value */}
          <div className="bg-white dark:bg-slate-800 rounded-xl p-5 border border-gray-200 dark:border-slate-700">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-gray-500 dark:text-slate-400">
                Open Position Value
              </span>
              <DollarSign className="w-5 h-5 text-blue-500" />
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {isKnown("positions") ? formatUsd(totalMarketValue) : NOT_LOADED}
            </p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              {countOf("positions", positions.length)} positions
            </p>
          </div>

          {/* Unrealized P&L */}
          <div className="bg-white dark:bg-slate-800 rounded-xl p-5 border border-gray-200 dark:border-slate-700">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-gray-500 dark:text-slate-400">
                Unrealized P&L
              </span>
              {totalUnrealizedPL >= 0 ? (
                <ArrowUpRight className="w-5 h-5 text-green-500" />
              ) : (
                <ArrowDownRight className="w-5 h-5 text-red-500" />
              )}
            </div>
            <p
              className={`text-2xl font-bold ${isKnown("positions") ? amountTone(totalUnrealizedPL) : NEUTRAL_TONE}`}
            >
              {isKnown("positions")
                ? `${totalUnrealizedPL > 0 ? "+" : ""}${formatUsd(totalUnrealizedPL)}`
                : NOT_LOADED}
            </p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              Today&apos;s P&L:{" "}
              {riskMetrics
                ? signedUsd(riskMetrics.dailyPL)
                : "--"}
            </p>
          </div>

          {/* Risk Heat */}
          <div className="bg-white dark:bg-slate-800 rounded-xl p-5 border border-gray-200 dark:border-slate-700">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-gray-500 dark:text-slate-400">
                Portfolio Heat
              </span>
              <Shield
                className={`w-5 h-5 ${
                  riskMetrics?.riskLevel === "critical"
                    ? "text-red-500"
                    : riskMetrics?.riskLevel === "high"
                      ? "text-orange-500"
                      : riskMetrics?.riskLevel === "medium"
                        ? "text-yellow-500"
                        : riskMetrics?.riskLevel === "low"
                          ? "text-green-500"
                          : "text-gray-500 dark:text-slate-400"
                }`}
              />
            </div>
            <p
              className={`font-bold ${NEUTRAL_TONE} ${riskMetrics?.heatUtilization === null ? "text-lg" : "text-2xl"}`}
            >
              {riskMetrics ? heatLabel(riskMetrics.heatUtilization) : "--"}
            </p>
            {/* Dynamic width requires inline style - Tailwind cannot handle runtime percentages */}
            <div className="mt-2 h-2 bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  (riskMetrics?.heatUtilization || 0) > 0.8
                    ? "bg-red-500"
                    : (riskMetrics?.heatUtilization || 0) > 0.6
                      ? "bg-orange-500"
                      : (riskMetrics?.heatUtilization || 0) > 0.4
                        ? "bg-yellow-500"
                        : "bg-green-500"
                }`}
                style={{
                  width: `${Math.min((riskMetrics?.heatUtilization || 0) * 100, 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Active Signals */}
          <div className="bg-white dark:bg-slate-800 rounded-xl p-5 border border-gray-200 dark:border-slate-700">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-gray-500 dark:text-slate-400">
                Active Signals
              </span>
              <Zap className="w-5 h-5 text-blue-500" />
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {countOf("signals", signals.length)}
            </p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              {countOf(
                "signals",
                signals.filter((s) => s.confidence > 0.8).length,
              )}{" "}
              scored above 80%
            </p>
          </div>
        </StaggerList>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column - Positions/Orders/Signals */}
          <FadeIn className="lg:col-span-2 space-y-6">
            {/* Tab Header */}
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
              <div className="flex flex-col-reverse border-b border-gray-200 px-4 dark:border-slate-700 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex">
                  <button
                    onClick={() => setActiveTab("positions")}
                    aria-pressed={activeTab === "positions"}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === "positions" ? "border-emerald-500 text-emerald-600" : "border-transparent text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white"}`}
                  >
                    Positions ({countOf("positions", positions.length)})
                  </button>
                  <button
                    onClick={() => setActiveTab("orders")}
                    aria-pressed={activeTab === "orders"}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === "orders" ? "border-emerald-500 text-emerald-600" : "border-transparent text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white"}`}
                  >
                    Orders ({countOf("orders", orders.length)})
                  </button>
                  <button
                    onClick={() => setActiveTab("signals")}
                    aria-pressed={activeTab === "signals"}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === "signals" ? "border-emerald-500 text-emerald-600" : "border-transparent text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white"}`}
                  >
                    Signals ({countOf("signals", signals.length)})
                  </button>
                </div>
                <button
                  onClick={() => setShowOrderEntry(true)}
                  className="mt-4 flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg transition-colors sm:mt-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  New Order
                </button>
              </div>

              {/* Tab Content */}
              <div className="p-4">
                {isKnown(activeTab) ? (
                  <>
                    {activeTab === "positions" && (
                      <PositionsTable positions={positions} />
                    )}
                    {activeTab === "orders" && <OrdersTable orders={orders} />}
                    {activeTab === "signals" && (
                      <SignalsTable signals={signals} />
                    )}
                  </>
                ) : (
                  <p
                    role="status"
                    className="py-12 text-center text-sm text-gray-500 dark:text-slate-400"
                  >
                    {isLoading
                      ? `Loading ${SECTION_NAMES[activeTab]}`
                      : `Your ${SECTION_NAMES[activeTab]} could not be loaded.`}
                  </p>
                )}
              </div>
            </div>
          </FadeIn>

          {/* Right Column - Risk & top signal */}
          <FadeIn direction="right" delay={0.1} className="space-y-6">
            {/* Risk Monitor */}
            <RiskMonitor
              metrics={riskMetrics}
              failed={failed.includes("risk")}
            />

            {/* Top Signal */}
            {topSignal && (
              <div className="bg-white dark:bg-slate-800 rounded-xl p-5 border border-gray-200 dark:border-slate-700">
                <div className="flex items-center gap-2 mb-3">
                  <Zap className="w-5 h-5 text-blue-500" aria-hidden="true" />
                  <h2 className="text-sm font-medium text-gray-700 dark:text-slate-300">
                    Highest Confidence Signal
                  </h2>
                </div>
                <p className="text-2xl font-bold text-gray-900 dark:text-white">
                  {topSignal.symbol}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium ${
                      topSignal.side === "long"
                        ? "bg-green-100 text-green-700"
                        : "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400"
                    }`}
                  >
                    {topSignal.side.toUpperCase()}
                  </span>
                  <span className="text-sm text-gray-500 dark:text-slate-400">
                    {(topSignal.confidence * 100).toFixed(0)}% confidence
                  </span>
                </div>
              </div>
            )}
          </FadeIn>
        </div>
      </div>

      {/* Order Entry Modal */}
      {showOrderEntry && (
        <OrderEntryModal
          onClose={() => setShowOrderEntry(false)}
          onCreated={fetchData}
        />
      )}
    </div>
  );
}

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

function PositionsTable({ positions }: { positions: Position[] }) {
  if (positions.length === 0) {
    return (
      <div className="text-center py-12">
        <Activity className="w-12 h-12 text-gray-400 dark:text-slate-500 mx-auto mb-4" />
        <p className="text-gray-500 dark:text-slate-400">No open positions</p>
        <p className="text-sm text-gray-400 dark:text-slate-500 mt-1">
          Create a new order to open a position
        </p>
      </div>
    );
  }

  return (
    <div
      className="overflow-x-auto"
      role="region"
      aria-label="Open positions"
      tabIndex={0}
    >
      <table className="w-full">
        <thead>
          <tr className="text-left text-sm text-gray-500 dark:text-slate-400">
            <th className="pb-3 font-medium">Symbol</th>
            <th className="pb-3 font-medium">Side</th>
            <th className="pb-3 font-medium text-right">Qty</th>
            <th className="pb-3 font-medium text-right">Entry</th>
            <th className="pb-3 font-medium text-right">Current</th>
            <th className="pb-3 font-medium text-right">P&L</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
          {positions.map((position) => (
            <tr key={position.id} className="text-sm">
              <td className="py-3 font-medium text-gray-900 dark:text-white">
                {position.symbol}
              </td>
              <td className="py-3">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${position.side === "long" ? "bg-green-100 text-green-700" : "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400"}`}
                >
                  {position.side === "long" ? (
                    <TrendingUp className="w-3 h-3" />
                  ) : (
                    <TrendingDown className="w-3 h-3" />
                  )}
                  {position.side.toUpperCase()}
                </span>
              </td>
              <td className="py-3 text-right text-gray-700 dark:text-slate-300">
                {position.quantity}
              </td>
              <td className="py-3 text-right text-gray-700 dark:text-slate-300">
                ${position.avgEntryPrice.toFixed(2)}
              </td>
              <td className="py-3 text-right text-gray-700 dark:text-slate-300">
                ${position.currentPrice.toFixed(2)}
              </td>
              <td
                className={`py-3 text-right font-medium ${position.unrealizedPL >= 0 ? "text-green-600" : "text-red-600"}`}
              >
                {position.unrealizedPL >= 0 ? "+" : ""}$
                {position.unrealizedPL.toFixed(2)}
                <span className="text-xs ml-1">
                  ({position.unrealizedPLPercent >= 0 ? "+" : ""}
                  {(position.unrealizedPLPercent * 100).toFixed(2)}%)
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrdersTable({ orders }: { orders: Order[] }) {
  if (orders.length === 0) {
    return (
      <div className="text-center py-12">
        <Clock className="w-12 h-12 text-gray-400 dark:text-slate-500 mx-auto mb-4" />
        <p className="text-gray-500 dark:text-slate-400">No open orders</p>
      </div>
    );
  }

  return (
    <div
      className="overflow-x-auto"
      role="region"
      aria-label="Open orders"
      tabIndex={0}
    >
      <table className="w-full">
        <thead>
          <tr className="text-left text-sm text-gray-500 dark:text-slate-400">
            <th className="pb-3 font-medium">Symbol</th>
            <th className="pb-3 font-medium">Type</th>
            <th className="pb-3 font-medium">Side</th>
            <th className="pb-3 font-medium text-right">Qty</th>
            <th className="pb-3 font-medium text-right">Price</th>
            <th className="pb-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
          {orders.map((order) => (
            <tr key={order.id} className="text-sm">
              <td className="py-3 font-medium text-gray-900 dark:text-white">
                {order.symbol}
              </td>
              <td className="py-3 text-gray-700 dark:text-slate-300 capitalize">
                {order.type}
              </td>
              <td className="py-3">
                <span
                  className={`px-2 py-0.5 rounded text-xs font-medium ${order.side === "buy" ? "bg-green-100 text-green-700" : "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400"}`}
                >
                  {order.side.toUpperCase()}
                </span>
              </td>
              <td className="py-3 text-right text-gray-700 dark:text-slate-300">
                {order.quantity}
              </td>
              <td className="py-3 text-right text-gray-700 dark:text-slate-300">
                {order.limitPrice
                  ? `$${order.limitPrice.toFixed(2)}`
                  : "Market"}
              </td>
              <td className="py-3">
                <span className="px-2 py-0.5 bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 rounded text-xs font-medium capitalize">
                  {order.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SignalsTable({ signals }: { signals: Signal[] }) {
  if (signals.length === 0) {
    return (
      <div className="text-center py-12">
        <Zap className="w-12 h-12 text-gray-400 dark:text-slate-500 mx-auto mb-4" />
        <p className="text-gray-500 dark:text-slate-400">No active signals</p>
        <p className="text-sm text-gray-400 dark:text-slate-500 mt-1">
          Signals will appear when trading opportunities are detected
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {signals.map((signal) => (
        <div
          key={signal.id}
          className="flex items-center justify-between p-4 bg-gray-50 dark:bg-slate-700/50 rounded-lg"
        >
          <div className="flex items-center gap-4">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center ${signal.side === "long" ? "bg-green-100" : "bg-red-100 dark:bg-red-900/30"}`}
            >
              {signal.side === "long" ? (
                <TrendingUp className="w-5 h-5 text-green-600 dark:text-green-400" />
              ) : (
                <TrendingDown className="w-5 h-5 text-red-600 dark:text-red-400" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-gray-900 dark:text-white">
                  {signal.symbol}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-medium ${signal.side === "long" ? "bg-green-100 text-green-700" : "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400"}`}
                >
                  {signal.side.toUpperCase()}
                </span>
                <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 rounded text-xs font-medium">
                  {signal.source.toUpperCase()}
                </span>
              </div>
              <div className="text-sm text-gray-500 dark:text-slate-400 mt-1">
                Entry: ${signal.entryPrice?.toFixed(2) || "--"} | SL: $
                {signal.stopLoss?.toFixed(2) || "--"} | TP: $
                {signal.targets?.[0]?.toFixed(2) || "--"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-sm font-medium text-gray-900 dark:text-white">
                {(signal.confidence * 100).toFixed(0)}%
              </div>
              <div className="text-xs text-gray-500 dark:text-slate-400">
                Confidence
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function RiskMonitor({
  metrics,
  failed,
}: {
  metrics: RiskMetrics | null;
  failed: boolean;
}) {
  if (!metrics) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-xl p-5 border border-gray-200 dark:border-slate-700">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Risk Monitor
        </h2>
        {failed ? (
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Your risk figures could not be loaded.
          </p>
        ) : (
          <div
            role="status"
            aria-label="Loading risk figures"
            className="animate-pulse space-y-4"
          >
            <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-3/4" />
            <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-1/2" />
            <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-2/3" />
          </div>
        )}
      </div>
    );
  }

  const riskColor = {
    low: "text-green-600 bg-green-100 dark:bg-green-900/30",
    medium: "text-yellow-600 bg-yellow-100 dark:bg-yellow-900/30",
    high: "text-orange-600 bg-orange-100 dark:bg-orange-900/30",
    critical: "text-red-600 bg-red-100 dark:bg-red-900/30",
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl p-5 border border-gray-200 dark:border-slate-700">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Risk Monitor
        </h2>
        {metrics.riskLevel && (
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold ${riskColor[metrics.riskLevel]}`}
          >
            {metrics.riskLevel.toUpperCase()}
          </span>
        )}
      </div>

      {metrics.riskLevel === null && (
        <p className="mb-4 text-sm text-gray-600 dark:text-slate-300">
          We have no account equity on file, so your risk level, drawdown and
          daily loss limit are not being measured.
        </p>
      )}

      <div className="space-y-4">
        {/* Portfolio Heat */}
        <div>
          <div className="flex justify-between text-sm mb-1">
            <span className="text-gray-600 dark:text-slate-400">
              Portfolio Heat
            </span>
            <span className="font-medium text-gray-900 dark:text-white">
              {metrics.portfolioHeat === null
                ? NOT_MEASURED
                : `${(metrics.portfolioHeat * 100).toFixed(1)}% / ${(metrics.maxHeat * 100).toFixed(0)}%`}
            </span>
          </div>
          {/* Dynamic width requires inline style - Tailwind cannot handle runtime percentages */}
          <div className="h-2 bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                (metrics.heatUtilization ?? 0) > 0.8
                  ? "bg-red-500"
                  : (metrics.heatUtilization ?? 0) > 0.6
                    ? "bg-orange-500"
                    : "bg-green-500"
              }`}
              style={{
                width: `${Math.min((metrics.heatUtilization ?? 0) * 100, 100)}%`,
              }}
            />
          </div>
        </div>

        {/* Drawdown */}
        <div>
          <div className="flex justify-between text-sm mb-1">
            <span className="text-gray-600 dark:text-slate-400">
              Current Drawdown
            </span>
            <span
              className={`font-medium ${(metrics.currentDrawdown ?? 0) > 0.05 ? "text-red-600" : "text-gray-900 dark:text-white"}`}
            >
              {metrics.currentDrawdown === null
                ? NOT_MEASURED
                : `${(metrics.currentDrawdown * 100).toFixed(2)}%`}
            </span>
          </div>
        </div>

        {/* Daily P&L */}
        <div>
          <div className="flex justify-between text-sm">
            <span className="text-gray-600 dark:text-slate-400">Daily P&L</span>
            <span
              className={`font-medium ${amountTone(metrics.dailyPL)}`}
            >
              {signedUsd(metrics.dailyPL)}
              {metrics.dailyPLPercent !== null &&
                ` (${metrics.dailyPLPercent >= 0 ? "+" : ""}${(metrics.dailyPLPercent * 100).toFixed(2)}%)`}
            </span>
          </div>
        </div>

        {/* Kill Switch */}
        {metrics.killSwitch.active && (
          <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
            <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <AlertTriangle className="w-4 h-4" />
              <span className="text-sm font-medium">Kill Switch Active</span>
            </div>
            {metrics.killSwitch.reason && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                {metrics.killSwitch.reason}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
