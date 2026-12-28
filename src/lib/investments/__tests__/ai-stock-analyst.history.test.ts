const mockHistory = jest.fn();
jest.mock("../market-data-service", () => ({
  marketDataService: { getHistory: () => mockHistory() },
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
