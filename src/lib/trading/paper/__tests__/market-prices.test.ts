/**
 * Paper trading fills and values only at real market prices.
 *
 * The engine used to fetch Polygon itself and, whenever that failed (no key,
 * an HTTP error, no results), used `100 + Math.random() * 100` instead: orders
 * filled at an invented price and positions showed an invented P&L. It also
 * filled every limit order at its limit price whether or not the market was
 * there, and stop orders at once. These tests run the real engine against an
 * in-memory database and the platform's market data service (mocked at its
 * module boundary), and check what ends up stored.
 */

import { MarketDataAPIError } from "@/lib/investments/types/market-data.types";
import type { OrderRequest } from "../../orders/order-types";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const mockGetQuote = jest.fn();
jest.mock("@/lib/investments/market-data-service", () => ({
  marketDataService: { getQuote: (...args: unknown[]) => mockGetQuote(...args) },
}));

let mockDb: { from: (table: string) => unknown };
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => mockDb,
}));

jest.mock("@/lib/trading/modes/operating-mode-manager", () => ({
  createOperatingModeManager: () => ({
    recordPaperTrade: async () => ({ success: true }),
    recordActiveDay: async () => ({ success: true }),
  }),
}));

import { PaperTradingEngine, type PaperTradingConfig } from "../PaperTradingEngine";

const NOW = "2026-10-23T12:00:00.000Z";

/** A PostgREST-shaped client over plain arrays: enough of the query builder for the engine. */
function inMemoryDatabase(tables: Tables) {
  let sequence = 0;
  const from = (table: string) => {
    tables[table] ??= [];
    const filters: Array<(row: Row) => boolean> = [];
    let operation: "select" | "insert" | "update" | "delete" = "select";
    let payload: Row | Row[] = {};
    const matching = () => tables[table].filter((row) => filters.every((keep) => keep(row)));
    const run = (): Row[] => {
      if (operation === "insert") {
        const rows = (Array.isArray(payload) ? payload : [payload]).map((values) => ({
          id: `${table}-${++sequence}`,
          created_at: NOW,
          updated_at: NOW,
          ...values,
        }));
        tables[table].push(...rows);
        return rows;
      }
      if (operation === "update") {
        const rows = matching();
        rows.forEach((row) => Object.assign(row, payload));
        return rows;
      }
      if (operation === "delete") {
        const rows = matching();
        tables[table] = tables[table].filter((row) => !rows.includes(row));
        return rows;
      }
      return matching();
    };
    const query: Record<string, unknown> = {
      select: () => query,
      insert: (values: Row | Row[]) => ((operation = "insert"), (payload = values), query),
      update: (values: Row) => ((operation = "update"), (payload = values), query),
      delete: () => ((operation = "delete"), query),
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
      gt: (column: string, value: number) => (filters.push((row) => Number(row[column]) > value), query),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), query),
      gte: () => query,
      lte: () => query,
      order: () => query,
      limit: () => query,
      single: async () => {
        const rows = run();
        return rows.length === 1
          ? { data: rows[0], error: null }
          : { data: null, error: { code: "PGRST116", message: `${rows.length} rows` } };
      },
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve({ data: run(), error: null }).then(resolve, reject),
    };
    return query;
  };
  return { from };
}

function account(): Row {
  return {
    id: "acct-1",
    user_id: "user-1",
    name: "Paper Trading Account",
    initial_balance: 100000,
    cash_balance: 100000,
    buying_power: 100000,
    portfolio_value: 0,
    total_value: 100000,
    day_trade_count: 0,
    is_pdt_restricted: false,
    created_at: NOW,
    updated_at: NOW,
  };
}

function holding(symbol: string, quantity: number, price: number): Row {
  return {
    id: `pos-${symbol}`,
    account_id: "acct-1",
    symbol,
    quantity,
    avg_entry_price: price,
    current_price: price,
    market_value: quantity * price,
    unrealized_pl: 0,
    unrealized_pl_percent: 0,
    realized_pl: 0,
    cost_basis: quantity * price,
    side: "long",
    created_at: NOW,
    updated_at: NOW,
  };
}

function order(overrides: Partial<OrderRequest> = {}): OrderRequest {
  return { symbol: "AAPL", side: "buy", quantity: 10, type: "market", timeInForce: "day", ...overrides };
}

/** Quotes by symbol; an Error entry makes that symbol's lookup fail as the service does. */
function quotes(prices: Record<string, number | Error>) {
  mockGetQuote.mockImplementation(async (symbol: string) => {
    const price = prices[symbol];
    if (price === undefined || price instanceof Error) {
      throw price ?? new MarketDataAPIError(`All providers failed for ${symbol}`, "ALL_PROVIDERS_FAILED", "UnifiedService", false);
    }
    return { symbol, price };
  });
}

