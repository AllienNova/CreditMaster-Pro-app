const mockHistory = jest.fn();
const mockQuote = jest.fn();
jest.mock("../market-data-service", () => ({
  marketDataService: {
    getHistory: () => mockHistory(),
    getQuote: () => mockQuote(),
  },
}));
jest.mock("../../model-router", () => ({ getModelRouter: jest.fn(), TaskType: {} }));

import { AIStockAnalystService } from "../ai-stock-analyst";

interface HistoryReader {
  getHistoricalData(symbol: string, interval: string, periods: number): Promise<{ data: { close: number }[] }>;
}

it("reads the latest prices, oldest first, whichever order they arrive in", async () => {
  const bar = (day: number) => ({
    timestamp: `2026-12-0${day}T00:00:00Z`,
    open: day,
    high: day,
    low: day,
    close: day,
    volume: 1,
  });
  mockHistory.mockResolvedValue({ data: [bar(4), bar(3), bar(2), bar(1)] });
  const reader = new AIStockAnalystService() as unknown as HistoryReader;
  const { data } = await reader.getHistoricalData("AAPL", "1d", 2);
  expect(data.map(({ close }) => close)).toEqual([3, 4]);
});

interface QuoteReader {
  getStockQuote(symbol: string): Promise<Record<string, unknown> | null>;
}

it.each([
  [{ avgVolume: 900, week52High: 120, week52Low: 80 }, 900, 120, 80],
  [{ avgVolume: null, week52High: null, week52Low: null }, 0, 0, 0],
])("maps the figures a provider leaves out: %j", async (figures, avgVolume, week52High, week52Low) => {
  mockQuote.mockResolvedValue({
    symbol: "AAPL",
    price: 100,
    timestamp: "2026-12-04T00:00:00Z",
    ...figures,
  });
  const reader = new AIStockAnalystService() as unknown as QuoteReader;
  expect(await reader.getStockQuote("AAPL")).toMatchObject({
    price: 100,
    avgVolume,
    week52High,
    week52Low,
  });
});
