/**
 * Live Orders (app/trading/orders.tsx), driven through the real store and API
 * wrappers, with only the HTTP client mocked.
 *
 * After a live order that couldn't be confirmed, the order sheet tells the
 * user to check their orders, and this is the list they check. It used to
 * read "You haven't placed any orders yet" whenever its load failed: the
 * store ignored answered failures and the screen never read the error, so an
 * order that may exist was reported as never placed.
 */

import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react-native";
import { api } from "../../services/api/client";
import { useTradingStore } from "../../store/tradingStore";
import OrdersScreen from "../../../app/trading/orders";

// Hoisted above the imports by babel-jest.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});

const client = api as unknown as Record<"get" | "post" | "delete", jest.Mock>;

const ORDER = {
  id: "ord-1",
  symbol: "AAPL",
  side: "buy",
  type: "market",
  quantity: 1,
  status: "pending",
  timeInForce: "day",
  createdAt: "2026-10-23T22:00:00Z",
};
const answered = (orders: unknown[]) => ({
  success: true,
  data: { orders, openOrders: orders },
});
const failed = {
  success: false,
  error: { code: "NETWORK_ERROR", message: "Network request failed" },
};

/** A request that never answers. */
const pending = () => new Promise<never>(() => undefined);

const NO_ORDERS = "You haven't placed any orders yet";
const COULD_NOT_LOAD = "Couldn't load your orders";
const OUT_OF_DATE = "Couldn't reload your orders. This list may be out of date.";

beforeEach(() => {
  useTradingStore.getState().reset();
});

describe("Live orders: what the list may say", () => {
  it("says it couldn't load, never that no order was placed", async () => {
    client.get.mockResolvedValue(failed);

    render(<OrdersScreen />);

    expect(await screen.findByRole("alert", { name: COULD_NOT_LOAD })).toBeTruthy();
    expect(screen.getByText("This list can't show what's been placed until it loads.")).toBeTruthy();
    expect(screen.queryByText(NO_ORDERS)).toBeNull();
    expect(screen.queryByText("No Orders")).toBeNull();
  });

  it("loads again on Try Again and shows what the server holds", async () => {
    client.get.mockResolvedValueOnce(failed).mockResolvedValueOnce(answered([ORDER]));
    render(<OrdersScreen />);
    await screen.findByText(COULD_NOT_LOAD);

    fireEvent.press(screen.getByRole("button", { name: "Try Again" }));

    expect(await screen.findByText("AAPL")).toBeTruthy();
    expect(screen.queryByText(COULD_NOT_LOAD)).toBeNull();
    expect(client.get).toHaveBeenCalledTimes(2);
  });

  it("shows loading in place of the failure while Try Again loads", async () => {
    client.get.mockResolvedValueOnce(failed).mockReturnValueOnce(pending());
    render(<OrdersScreen />);
    await screen.findByText(COULD_NOT_LOAD);

    fireEvent.press(screen.getByRole("button", { name: "Try Again" }));

    expect(await screen.findByText("Loading orders...")).toBeTruthy();
    expect(screen.queryByText(COULD_NOT_LOAD)).toBeNull();
  });

  it("keeps a list it couldn't reload, saying it may be out of date", async () => {
    client.get.mockResolvedValueOnce(answered([ORDER])).mockResolvedValueOnce(failed);
    render(<OrdersScreen />);
    await screen.findByText("AAPL");

    // The reload after an unconfirmed live order.
    await act(async () => {
      useTradingStore.getState().flagUnconfirmedLiveOrder("Buy 1 AAPL");
    });

    expect(await screen.findByRole("alert", { name: OUT_OF_DATE })).toBeTruthy();
    expect(screen.getByText("AAPL")).toBeTruthy();
  });

  it("drops the out-of-date note once a reload answers", async () => {
    client.get
      .mockResolvedValueOnce(answered([ORDER]))
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(answered([ORDER]));
    render(<OrdersScreen />);
    await screen.findByText("AAPL");
    await act(() => useTradingStore.getState().fetchOrders());
    await screen.findByText(OUT_OF_DATE);

    fireEvent.press(screen.getByRole("button", { name: "Try Again" }));

    await act(() => Promise.resolve());
    expect(screen.queryByText(OUT_OF_DATE)).toBeNull();
    expect(screen.getByText("AAPL")).toBeTruthy();
  });

  it("says there are no orders when the server answers none", async () => {
    client.get.mockResolvedValue(answered([]));

    render(<OrdersScreen />);

    expect(await screen.findByText(NO_ORDERS)).toBeTruthy();
    expect(screen.getByText("No Orders")).toBeTruthy();
  });

  it("treats a list no load has started for as loading", () => {
    // The screen's first frame, before its mount effect starts the load.
    const fetchOrders = useTradingStore.getState().fetchOrders;
    useTradingStore.setState({ fetchOrders: () => Promise.resolve() });
    try {
      render(<OrdersScreen />);

      expect(screen.getByText("Loading orders...")).toBeTruthy();
      expect(screen.queryByText(NO_ORDERS)).toBeNull();
    } finally {
      // The screen reads the whole store, so restoring it re-renders.
      act(() => useTradingStore.setState({ fetchOrders }));
    }
  });

  it("says it is loading, not that there are none, until the first answer", () => {
    client.get.mockReturnValue(pending());

    render(<OrdersScreen />);

    expect(screen.getByText("Loading orders...")).toBeTruthy();
    expect(screen.queryByText(NO_ORDERS)).toBeNull();
  });
});
