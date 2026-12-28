/** The price chart (app/trading/chart.tsx and TradingChartScreen), HTTP client mocked. */

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { api } from "../../services/api/client";
import ChartRoute from "../../../app/trading/chart";
import { calculateMACD, calculateRSI, toSymbol } from "../../components/trading/priceHistory";

// Hoisted above the imports by babel-jest.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});
let mockParams: { symbol?: string } = {};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: "Screen" },
}));

const client = api as unknown as Record<"get" | "post" | "put" | "patch" | "delete", jest.Mock>;
const failed = {
  success: false,
  error: { code: "NETWORK_ERROR", message: "Network request failed" },
};
const pending = () => new Promise<never>(() => undefined);
const DAY = 86400000;
const bars = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    timestamp: new Date(Date.UTC(2026, 0, 1, 12) + i * DAY).toISOString(),
    open: 100 + i,
    high: 103 + i,
    low: 99 + i,
    close: 101 + i,
    volume: 1000,
  }));
const history = (data: unknown) => ({ success: true, data: { data } });

beforeEach(() => {
  mockParams = {};
});

describe("Price chart", () => {
  it("picks no company for the user, and loads nothing until they do", async () => {
    render(<ChartRoute />);
    expect(screen.getByText("Pick a symbol to chart")).toBeTruthy();
    expect(client.get).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByLabelText("Symbol to chart"), "???");
    fireEvent.press(screen.getByRole("button", { name: "Show chart" }));
    expect(screen.getByText(/Enter a symbol of up to 15/)).toBeTruthy();
    expect(client.get).not.toHaveBeenCalled();

    client.get.mockImplementation(pending);
    fireEvent.changeText(screen.getByLabelText("Symbol to chart"), " msft ");
    fireEvent.press(screen.getByRole("button", { name: "Show chart" }));
    expect(screen.getByLabelText("Loading MSFT prices")).toBeTruthy();
    expect(client.get).toHaveBeenCalledWith(
      expect.stringContaining("/investments/historical/MSFT?interval="),
    );
  });

  it("draws the bars it was sent and describes them", async () => {
    mockParams = { symbol: "MSFT" };
    // Newest first, with one row that can't be drawn.
    client.get.mockResolvedValue(history([...bars(60).reverse(), { timestamp: "x" }, null]));
    render(<ChartRoute />);
    expect(
      await screen.findByLabelText(/^MSFT price chart\. 60 bars from .* Last close \$160\.00\. Highest \$162\.00, lowest \$99\.00\.$/),
    ).toBeTruthy();
    expect(screen.getByLabelText("Change from the bar before: +$1.00 (+0.63%)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(buy|sell)/i })).toBeNull();

    // Every indicator can be turned on.
    await act(async () => screen.getAllByRole("switch").forEach((s) => fireEvent.press(s)));
    expect(screen.getAllByRole("switch").length).toBeGreaterThan(2);
  });

  it("says when there are too few bars for an indicator", async () => {
    mockParams = { symbol: "MSFT" };
    client.get.mockResolvedValue(history(bars(3)));
    render(<ChartRoute />);
    expect(await screen.findByText(/Not enough bars to work out/)).toBeTruthy();
  });

  it("asks for the time frame chosen", async () => {
    mockParams = { symbol: "MSFT" };
    client.get.mockResolvedValue(history(bars(3)));
    render(<ChartRoute />);
    await screen.findByText(/Not enough bars/);
    const chip = screen.getAllByRole("button").find((b) => /1 week/i.test(b.props.accessibilityLabel));
    await act(async () => fireEvent.press(chip!));
    expect(client.get).toHaveBeenLastCalledWith(expect.stringContaining("interval=1WEEK"));
  });

  it("tells no history from a failure, and never draws in its place", async () => {
    mockParams = { symbol: "MSFT" };
    client.get.mockResolvedValueOnce(failed).mockResolvedValueOnce({ success: true, data: {} });
    render(<ChartRoute />);
    await screen.findByLabelText("We couldn't load prices for MSFT. Network request failed");
    expect(screen.queryByLabelText(/price chart/)).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText(/form this app can't read/);
    client.get.mockResolvedValue(history([]));
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No price history for MSFT")).toBeTruthy();
  });
});

describe("Indicators", () => {
  const rising = bars(60).map((bar) => ({ ...bar, timestamp: Date.parse(bar.timestamp) }));

  it("work from the bars alone, and give nothing when there are too few", () => {
    expect(calculateRSI(rising.slice(0, 5))).toEqual([]);
    expect(calculateMACD(rising.slice(0, 30))).toEqual([]);
    // Only gains: RSI is at its top, and the fast average is above the slow one.
    expect(calculateRSI(rising).at(-1)?.value).toBe(100);
    expect(calculateMACD(rising).at(-1)?.macd).toBeGreaterThan(0);
  });

  it("accept only symbols the route accepts", () => {
    expect(toSymbol(" brk.b ")).toBe("BRK.B");
    expect(toSymbol("a/b")).toBeNull();
    expect(toSymbol("")).toBeNull();
  });
});
