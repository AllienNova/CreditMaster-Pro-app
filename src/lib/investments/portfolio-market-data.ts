/**
 * What the market did to a set of holdings: today's change and the value over
 * time. Both answer "unknown" unless every holding has market data, because a
 * total over some of them reads as a figure for all of them.
 */

import { marketDataService } from "./market-data-service";
import { AssetType, TimeInterval } from "./types/market-data.types";
import type {
  AssetType as HoldingAssetType,
  Holding,
  PerformancePoint,
} from "./types/portfolio.types";

const MARKET_ASSET_TYPES: Partial<Record<HoldingAssetType, AssetType>> = {
  stock: AssetType.STOCK,
  etf: AssetType.ETF,
  mutual_fund: AssetType.MUTUAL_FUND,
  crypto: AssetType.CRYPTO,
};

const PERIOD_DAYS = {
  "1W": 7,
  "1M": 30,
  "3M": 90,
  "6M": 180,
  "1Y": 365,
  ALL: 730,
} as const;

export type PortfolioPeriod = keyof typeof PERIOD_DAYS;

export function isPortfolioPeriod(value: string): value is PortfolioPeriod {
  return Object.hasOwn(PERIOD_DAYS, value);
}

export interface DayChange {
  dayChange: number | null;
  dayChangePercent: number | null;
}

const UNKNOWN_DAY_CHANGE: DayChange = {
  dayChange: null,
  dayChangePercent: null,
};

interface PriceMove {
  change: number;
  previousPrice: number;
}

function marketAssetType(holding: Holding): AssetType {
  const assetType = MARKET_ASSET_TYPES[holding.assetType];
  if (!assetType) {
    throw new Error(`No market data source for ${holding.assetType} holdings`);
  }
  return assetType;
}

async function readPriceMove(holding: Holding): Promise<PriceMove> {
  const quote = await marketDataService.getQuote(
    holding.symbol,
    marketAssetType(holding),
  );
  const change = "change24h" in quote ? quote.change24h : quote.change;
  const previousPrice =
    "change24h" in quote ? quote.price - quote.change24h : quote.previousClose;
  if (!Number.isFinite(change) || !(previousPrice > 0)) {
    throw new Error(`Incomplete quote for ${holding.symbol}`);
  }
  return { change, previousPrice };
}

export async function readDayChange(holdings: Holding[]): Promise<DayChange> {
  if (holdings.length === 0) return { dayChange: 0, dayChangePercent: 0 };
  try {
    const moves = await Promise.all(holdings.map(readPriceMove));
    const total = (pick: (move: PriceMove) => number) =>
      moves.reduce((sum, move, i) => sum + pick(move) * holdings[i].shares, 0);
    const dayChange = total((move) => move.change);
    const previousValue = total((move) => move.previousPrice);
    return { dayChange, dayChangePercent: (dayChange / previousValue) * 100 };
  } catch (error) {
    console.warn("Portfolio day change unavailable:", error);
    return UNKNOWN_DAY_CHANGE;
  }
}

type ClosesByDate = Map<string, number>;

async function readCloses(
  holding: Holding,
  days: number,
): Promise<ClosesByDate> {
  const history = await marketDataService.getHistory(
    holding.symbol,
    marketAssetType(holding),
    TimeInterval.ONE_DAY,
    days,
  );
  if (history.data.length === 0) {
    throw new Error(`No price history for ${holding.symbol}`);
  }
  return new Map(
    history.data.map((bar) => [
      new Date(bar.timestamp).toISOString().split("T")[0],
      bar.close,
    ]),
  );
}

/** Values each date, carrying a close forward over days that market was shut. */
function valueOverTime(
  holdings: Holding[],
  closes: ClosesByDate[],
): PerformancePoint[] {
  const dates = [...new Set(closes.flatMap((byDate) => [...byDate.keys()]))];
  const latest: Array<number | undefined> = holdings.map(() => undefined);
  const points: PerformancePoint[] = [];
  for (const date of dates.sort()) {
    closes.forEach((byDate, i) => {
      latest[i] = byDate.get(date) ?? latest[i];
    });
    if (latest.includes(undefined)) continue;
    const value = holdings.reduce(
      (sum, holding, i) => sum + holding.shares * (latest[i] ?? 0),
      0,
    );
    points.push({ date, value: Math.round(value * 100) / 100 });
  }
  return points;
}

export interface PerformanceHistory {
  performanceHistory: PerformancePoint[];
  performanceDataSource: "live" | "unavailable";
}

/** What today's holdings were worth on each past day. */
export async function readPerformanceHistory(
  holdings: Holding[],
  period: PortfolioPeriod,
): Promise<PerformanceHistory> {
  const unavailable: PerformanceHistory = {
    performanceHistory: [],
    performanceDataSource: "unavailable",
  };
  if (holdings.length === 0) return unavailable;
  try {
    const days = PERIOD_DAYS[period];
    const closes = await Promise.all(holdings.map((h) => readCloses(h, days)));
    const performanceHistory = valueOverTime(holdings, closes);
    return performanceHistory.length > 0
      ? { performanceHistory, performanceDataSource: "live" }
      : unavailable;
  } catch (error) {
    console.warn("Portfolio history unavailable:", error);
    return unavailable;
  }
}
