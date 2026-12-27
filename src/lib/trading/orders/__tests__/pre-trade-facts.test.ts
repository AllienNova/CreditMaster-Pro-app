import { countDayTrades, recentSessions } from "../pre-trade-facts";

jest.mock("@/lib/investments/market-data-service", () => ({
  marketDataService: { getQuote: jest.fn() },
}));

const at = (iso: string) => new Date(iso);

describe("recentSessions", () => {
  it("covers five sessions across a weekend and a holiday", () => {
    // Christmas 2026 is a Friday, so the window still reaches Dec 23.
    expect([...recentSessions(at("2026-12-30T17:00:00Z"))]).toEqual([
      "2026-12-30",
      "2026-12-29",
      "2026-12-28",
      "2026-12-24",
      "2026-12-23",
    ]);
  });

  it("uses the New York date, not the UTC one", () => {
    const sessions = recentSessions(at("2026-12-23T02:00:00Z"));
    expect(sessions.has("2026-12-22")).toBe(true);
    expect(sessions.has("2026-12-23")).toBe(false);
  });
});

describe("countDayTrades", () => {
  const sessions = new Set(["2026-12-22", "2026-12-23"]);
  const trade = (symbol: string, side: "buy" | "sell", iso: string) => ({
    symbol,
    side,
    executedAt: at(iso),
  });

  it("counts a buy and a sell of one symbol on one day", () => {
    const trades = [
      trade("A", "buy", "2026-12-22T15:00:00Z"),
      trade("A", "sell", "2026-12-22T16:00:00Z"),
      trade("A", "buy", "2026-12-22T17:00:00Z"),
    ];
    expect(countDayTrades(trades, sessions)).toBe(1);
  });

  it("does not pair different symbols, different days or older sessions", () => {
    const trades = [
      trade("A", "buy", "2026-12-22T15:00:00Z"),
      trade("A", "sell", "2026-12-23T15:00:00Z"),
      trade("B", "sell", "2026-12-22T15:00:00Z"),
      trade("C", "buy", "2026-12-15T15:00:00Z"),
      trade("C", "sell", "2026-12-15T16:00:00Z"),
    ];
    expect(countDayTrades(trades, sessions)).toBe(0);
  });
});
