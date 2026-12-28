/**
 * Strategies, the list and one strategy (app/trading/strategies), with only the
 * HTTP client mocked. The rows carry performance fields on purpose: none may
 * reach the screen.
 */

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { api } from "../../services/api/client";
import StrategiesListScreen from "../../../app/trading/strategies/index";
import StrategyDetailScreen from "../../../app/trading/strategies/[id]";

// Hoisted above the imports by babel-jest.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});

let mockParams: { id?: string } = {};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

const client = api as unknown as Record<"get" | "post" | "put" | "patch" | "delete", jest.Mock>;
const failed = {
  success: false,
  error: { code: "NETWORK_ERROR", message: "Network request failed" },
};
const pending = () => new Promise<never>(() => undefined);

const SQUEEZE = {
  id: "s1",
  name: "Band squeeze",
  description: "Trades a breakout from a quiet spell.",
  category: "mean_reversion",
  is_system: true,
  risk_params: {
    riskLevel: "medium",
    timeframe: "1 day",
    indicators: ["RSI", 7],
    idealConditions: ["low_volatility"],
  },
  config: {
    entryRules: [
      { indicator: "RSI", operator: "lt", value: 30, params: { period: 14 } },
      { indicator: "price", operator: "crosses_above", value: "sma_20" },
      { indicator: "RSI", operator: "resembles", value: 3 },
    ],
    exitRules: [],
    stopLoss: { type: "percent", value: 2 },
    takeProfit: { type: "risk_multiple", value: 3 },
  },
  expectedReturn: 24,
  backtest_results: { totalReturn: 91, winRate: 0.88 },
};
const BARE = {
  id: "s2",
  name: "Bare",
  description: null,
  category: "custom",
  is_system: false,
  risk_params: null,
  config: {
    stopLoss: { type: "fixed", value: 1.5 },
    takeProfit: { type: "atr", value: 2 },
    trailingStop: { type: "odd", value: 1 },
  },
};
const ok = (data: unknown) => ({ success: true, data });

beforeEach(() => {
  mockParams = { id: "s1" };
});

