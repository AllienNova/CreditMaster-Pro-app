/**
 * The account facts the compliance gates judge an order by, read by the server.
 * The orders route took them from the request body: a client could claim any
 * equity, and a market order was sized at a price of 0.
 */

import { marketDataService } from "@/lib/investments/market-data-service";
import { isHoliday } from "@/lib/trading/calendar/market-calendar";
import { AssetType } from "@/lib/investments/types/market-data.types";
import type {
  PaperAccount,
  PaperTrade,
  PaperTradingEngine,
} from "@/lib/trading/paper/PaperTradingEngine";
import type { OrderRequest } from "./order-types";

const DAY_MS = 24 * 60 * 60 * 1000;
/** FINRA 4210 counts day trades over five sessions, today's included. */
const DAY_TRADE_SESSIONS = 5;
/** Five sessions fit in this many days around any run of market holidays. */
const LOOKBACK_DAYS = 14;
const MAX_TRADES_READ = 1000;

const marketDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
});
const marketWeekday = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
});

function isSession(date: Date): boolean {
  return (
    !["Sat", "Sun"].includes(marketWeekday.format(date)) && !isHoliday(date)
  );
}

/** The market days (YYYY-MM-DD, New York) the day-trade count covers. */
export function recentSessions(now: Date): Set<string> {
  const sessions = new Set<string>();
  for (let back = 0; back <= LOOKBACK_DAYS; back += 1) {
    const day = new Date(now.getTime() - back * DAY_MS);
    if (isSession(day)) sessions.add(marketDay.format(day));
    if (sessions.size === DAY_TRADE_SESSIONS) break;
  }
  return sessions;
}

export interface PreTradeFacts {
  price: number;
  accountEquity: number;
  dayTradesInWindow: number;
}

/** Same-day round trips: a buy and a sell of one symbol on one market day. */
export function countDayTrades(
  trades: Pick<PaperTrade, "symbol" | "side" | "executedAt">[],
  sessions: Set<string>,
): number {
  const days = new Map<string, { buy: number; sell: number }>();
  for (const trade of trades) {
    const date = marketDay.format(trade.executedAt);
    if (!sessions.has(date)) continue;
    const key = `${trade.symbol}|${date}`;
    const day = days.get(key) ?? { buy: 0, sell: 0 };
    day[trade.side] += 1;
    days.set(key, day);
  }
  return [...days.values()].reduce(
    (total, { buy, sell }) => total + Math.min(buy, sell),
    0,
  );
}

/**
 * The highest price the order could be worth. A limit far below the market
 * must not make a large order look small.
 */
async function readSizingPrice(order: OrderRequest): Promise<number> {
  const quote = await marketDataService.getQuote(order.symbol, AssetType.STOCK);
  if (!Number.isFinite(quote.price) || quote.price <= 0) {
    throw new Error(`No usable price for ${order.symbol}`);
  }
  return Math.max(quote.price, order.limitPrice ?? 0, order.stopPrice ?? 0);
}

/** Throws when a figure cannot be read; the caller must then block the order. */
export async function readPreTradeFacts(
  engine: PaperTradingEngine,
  account: PaperAccount,
  order: OrderRequest,
): Promise<PreTradeFacts> {
  const now = new Date();
  // One day more than the scan, so the oldest session is read whole.
  const since = new Date(now.getTime() - (LOOKBACK_DAYS + 1) * DAY_MS);
  const [price, trades] = await Promise.all([
    readSizingPrice(order),
    engine.getTrades(account.id, since, undefined, MAX_TRADES_READ),
  ]);
  if (trades.length >= MAX_TRADES_READ) {
    throw new Error("Too many recent trades to count day trades reliably");
  }
  return {
    price,
    accountEquity: account.totalValue,
    dayTradesInWindow: countDayTrades(trades, recentSessions(now)),
  };
}
