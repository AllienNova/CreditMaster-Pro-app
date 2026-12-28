/**
 * Real price bars for the trading charts, and the indicators worked out from
 * them. The source is GET /api/investments/historical/[symbol], which answers
 * from the market data provider or fails; it never fills in a price. The
 * charts used to draw a Math.random() walk under the name of a real company.
 */

import api from "../../services/api/client";
import type { ApiResponse } from "../../services/api/types";
import type { OHLCV } from "../charts/CandlestickChart";
import type { RSIData } from "../charts/RSIChart";
import type { MACDData } from "../charts/MACDChart";
import { isNumber } from "./tradingFormat";

/** No 4 hour bar: the provider has none, and the web chart leaves it out too. */
export const TIMEFRAMES = [
  { value: "1m", label: "1 min", interval: "1MIN", days: 1 },
  { value: "5m", label: "5 min", interval: "5MIN", days: 5 },
  { value: "15m", label: "15 min", interval: "15MIN", days: 10 },
  { value: "1h", label: "1 hour", interval: "1HOUR", days: 30 },
  { value: "1d", label: "1 day", interval: "1DAY", days: 300 },
  { value: "1w", label: "1 week", interval: "1WEEK", days: 1095 },
] as const;

export type Timeframe = (typeof TIMEFRAMES)[number]["value"];

/** The symbols the route accepts (src/lib/validation on the web side). */
const SYMBOL = /^[A-Z0-9.-]{1,15}$/;

/** The symbol as the server expects it, or null when it can't be one. */
export function toSymbol(input: string): string | null {
  const symbol = input.trim().toUpperCase();
  return SYMBOL.test(symbol) ? symbol : null;
}

function toBar(row: unknown): OHLCV | null {
  if (typeof row !== "object" || row === null) return null;
  const { timestamp, open, high, low, close, volume } = row as Record<string, unknown>;
  const time =
    typeof timestamp === "string" || typeof timestamp === "number"
      ? new Date(timestamp).getTime()
      : NaN;
  if (![time, open, high, low, close].every(isNumber)) return null;
  return {
    timestamp: time,
    open: open as number,
    high: high as number,
    low: low as number,
    close: close as number,
    volume: isNumber(volume) ? volume : 0,
  };
}

/** Bars oldest first. An answer without a list of bars is a failure, not an empty chart. */
export async function loadPriceHistory(
  symbol: string,
  timeframe: Timeframe,
): Promise<ApiResponse<OHLCV[]>> {
  const { interval, days } = TIMEFRAMES.find((t) => t.value === timeframe) ?? TIMEFRAMES[4];
  const res = await api.get<{ data?: unknown }>(
    `/investments/historical/${encodeURIComponent(symbol)}?interval=${interval}&limit=${days}`,
  );
  if (!res.success) {
    return { success: false, error: res.error, message: res.message };
  }
  const rows = res.data?.data;
  if (!Array.isArray(rows)) {
    return { success: false, message: "The price history came back in a form this app can't read." };
  }
  const bars = rows
    .map(toBar)
    .filter((bar): bar is OHLCV => bar !== null)
    .sort((a, b) => a.timestamp - b.timestamp);
  return { success: true, data: bars };
}

/** Relative strength over the last `period` changes, using simple averages. */
export function calculateRSI(data: OHLCV[], period = 14): RSIData[] {
  const result: RSIData[] = [];
  for (let end = period; end < data.length; end++) {
    let gain = 0;
    let loss = 0;
    for (let i = end - period + 1; i <= end; i++) {
      const change = data[i].close - data[i - 1].close;
      if (change > 0) gain += change;
      else loss -= change;
    }
    // No movement at all is neither strong nor weak.
    const value = gain + loss === 0 ? 50 : (gain / (gain + loss)) * 100;
    result.push({ timestamp: data[end].timestamp, value });
  }
  return result;
}

function ema(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const weight = 2 / (period + 1);
  const result = [values.slice(0, period).reduce((a, b) => a + b, 0) / period];
  for (const value of values.slice(period)) {
    const last = result[result.length - 1];
    result.push((value - last) * weight + last);
  }
  return result;
}

/** MACD (12, 26, 9). Empty until there are 34 bars to work it out from. */
export function calculateMACD(data: OHLCV[]): MACDData[] {
  const [fast, slow, signal] = [12, 26, 9];
  if (data.length < slow + signal - 1) return [];
  const closes = data.map((bar) => bar.close);
  const fastLine = ema(closes, fast);
  const line = ema(closes, slow).map((value, i) => fastLine[i + slow - fast] - value);
  return ema(line, signal).map((signalValue, i) => {
    const macd = line[i + signal - 1];
    return {
      timestamp: data[i + slow + signal - 2].timestamp,
      macd,
      signal: signalValue,
      histogram: macd - signalValue,
    };
  });
}