describe("Strategies list", () => {
  it("announces loading", () => {
    client.get.mockImplementation(pending);
    render(<StrategiesListScreen />);
    expect(screen.getByLabelText("Loading strategies")).toBeTruthy();
  });

  it("lists what the route sends and no promised return", async () => {
    client.get.mockResolvedValue(ok([SQUEEZE, BARE]));
    render(<StrategiesListScreen />);
    const card = await screen.findByRole("button", {
      name: "Band squeeze. Medium risk. Mean reversion, 1 day. Trades a breakout from a quiet spell.",
    });
    expect(screen.getByRole("button", { name: "Bare. Risk not rated. Custom" })).toBeTruthy();
    expect(screen.queryByText(/expected return|win rate|24|91|88/i)).toBeNull();

    fireEvent.press(card);
    expect(router.push).toHaveBeenCalledWith("/trading/strategies/s1");
  });

  it("filters by risk and by words, and clears both", async () => {
    client.get.mockResolvedValue(ok([SQUEEZE, BARE]));
    render(<StrategiesListScreen />);
    await screen.findByText("Bare");

    fireEvent.press(screen.getByRole("button", { name: "Show medium risk" }));
    expect(
      screen.getByRole("button", { name: "Show medium risk" }).props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(screen.queryByText("Bare")).toBeNull();

    fireEvent.changeText(screen.getByLabelText("Search strategies"), "nothing like it");
    expect(screen.getByText("No strategies match")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Clear search and filter" }));
    expect(screen.getByText("Bare")).toBeTruthy();
    expect(screen.getByText("Band squeeze")).toBeTruthy();
  });

  it("tells an empty library from a failed load", async () => {
    client.get.mockResolvedValueOnce(failed).mockResolvedValueOnce(ok({ strategies: [] }));
    render(<StrategiesListScreen />);
    await screen.findByLabelText("We couldn't load the strategies. Network request failed");
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText(/form this app can't read/);
    expect(screen.queryByText("No strategies yet")).toBeNull();

    client.get.mockResolvedValue(ok([]));
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("No strategies yet");
    fireEvent.press(screen.getByRole("button", { name: "Open paper trading" }));
    expect(router.push).toHaveBeenCalledWith("/trading/paper");
  });

  it("marks the list as old when a refresh fails", async () => {
    client.get.mockResolvedValueOnce(ok([BARE])).mockResolvedValue(failed);
    const view = render(<StrategiesListScreen />);
    await screen.findByText("Bare");
    await act(async () => {
      view.UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(screen.getByText(/This list may be out of date/)).toBeTruthy();
  });
});

describe("One strategy", () => {
  it("announces loading", () => {
    client.get.mockImplementation(pending);
    render(<StrategyDetailScreen />);
    expect(screen.getByLabelText("Loading strategy")).toBeTruthy();
  });

  it("writes out the rules it was sent, and says which it can't read", async () => {
    client.get.mockResolvedValue(ok(SQUEEZE));
    render(<StrategyDetailScreen />);
    expect(await screen.findByRole("header", { name: "Band squeeze" })).toBeTruthy();
    expect(client.get).toHaveBeenCalledWith("/trading/strategies/s1");
    expect(screen.getByText("1. RSI (period 14) is below 30")).toBeTruthy();
    expect(screen.getByText("2. price crosses above 20-day average price")).toBeTruthy();
    expect(screen.getByText("3. A rule this app can't read")).toBeTruthy();
    expect(screen.getByText("No rules were saved.")).toBeTruthy();
    expect(screen.getByLabelText("Indicators: RSI")).toBeTruthy();
    expect(screen.getByLabelText("Written for: Low volatility")).toBeTruthy();
    expect(screen.getByLabelText("Stop loss: 2.00%")).toBeTruthy();
    expect(screen.getByLabelText("Take profit: 3 times the stop loss distance")).toBeTruthy();
    expect(screen.getByLabelText("Trailing stop: None set")).toBeTruthy();
    expect(screen.queryByText(/expected return|win rate|24|91|88/i)).toBeNull();
  });

  it("names the indicators the built-in strategies use", async () => {
    client.get.mockResolvedValue(
      ok({
        ...BARE,
        config: {
          entryRules: [
            { indicator: "close", operator: "lt", value: "bb_lower" },
            { indicator: "rsi_14", operator: "lt", value: 30 },
            { indicator: "rsi_7", operator: "lt", value: 35, params: { period: 7 } },
          ],
        },
      }),
    );
    render(<StrategyDetailScreen />);
    expect(
      await screen.findByText("1. Closing price is below lower Bollinger band"),
    ).toBeTruthy();
    expect(screen.getByText("2. 14-day RSI is below 30")).toBeTruthy();
    expect(screen.getByText("3. 7-day RSI is below 35")).toBeTruthy();
  });

  it("offers paper trading only, and claims no session was started", async () => {
    client.get.mockResolvedValue(ok(BARE));
    render(<StrategyDetailScreen />);
    await screen.findByText("Bare");
    expect(screen.getByLabelText("Risk: Risk not rated")).toBeTruthy();
    expect(screen.getByLabelText("Added by: A member")).toBeTruthy();
    expect(screen.getByLabelText("Stop loss: $1.50")).toBeTruthy();
    expect(screen.getByLabelText("Take profit: 2 times the average true range")).toBeTruthy();
    expect(screen.getByLabelText("Trailing stop: Not available")).toBeTruthy();

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    fireEvent.press(buttons[0]);
    expect(router.push).toHaveBeenCalledWith("/trading/paper");
    expect(client.post).not.toHaveBeenCalled();
  });

  it("explains a missing strategy, and loads again after a failure", async () => {
    client.get
      .mockResolvedValueOnce({ success: false, error: { code: "HTTP_404", message: "x" } })
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok(BARE))
      .mockResolvedValue(failed);
    const view = render(<StrategyDetailScreen />);
    await screen.findByText("It may have been removed or made private.");
    const retry = () => fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    retry();
    await screen.findByText("Network request failed");
    retry();
    await screen.findByText(/form this app can't read/);
    retry();
    await screen.findByText("Bare");
    await act(async () => {
      view.UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(screen.getByText(/It may be out of date/)).toBeTruthy();
  });

  it("asks for a strategy when opened without one", async () => {
    mockParams = {};
    render(<StrategyDetailScreen />);
    expect(await screen.findByText("Open a strategy from the list.")).toBeTruthy();
    expect(client.get).not.toHaveBeenCalled();
  });
});