function setup(positions: Row[] = [], config: Partial<PaperTradingConfig> = {}) {
  const tables: Tables = {
    paper_accounts: [account()],
    paper_positions: positions,
    paper_orders: [],
    paper_fills: [],
    paper_trades: [],
  };
  mockDb = inMemoryDatabase(tables);
  const engine = new PaperTradingEngine("https://db.test", "service-key", { simulateDelays: false, ...config });
  return { engine, tables, stored: (table: string) => tables[table] };
}

const outage = () =>
  new MarketDataAPIError("All providers failed for AAPL: HTTP 401: Unauthorized", "ALL_PROVIDERS_FAILED", "UnifiedService", false);

describe("PaperTradingEngine prices", () => {
  it("asks the platform's market data service for a stock quote", async () => {
    quotes({ AAPL: 200 });
    const { engine } = setup();

    await engine.placeOrder("acct-1", order());

    expect(mockGetQuote).toHaveBeenCalledWith("AAPL", "STOCK");
  });

  it("refuses an order it cannot price and writes nothing", async () => {
    quotes({ AAPL: outage() });
    const { engine, stored } = setup();

    await expect(engine.placeOrder("acct-1", order())).rejects.toBeInstanceOf(MarketDataAPIError);

    expect(stored("paper_orders")).toHaveLength(0);
    expect(stored("paper_fills")).toHaveLength(0);
    expect(stored("paper_accounts")[0].cash_balance).toBe(100000);
  });

  it.each([0, -5, Number.NaN])("refuses a quote whose price is %p", async (price) => {
    quotes({ AAPL: price });
    const { engine, stored } = setup();

    const placed = engine.placeOrder("acct-1", order());

    await expect(placed).rejects.toMatchObject({ name: "MarketDataAPIError", code: "NO_DATA" });
    expect(stored("paper_orders")).toHaveLength(0);
  });

  it("fills a market order at the quote plus slippage and books it", async () => {
    quotes({ AAPL: 200 });
    const { engine, stored } = setup();

    const filled = await engine.placeOrder("acct-1", order());

    expect(filled.status).toBe("filled");
    expect(filled.filledAvgPrice).toBeCloseTo(200.2, 6);
    const [position] = stored("paper_positions");
    expect(position).toMatchObject({ symbol: "AAPL", quantity: 10 });
    expect(Number(position.avg_entry_price)).toBeCloseTo(200.2, 6);
    const [acct] = stored("paper_accounts");
    expect(Number(acct.cash_balance)).toBeCloseTo(97998, 6);
    expect(Number(acct.total_value)).toBeCloseTo(100000, 6);
  });

  it("counts the commission in the buying-power check, as the fill deducts it", async () => {
    quotes({ AAPL: 200 });
    const { engine, tables, stored } = setup([], { commissionPerTrade: 5 });
    // 10 x 200.2 = 2002 exactly; the commission makes it 2007.
    Object.assign(tables.paper_accounts[0], { cash_balance: 2002, buying_power: 2002, total_value: 2002 });

    await expect(engine.placeOrder("acct-1", order())).rejects.toThrow(
      "Order validation failed: Insufficient buying power. Required: $2007.00, Available: $2002.00",
    );
    expect(stored("paper_orders")).toHaveLength(0);
    expect(Number(stored("paper_accounts")[0].cash_balance)).toBe(2002);
  });

  it("deducts the commission it checked for", async () => {
    quotes({ AAPL: 200 });
    const { engine, stored } = setup([], { commissionPerTrade: 5 });

    await engine.placeOrder("acct-1", order());

    expect(Number(stored("paper_accounts")[0].cash_balance)).toBeCloseTo(100000 - 2002 - 5, 6);
  });

  it("values the other holdings at their current quotes as of the trade", async () => {
    quotes({ AAPL: 200, MSFT: 420 });
    const { engine, stored } = setup([holding("MSFT", 5, 400)]);

    await engine.placeOrder("acct-1", order());

    const [acct] = stored("paper_accounts");
    expect(Number(acct.cash_balance)).toBeCloseTo(97998, 6);
    expect(Number(acct.portfolio_value)).toBeCloseTo(5 * 420 + 2002, 6);
    expect(Number(acct.total_value)).toBeCloseTo(97998 + 5 * 420 + 2002, 6);
  });

  it("keeps a holding at its last mark when its quote fails, so the fill is not interrupted", async () => {
    quotes({ AAPL: 200, MSFT: outage() });
    const { engine, stored } = setup([holding("MSFT", 5, 400)]);

    const filled = await engine.placeOrder("acct-1", order());

    expect(filled.status).toBe("filled");
    const [acct] = stored("paper_accounts");
    expect(Number(acct.cash_balance)).toBeCloseTo(97998, 6);
    expect(Number(acct.portfolio_value)).toBeCloseTo(5 * 400 + 2002, 6);
    expect(Number(acct.total_value)).toBeCloseTo(102000, 6);
  });

  it("refuses a sell of shares it does not hold without asking for a price, when shorts are off", async () => {
    // With short selling on (the default) this sell is a short sale, which
    // needs a price; off, it is refused for certain and market data is moot.
    quotes({ AAPL: outage() });
    const { engine, stored } = setup([], { allowShortSelling: false });

    await expect(engine.placeOrder("acct-1", order({ side: "sell" }))).rejects.toThrow(
      "Order validation failed: Insufficient shares to sell and short selling is disabled",
    );
    expect(mockGetQuote).not.toHaveBeenCalled();
    expect(stored("paper_orders")).toHaveLength(0);
  });

  it("marks an existing holding at its new fill price, so the account is valued at it", async () => {
    quotes({ AAPL: 200 });
    const { engine, stored } = setup([holding("AAPL", 10, 180)]);

    await engine.placeOrder("acct-1", order());

    const [position] = stored("paper_positions");
    expect(position.quantity).toBe(20);
    expect(Number(position.current_price)).toBeCloseTo(200.2, 6);
    const [acct] = stored("paper_accounts");
    // 20 shares at 200.2, not 10 at the old 180 mark plus 10 at 200.2.
    expect(Number(acct.portfolio_value)).toBeCloseTo(20 * 200.2, 6);
  });

  it("refuses a symbol that is not a ticker before asking for a price", async () => {
    quotes({ AAPL: 200 });
    const { engine, stored } = setup();

    await expect(engine.placeOrder("acct-1", order({ symbol: "AAPL/../v3" }))).rejects.toThrow(
      /Order validation failed/,
    );

    expect(mockGetQuote).not.toHaveBeenCalled();
    expect(stored("paper_orders")).toHaveLength(0);
  });
});

