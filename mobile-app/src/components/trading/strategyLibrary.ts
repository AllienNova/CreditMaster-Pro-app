/**
 * Strategies as the library route sends them: rows of the strategy_library
 * table (src/app/api/trading/strategies/route.ts). `config` and `risk_params`
 * are free-form JSON written by whoever saved the strategy, so every field in
 * them is checked before it is shown.
 *
 * Both screens used to read `expectedReturn`, `requiredCapital` and `winRate`,
 * none of which the route sends. No strategy has an expected return.
 */

import { api } from "../../services/api/client";
import type { ApiResponse } from "../../services/api/types";
import { isNumber, money, percent, plainWords } from "./tradingFormat";

export const RISK_LEVELS = ["low", "medium", "high"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export interface StrategyRow {
  id: string;
  name: string;
  description: string | null;
  category: string;
  config: Record<string, unknown> | null;
  risk_params: Record<string, unknown> | null;
  is_system: boolean;
}

const UNREADABLE = "The answer came back in a form this app can't read.";

export async function loadStrategies(): Promise<ApiResponse<StrategyRow[]>> {
  const res = await api.get<StrategyRow[]>("/trading/strategies?limit=100");
  return res.success && !Array.isArray(res.data) ? { success: false, message: UNREADABLE } : res;
}

export async function loadStrategy(id: string | undefined): Promise<ApiResponse<StrategyRow>> {
  if (!id) return { success: false, message: "Open a strategy from the list." };
  const res = await api.get<StrategyRow>(`/trading/strategies/${encodeURIComponent(id)}`);
  if (res.success) return res.data?.name ? res : { success: false, message: UNREADABLE };
  return res.error?.code === "HTTP_404"
    ? { success: false, message: "It may have been removed or made private." }
    : res;
}

export function riskLevelOf(row: StrategyRow): RiskLevel | null {
  return RISK_LEVELS.find((level) => level === row.risk_params?.riskLevel) ?? null;
}

export const riskLabel = (level: RiskLevel | null): string =>
  level ? `${plainWords(level)} risk` : "Risk not rated";

export function textOf(row: StrategyRow, key: string): string | null {
  const value = row.risk_params?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

export function listOf(row: StrategyRow, key: string): string[] {
  const value = row.risk_params?.[key];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

const OPERATORS: Record<string, string> = {
  gt: "is above",
  lt: "is below",
  gte: "is at or above",
  lte: "is at or below",
  eq: "equals",
  crosses_above: "crosses above",
  crosses_below: "crosses below",
};

const NAMES: Record<string, string> = {
  close: "Closing price",
  volume_ratio: "Shares traded, as a multiple of the 20-day average,",
  gap_percent: "Gap from the last close to the open, in percent,",
  macd: "MACD",
  macd_signal: "MACD signal line",
  bb_upper: "upper Bollinger band",
  bb_middle: "middle Bollinger band",
  bb_lower: "lower Bollinger band",
};

const FAMILIES: Record<string, string> = {
  sma: "average price",
  ema: "weighted average price",
  rsi: "RSI",
  atr: "average daily range",
};

/** "sma_20" as "20-day average price". A name it doesn't know is left alone. */
function indicatorName(key: string): string {
  const [, family, period] = /^([a-z]+)_(\d+)$/.exec(key) ?? [];
  return NAMES[key] ?? (FAMILIES[family] ? `${period}-day ${FAMILIES[family]}` : key);
}

/** "rsi (period 14) is below 30". A rule that can't be read is said to be so. */
function describeRule(rule: unknown): string {
  const { indicator, operator, value, params } = (rule ?? {}) as Record<string, unknown>;
  const words = typeof operator === "string" ? OPERATORS[operator] : undefined;
  if (typeof indicator !== "string" || !words || !(isNumber(value) || typeof value === "string")) {
    return "A rule this app can't read";
  }
  const settings =
    typeof params === "object" && params !== null && indicatorName(indicator) === indicator
      ? Object.entries(params)
          .map(([key, setting]) => `${plainWords(key).toLowerCase()} ${String(setting)}`)
          .join(", ")
      : "";
  const other = typeof value === "string" ? indicatorName(value) : value;
  return `${indicatorName(indicator)}${settings ? ` (${settings})` : ""} ${words} ${other}`;
}

export function rulesOf(row: StrategyRow, key: "entryRules" | "exitRules"): string[] {
  const rules = row.config?.[key];
  return Array.isArray(rules) ? rules.map(describeRule) : [];
}

/** How far from entry the strategy gets out. Units follow the backtest engine. */
export function exitDistanceOf(
  row: StrategyRow,
  key: "stopLoss" | "takeProfit" | "trailingStop",
): string {
  const setting = row.config?.[key];
  if (setting === undefined || setting === null) return "None set";
  const { type, value } = setting as Record<string, unknown>;
  if (isNumber(value)) {
    if (type === "percent") return percent(value);
    if (type === "fixed") return money(value);
    if (type === "atr") return `${value} times the average true range`;
    if (type === "risk_multiple") return `${value} times the stop loss distance`;
  }
  return "Not available";
}
