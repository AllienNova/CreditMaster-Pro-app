/** Backtest Results (app/trading/backtest.tsx), with only the HTTP client mocked. */

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { api } from "../../services/api/client";
import BacktestScreen from "../../../app/trading/backtest";

// Hoisted above the imports by babel-jest.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});

const client = api as unknown as Record<"get" | "post" | "put" | "patch" | "delete", jest.Mock>;
const failed = {
  success: false,
  error: { code: "NETWORK_ERROR", message: "Network request failed" },
};
const pending = () => new Promise<never>(() => undefined);

/** A row as src/app/api/trading/backtest/route.ts saves it. */
const ROW = {
  id: "b1",
  strategy_name: "Moving average cross",
  symbols: ["MSFT"],
  start_date: "2025-01-01T12:00:00Z",
  end_date: "2025-12-31T12:00:00Z",
  initial_capital: 10000,
  total_return: -250,
  annualized_return: -2.5,
  sharpe_ratio: 0.4,
  max_drawdown: 8.25,
  win_rate: 0.45,
  profit_factor: null,
  total_trades: 11,
  created_at: "2026-01-02T12:00:00Z",
};
const rows = (...data: unknown[]) => ({ success: true, data });

describe("Backtest results", () => {
  it("announces loading", () => {
    client.get.mockImplementation(pending);
    render(<BacktestScreen />);
    expect(screen.getByLabelText("Loading backtests")).toBeTruthy();
  });

  it("reads dollars as dollars, percentages as percentages and fractions as fractions", async () => {
    client.get.mockResolvedValue(rows(ROW));
    render(<BacktestScreen />);

    expect(await screen.findByLabelText("Simulated return: -$250.00 (-2.50%)")).toBeTruthy();
    expect(screen.getByLabelText("Largest simulated drop: 8.25%")).toBeTruthy();
    expect(screen.getByLabelText("Symbol: MSFT")).toBeTruthy();
    expect(screen.getByText(/past results do not say how a strategy will do next/)).toBeTruthy();

    const more = screen.getByRole("button", { name: "Show more about Moving average cross" });
    expect(more.props.accessibilityState).toMatchObject({ expanded: false });
    fireEvent.press(more);
    expect(screen.getByLabelText("Trades closed with a gain: 45.0%")).toBeTruthy();
    expect(screen.getByLabelText("Gains divided by losses: Not available")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Show less about Moving average cross" }).props
        .accessibilityState,
    ).toMatchObject({ expanded: true });
  });

  it("doesn't pass off a walk-forward average or its smallest drop as the run's own", async () => {
    client.get.mockResolvedValue(rows({ ...ROW, strategy_name: "Cross (Walk-Forward)" }));
    render(<BacktestScreen />);
    expect(
      await screen.findByLabelText(/^Average simulated return per window: -\$250\.00/),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Largest simulated drop: Not available for walk-forward runs"),
    ).toBeTruthy();
  });

  it("says what a row leaves out", async () => {
    client.get.mockResolvedValue(rows({ id: "b2" }, { id: "b3", symbols: ["AAPL", "MSFT"] }));
    render(<BacktestScreen />);
    expect(await screen.findAllByText("Unnamed strategy")).toHaveLength(2);
    expect(screen.getByLabelText("Symbol: Not available")).toBeTruthy();
    expect(screen.getByLabelText("Symbol: One of AAPL, MSFT")).toBeTruthy();
    expect(screen.queryByText(/\$0\.00/)).toBeNull();
  });

  it("offers the strategies when there are no backtests", async () => {
    client.get.mockResolvedValue(rows());
    render(<BacktestScreen />);
    await screen.findByText("No backtests yet");
    fireEvent.press(screen.getByRole("button", { name: "Browse strategies" }));
    expect(router.push).toHaveBeenCalledWith("/trading/strategies");
  });

  it("never reports a failure as no backtests, and loads again", async () => {
    client.get.mockResolvedValueOnce(failed).mockResolvedValue({ success: true, data: {} });
    render(<BacktestScreen />);
    expect(
      await screen.findByLabelText("We couldn't load your backtests. Network request failed"),
    ).toBeTruthy();
    expect(screen.queryByText("No backtests yet")).toBeNull();

    // An answer in the wrong shape is a failure too.
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/form this app can't read/)).toBeTruthy();

    client.get.mockResolvedValue(rows(ROW));
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Moving average cross")).toBeTruthy();
  });

  it("keeps the list and says it is old when a refresh fails", async () => {
    client.get.mockResolvedValueOnce(rows(ROW)).mockResolvedValue(failed);
    const { UNSAFE_getByType } = render(<BacktestScreen />);
    await screen.findByText("Moving average cross");
    await act(async () => {
      UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(screen.getByText(/This list may be out of date/)).toBeTruthy();
    expect(screen.getByText("Moving average cross")).toBeTruthy();
  });
});
