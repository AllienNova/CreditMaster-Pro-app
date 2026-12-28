const mockGetQuote = jest.fn();
const mockGetHistory = jest.fn();
jest.mock("../market-data-service", () => ({
  marketDataService: {
    getQuote: (...args: unknown[]) => mockGetQuote(...args),
    getHistory: (...args: unknown[]) => mockGetHistory(...args),
  },
}));

import { toHolding } from "../holding-record";
import {
  isPortfolioPeriod,
  readDayChange,
  readPerformanceHistory,
} from "../portfolio-market-data";

const holding = (symbol: string, quantity: number, asset_type = "stock") =>
  toHolding({
    id: symbol,
    user_id: "u1",
    symbol,
    name: symbol,
    asset_type,
    quantity,
    average_cost: 100,
    current_price: null,
    sector: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  });

const bars = (closes: Record<string, number>) => ({
  data: Object.entries(closes).map(([date, close]) => ({
    timestamp: `${date}T00:00:00Z`,
    close,
  })),
});

beforeEach(() => {
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("readDayChange", () => {
  it("adds up each holding's move, stock and coin alike", async () => {
    mockGetQuote.mockImplementation(async (symbol: string) =>
      symbol === "BTC"
        ? { price: 110, change24h: 10 }
        : { change: -1, previousClose: 50 },
    );
    const result = await readDayChange([
      holding("AAPL", 10),
      holding("BTC", 2, "crypto"),
    ]);
    expect(result.dayChange).toBe(10);
    expect(result.dayChangePercent).toBeCloseTo((10 / 700) * 100);
    expect(mockGetQuote).toHaveBeenCalledWith("BTC", "CRYPTO");
  });

  it("is unknown when one holding has no quote, rather than a partial total", async () => {
    mockGetQuote.mockImplementation(async (symbol: string) => {
      if (symbol === "ZZZ") throw new Error("no data");
      return { change: 1, previousClose: 50 };
    });
    expect(
      await readDayChange([holding("AAPL", 1), holding("ZZZ", 1)]),
    ).toEqual({ dayChange: null, dayChangePercent: null });
  });

  it.each([
    ["a bond, which has no quote source", holding("T", 1, "bond"), {}],
    ["a quote with no previous close", holding("AAPL", 1), { change: 1, previousClose: null }],
  ])("is unknown for %s", async (_name, held, quote) => {
    mockGetQuote.mockResolvedValue(quote);
    expect((await readDayChange([held])).dayChange).toBeNull();
  });

  it("is zero for an empty portfolio", async () => {
    expect(await readDayChange([])).toEqual({
      dayChange: 0,
      dayChangePercent: 0,
    });
  });
});

describe("readPerformanceHistory", () => {
  it("starts once every holding has a price and carries closes over shut days", async () => {
    mockGetHistory.mockImplementation(async (symbol: string) =>
      symbol === "BTC"
        ? bars({ "2026-01-01": 5, "2026-01-02": 6, "2026-01-03": 7 })
        : bars({ "2026-01-02": 10 }),
    );
    const result = await readPerformanceHistory(
      [holding("AAPL", 2), holding("BTC", 1, "crypto")],
      "1M",
    );
    expect(result).toEqual({
      performanceDataSource: "live",
      performanceHistory: [
        { date: "2026-01-02", value: 26 },
        { date: "2026-01-03", value: 27 },
      ],
    });
  });

  it.each([
    ["one holding has no history", () => Promise.resolve(bars({}))],
    ["the provider fails", () => Promise.reject(new Error("down"))],
  ])("is unavailable when %s", async (_name, answer) => {
    mockGetHistory.mockImplementation((symbol: string) =>
      symbol === "AAPL" ? Promise.resolve(bars({ "2026-01-02": 1 })) : answer(),
    );
    expect(
      await readPerformanceHistory([holding("AAPL", 1), holding("X", 1)], "1Y"),
    ).toEqual({ performanceHistory: [], performanceDataSource: "unavailable" });
  });

  it("is unavailable for an empty portfolio", async () => {
    const result = await readPerformanceHistory([], "1M");
    expect(result.performanceDataSource).toBe("unavailable");
  });

  it("knows its periods", () => {
    expect(isPortfolioPeriod("1W")).toBe(true);
    expect(isPortfolioPeriod("toString")).toBe(false);
  });
});