describe("PaperTradingEngine limit and stop orders", () => {
  it("refuses a buy limit below the price instead of filling it at the limit", async () => {
    quotes({ AAPL: 200 });
    const { engine, stored } = setup();

    await expect(engine.placeOrder("acct-1", order({ type: "limit", limitPrice: 150 }))).rejects.toThrow(
      /can't fill now/,
    );

    expect(stored("paper_orders")).toHaveLength(0);
    expect(stored("paper_accounts")[0].cash_balance).toBe(100000);
  });

  it.each([
    [250, 200.2],
    [200.1, 200.1],
  ])("fills a buy limit of %p at the market, never above the limit (%p)", async (limitPrice, fill) => {
    quotes({ AAPL: 200 });
    const { engine } = setup();

    const filled = await engine.placeOrder("acct-1", order({ type: "limit", limitPrice }));

    expect(filled.filledAvgPrice).toBeCloseTo(fill, 6);
  });

  it("refuses a sell limit above the price", async () => {
    quotes({ AAPL: 200 });
    const { engine, stored } = setup([holding("AAPL", 10, 180)]);

    await expect(
      engine.placeOrder("acct-1", order({ side: "sell", type: "limit", limitPrice: 250 })),
    ).rejects.toThrow(/can't fill now/);

    expect(stored("paper_positions")[0].quantity).toBe(10);
  });

  it("fills a sell limit at the market, never below the limit", async () => {
    quotes({ AAPL: 200 });
    const { engine, stored } = setup([holding("AAPL", 10, 180)]);

    const filled = await engine.placeOrder("acct-1", order({ side: "sell", type: "limit", limitPrice: 150 }));

    expect(filled.filledAvgPrice).toBeCloseTo(199.8, 6);
    expect(Number(stored("paper_accounts")[0].cash_balance)).toBeCloseTo(100000 + 1998, 6);
  });

  it.each(["stop", "stop_limit", "trailing_stop"] as const)(
    "refuses a %s order rather than filling it at the market",
    async (type) => {
      quotes({ AAPL: 200 });
      const { engine, stored } = setup();

      await expect(
        engine.placeOrder("acct-1", order({ type, stopPrice: 190, limitPrice: 189, trailPercent: 1 })),
      ).rejects.toThrow(/market and limit orders only/);

      expect(stored("paper_orders")).toHaveLength(0);
    },
  );
});

describe("PaperTradingEngine positions", () => {
  it("values a position at the quote", async () => {
    quotes({ AAPL: 210 });
    const { engine } = setup([holding("AAPL", 10, 200)]);

    const [position] = await engine.getPositions("acct-1");

    expect(position.currentPrice).toBe(210);
    expect(position.marketValue).toBe(2100);
    expect(position.unrealizedPL).toBe(100);
    expect(position.unrealizedPLPercent).toBe(5);
  });

  it("does not value a position it cannot price", async () => {
    quotes({ AAPL: outage() });
    const { engine } = setup([holding("AAPL", 10, 200)]);

    await expect(engine.getPositions("acct-1")).rejects.toBeInstanceOf(MarketDataAPIError);
  });
});
