/**
 * Trading (app/trading/index.tsx), with only the HTTP client and the order
 * sheet mocked. Each part must fail on its own and never as an empty account.
 */

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { api } from "../../services/api/client";
import { useAuthStore } from "../../store/authStore";
import TradingDashboard from "../../../app/trading/index";

// Hoisted above the imports by babel-jest.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});
jest.mock("../../components/trading/OrderEntrySheet", () => ({
  OrderEntrySheet: "OrderEntrySheet",
}));

const client = api as unknown as Record<"get" | "post" | "put" | "patch" | "delete", jest.Mock>;
const failed = {
  success: false,
  error: { code: "NETWORK_ERROR", message: "Network request failed" },
};
const pending = () => new Promise<never>(() => undefined);
const position = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  userId: "me",
  symbol: "MSFT",
  side: "long",
  quantity: 2,
  avgEntryPrice: 100,
  currentPrice: 90,
  marketValue: 180,
  unrealizedPL: -20,
  unrealizedPLPercent: -0.1,
  ...over,
});
const METRICS = {
  canTrade: true,
  blockReasons: [],
  openPositions: 1,
  portfolioHeat: 0.02,
  maxHeat: 0.06,
  dailyPL: 4321,
};
const signal = { id: "s1", symbol: "NVDA", side: "short", type: "exit", confidence: 0.9 };
const ok = (data: unknown) => ({ success: true, data });

const serve = (over: Record<string, unknown> = {}) => {
  const answers: Record<string, unknown> = {
    positions: ok({ openPositions: [position()] }),
    risk: ok(METRICS),
    signals: ok({ signals: [signal] }),
    orders: ok({ orders: [], openOrders: [{ id: "o1" }] }),
    ...over,
  };
  client.get.mockImplementation((path: string) =>
    Promise.resolve(answers[path.split("/")[2].split("?")[0]]),
  );
};

beforeEach(() => {
  useAuthStore.setState({ user: { id: "me" } as never });
});

describe("Trading summary", () => {
  it("announces each part that is loading", () => {
    client.get.mockImplementation(pending);
    render(<TradingDashboard />);
    expect(screen.getByLabelText("Loading your positions")).toBeTruthy();
    expect(screen.getByLabelText("Checking your risk limits")).toBeTruthy();
  });

  it("totals this user's positions only, with a loss written as a loss", async () => {
    serve({
      positions: ok({
        openPositions: [position(), position({ id: "p2", userId: "someone", symbol: "TSLA" })],
      }),
    });
    render(<TradingDashboard />);
    expect(await screen.findByLabelText("Value of open positions: $180.00")).toBeTruthy();
    expect(screen.getByLabelText("Unrealized gain or loss: -$20.00")).toBeTruthy();
    expect(screen.getByLabelText("MSFT, long, 2 shares: -$20.00 (-10.00%)")).toBeTruthy();
    expect(screen.queryByText(/TSLA/)).toBeNull();
    // The server's "today" figure is not this user's.
    expect(screen.queryByText(/4,321|Today/)).toBeNull();
    expect(screen.getByLabelText("Money at risk to stop losses: 2.0% of 6.0% allowed")).toBeTruthy();
    expect(screen.getByLabelText("NVDA: Short exit")).toBeTruthy();
    expect(screen.getByText("You have 1 open order.")).toBeTruthy();
  });

  it("hides the heat when the server counted other positions", async () => {
    serve({ risk: ok({ ...METRICS, openPositions: 7 }) });
    render(<TradingDashboard />);
    await screen.findByText("MSFT, long, 2 shares");
    expect(screen.queryByText("Money at risk to stop losses")).toBeNull();
  });

  it.each([
    [["Daily loss limit reached"], "Trading is blocked. Daily loss limit reached"],
    [[], "Trading is blocked. The server gave no reason."],
  ])("passes on that trading is blocked (%j)", async (blockReasons, text) => {
    serve({ risk: ok({ ...METRICS, canTrade: false, blockReasons }) });
    render(<TradingDashboard />);
    expect(await screen.findByRole("alert", { name: text })).toBeTruthy();
  });

  it("says nothing is held or ordered only when the server said so", async () => {
    serve({
      positions: ok({ openPositions: [] }),
      signals: ok({ signals: [] }),
      orders: ok({ openOrders: [] }),
    });
    render(<TradingDashboard />);
    expect(await screen.findByText("You have no open positions.")).toBeTruthy();
    expect(screen.getByText("You have no active signals.")).toBeTruthy();
    expect(screen.getByText("You have no open orders.")).toBeTruthy();
  });

  it("reports every failure as one, and loads each again", async () => {
    serve({ positions: failed, risk: failed, signals: ok({}), orders: failed });
    render(<TradingDashboard />);
    expect(await screen.findByText("We couldn't load your positions")).toBeTruthy();
    expect(screen.getByText(/we don't know whether trading is blocked/)).toBeTruthy();
    expect(screen.getByText("We couldn't load your signals.")).toBeTruthy();
    expect(screen.getByText(/We couldn't load your open orders/)).toBeTruthy();
    expect(screen.queryByText(/You have no|\$0\.00/)).toBeNull();

    serve();
    const retries = screen.getAllByRole("button", { name: "Try again" });
    expect(retries).toHaveLength(4);
    await act(async () => retries.forEach((button) => fireEvent.press(button)));
    expect(screen.getByText("MSFT, long, 2 shares")).toBeTruthy();
    expect(screen.queryByText("Try again")).toBeNull();
  });

  it("marks positions as old when a refresh fails", async () => {
    serve();
    const view = render(<TradingDashboard />);
    await screen.findByText("MSFT, long, 2 shares");
    serve({ positions: failed });
    await act(async () => {
      view.UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(screen.getByText(/These may be out of date/)).toBeTruthy();
  });

  it("goes where each button says", async () => {
    serve({
      positions: ok({ openPositions: [1, 2, 3, 4, 5, 6].map((n) => position({ id: `p${n}` })) }),
    });
    render(<TradingDashboard />);
    const visits: [string, string][] = [
      ["View all 6 positions", "/trading/positions"],
      ["View signals (1)", "/trading/signals"],
      ["View open orders", "/trading/orders"],
      ["Risk", "/trading/risk"],
      ["Chart", "/trading/chart"],
    ];
    await screen.findByText("View all 6 positions");
    for (const [name, route] of visits) {
      fireEvent.press(screen.getByRole("button", { name }));
      expect(router.push).toHaveBeenLastCalledWith(route);
    }
  });

  it("opens the order form without sending anything, and reloads after an order", async () => {
    serve();
    const view = render(<TradingDashboard />);
    await screen.findByText("MSFT, long, 2 shares");
    const sheet = () =>
      view.UNSAFE_getByType("OrderEntrySheet" as unknown as React.ComponentType).props;
    expect(sheet().visible).toBe(false);
    fireEvent.press(screen.getByRole("button", { name: "New order" }));
    expect(sheet().visible).toBe(true);
    act(() => sheet().onClose());
    expect(sheet().visible).toBe(false);

    fireEvent.press(screen.getByRole("button", { name: "New order" }));
    const before = client.get.mock.calls.length;
    await act(async () => sheet().onOrderCreated());
    expect(sheet().visible).toBe(false);
    expect(client.get.mock.calls.length).toBe(before + 4);
    expect(client.post).not.toHaveBeenCalled();
  });
});

it("says risk is not measured when there is no account equity", async () => {
  serve({ risk: ok({ ...METRICS, portfolioHeat: null }) });
  render(<TradingDashboard />);
  expect(await screen.findByLabelText(/: Not measured$/)).toBeTruthy();
});
