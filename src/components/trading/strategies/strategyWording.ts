/**
 * A strategy's rules and limits as sentences. `config` is free-form JSON saved
 * by whoever wrote the strategy, so a rule that can't be read is said to be so.
 */

const OPERATORS: Record<string, string> = {
  gt: "is above",
  lt: "is below",
  gte: "is at least",
  lte: "is at most",
  eq: "equals",
  crosses_above: "crosses above",
  crosses_below: "crosses below",
};

const NAMES: Record<string, string> = {
  close: "Closing price",
  open: "Opening price",
  high: "Day's high",
  low: "Day's low",
  volume: "Shares traded",
  volume_ratio: "Shares traded against the 20-day average",
  gap_percent: "Gap between the open and the last close",
  macd: "MACD",
  macd_signal: "MACD signal line",
  macd_histogram: "MACD histogram",
  bb_upper: "Upper Bollinger band",
  bb_middle: "Middle Bollinger band",
  bb_lower: "Lower Bollinger band",
};

const FAMILIES: Record<string, string> = {
  sma: "average price",
  ema: "weighted average price",
  rsi: "RSI",
  atr: "average daily range",
};

const HOLDING_TIMES: Record<string, string> = {
  intraday: "Holds for hours",
  swing: "Holds for days to weeks",
  weekly: "Holds for weeks",
  position: "Holds for weeks to months",
};

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function indicatorName(key: string): string {
  if (NAMES[key]) return NAMES[key];
  const [, family, period] = /^([a-z]+)_(\d+)$/.exec(key) ?? [];
  return FAMILIES[family] ? `${period}-day ${FAMILIES[family]}` : key.replace(/_/g, " ");
}

const sentenceCase = (key: string): string => {
  const words = key.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function categoryName(category: string): string {
  return category === "pctt" ? "Trend pullback" : sentenceCase(category);
}

export function holdingTime(timeframe: string): string {
  return HOLDING_TIMES[timeframe] ?? sentenceCase(timeframe);
}

function comparedWith(indicator: string, value: number | string): string {
  if (typeof value === "string") {
    const name = indicatorName(value);
    return `the ${/^(MACD|RSI)/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1)}`;
  }
  if (indicator === "volume_ratio") return `${value} times`;
  return indicator === "gap_percent" ? `${value}%` : String(value);
}

export function describeRule(rule: unknown): string {
  const { indicator, operator, value, params } = (rule ?? {}) as Record<string, unknown>;
  const words = typeof operator === "string" ? OPERATORS[operator] : undefined;
  if (typeof indicator !== "string" || !words || !(isNumber(value) || typeof value === "string")) {
    return "A rule we can't read";
  }
  // "rsi" with { period: 7 } and "rsi_7" are the same indicator.
  const period = (params as Record<string, unknown> | undefined)?.period;
  const key = FAMILIES[indicator] ? `${indicator}_${period ?? 14}` : indicator;
  return `${indicatorName(key)} ${words} ${comparedWith(indicator, value)}`;
}

/** How far a stop or target sits from its reference price. Null when not set. */
export function describeDistance(setting: unknown): string | null {
  if (!setting || typeof setting !== "object") return null;
  const { type, value } = setting as Record<string, unknown>;
  if (!isNumber(value)) return null;
  switch (type) {
    case "percent":
      return `${value}%`;
    case "fixed":
      return `$${value}`;
    case "atr":
      return `${value} times the average daily range`;
    case "risk_multiple":
      return `${value} times the stop-loss distance`;
    default:
      return null;
  }
}

/** The limits a backtest applies: src/lib/trading/backtesting/backtest-engine.ts. */
export function describeSizing(config: Record<string, unknown>): string {
  const value = isNumber(config.positionValue) ? config.positionValue : null;
  switch (config.positionSizing) {
    case "risk_based":
      return "Risks 1% of the money per trade, with at most 10% in one position";
    case "percent":
      return `${Math.min(value ?? 10, 10)}% of the money per trade`;
    case "fixed":
      return `$${(value ?? 10_000).toLocaleString("en-US")} per trade`;
    case "kelly":
      return "2.5% of the money per trade";
    default:
      return "Not set";
  }
}
