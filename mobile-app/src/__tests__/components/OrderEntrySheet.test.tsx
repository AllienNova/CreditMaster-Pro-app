/**
 * OrderEntrySheet outside paper mode: the order goes to /trading/orders.
 *
 * A trading request is sent once. It is never queued offline or retried: a
 * replayed order would fill later at another price, a retried one could fill
 * twice. And only an answer the server gave for certain (a 4xx, or a 503) is
 * reported as a refusal; a timeout or another 5xx may have gone through, so
 * the sheet says it couldn't confirm the order instead, and no live order is
 * sent from any sheet until the user says they have checked their orders.
 */

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import { api } from "../../services/api/client";
import { NOW_OR_NOT_AT_ALL } from "../../services/api/trading";
import { useTradingStore } from "../../store/tradingStore";
import { OrderEntrySheet } from "../../components/trading/OrderEntrySheet";

// Hoisted above the imports by babel-jest.
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});

const post = (api as unknown as { post: jest.Mock }).post;
const get = (api as unknown as { get: jest.Mock }).get;

const UNCONFIRMED =
  "We couldn't confirm your last order (Buy 5 AAPL). Check your orders before placing another.";

beforeEach(() => {
  useTradingStore.getState().reset();
  // The orders list, reloaded after an unconfirmed live order.
  get.mockResolvedValue({ success: true, data: { orders: [], openOrders: [] } });
});

function renderSheet(props: Partial<React.ComponentProps<typeof OrderEntrySheet>> = {}) {
  const onClose = jest.fn();
  const onOrderCreated = jest.fn();
  render(
    <OrderEntrySheet
      visible
      onClose={onClose}
      onOrderCreated={onOrderCreated}
      {...props}
    />,
  );
  return { onClose, onOrderCreated };
}

/** A limit buy of 5 AAPL at $190 with a $180 stop and a $210 target. */
function fillLimitOrder() {
  fireEvent.changeText(screen.getByPlaceholderText("AAPL"), "aapl");
  fireEvent.changeText(screen.getByPlaceholderText("100"), "5");
  const [limit, stop, target] = screen.getAllByPlaceholderText("0.00");
  fireEvent.changeText(limit, "190");
  fireEvent.changeText(stop, "180");
  fireEvent.changeText(target, "210");
}

describe("OrderEntrySheet — live orders", () => {
  it("sends the order once, with its stop-loss and take-profit, and closes on success", async () => {
    post.mockResolvedValue({ success: true, data: { order: { id: "ord-1" } } });
    const { onClose, onOrderCreated } = renderSheet();

    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));

    await waitFor(() => expect(onOrderCreated).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      "/trading/orders",
      {
        action: "create",
        symbol: "AAPL",
        side: "buy",
        type: "limit",
        quantity: 5,
        limitPrice: 190,
        stopLossPrice: 180,
        takeProfitPrice: 210,
        timeInForce: "day",
      },
      NOW_OR_NOT_AT_ALL,
    );
  });

  it("shows the risk at the stop before the order is sent", () => {
    renderSheet();

    fillLimitOrder();

    expect(screen.getByText("Risk at Stop")).toBeTruthy();
    expect(screen.getByText("$50.00")).toBeTruthy(); // (190 - 180) x 5
    expect(screen.getByText("$950.00")).toBeTruthy(); // 190 x 5
  });

  it("shows the field the server refused", async () => {
    post.mockResolvedValue({
      success: false,
      message: "Validation failed",
      error: {
        code: "HTTP_400",
        message: "Validation failed",
        details: { validation: { errors: [{ message: "Quantity exceeds buying power" }] } },
      },
    });
    const { onClose } = renderSheet();

    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText("Quantity exceeds buying power")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows the server's message when a refusal names no field", async () => {
    post.mockResolvedValue({
      success: false,
      message: "Your plan does not include live trading",
      error: { code: "HTTP_403", message: "Your plan does not include live trading" },
    });
    renderSheet();

    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText("Your plan does not include live trading")).toBeTruthy();
  });

  it.each([
    ["a timeout", { success: false, error: { code: "TIMEOUT", message: "Request timed out" } }],
    ["a 502", { success: false, error: { code: "HTTP_502", message: "Bad gateway" } }],
    ["a gateway's bare 503", { success: false, error: { code: "HTTP_503", message: "Service Unavailable" } }],
    ["a 200 without the created order", { success: true, data: {} }],
  ])("does not call %s a refusal: the order may exist", async (_case, response) => {
    post.mockResolvedValue(response);
    const { onOrderCreated } = renderSheet();

    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText(UNCONFIRMED)).toBeTruthy();
    expect(onOrderCreated).not.toHaveBeenCalled();
  });

  it("sends no other live order, from this sheet or a reopened one, until the user has checked", async () => {
    post.mockResolvedValue({ success: false, error: { code: "TIMEOUT", message: "Request timed out" } });
    const onClose = jest.fn();
    const { rerender } = render(<OrderEntrySheet visible onClose={onClose} />);

    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));
    // Announced, and kept open: a live screen has nowhere else to say it.
    expect(await screen.findByRole("alert", { name: UNCONFIRMED })).toBeTruthy();
    fireEvent.press(screen.getByText("Check your orders first"));
    expect(post).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    rerender(<OrderEntrySheet visible={false} onClose={jest.fn()} />);
    rerender(<OrderEntrySheet visible onClose={jest.fn()} />);
    expect(screen.getByRole("alert", { name: UNCONFIRMED })).toBeTruthy();
    fillLimitOrder();
    fireEvent.press(screen.getByText("Check your orders first"));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("holds every live sheet, on whichever screen it opens", async () => {
    post.mockResolvedValue({ success: false, error: { code: "TIMEOUT", message: "Request timed out" } });
    const first = render(<OrderEntrySheet visible onClose={jest.fn()} />);
    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));
    await screen.findByRole("alert", { name: UNCONFIRMED });
    first.unmount();

    render(<OrderEntrySheet visible onClose={jest.fn()} defaultSymbol="MSFT" />);

    expect(screen.getByRole("alert", { name: UNCONFIRMED })).toBeTruthy();
    expect(screen.getByText("Check your orders first")).toBeTruthy();
  });

  it("sends orders again once the user says they have checked", async () => {
    post
      .mockResolvedValueOnce({ success: false, error: { code: "TIMEOUT", message: "Request timed out" } })
      .mockResolvedValueOnce({ success: true, data: { order: { id: "ord-3" } } });
    const { onOrderCreated } = renderSheet();
    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));
    await screen.findByRole("alert", { name: UNCONFIRMED });

    fireEvent.press(screen.getByRole("button", { name: "I've checked my orders" }));
    expect(screen.queryByText(UNCONFIRMED)).toBeNull();
    fireEvent.press(screen.getByText("Buy AAPL"));

    await waitFor(() => expect(onOrderCreated).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("does not hold a paper sheet for a live order", () => {
    useTradingStore.getState().flagUnconfirmedLiveOrder("Buy 5 AAPL");

    renderSheet({ isPaperTrading: true, defaultSymbol: "AAPL" });

    expect(screen.queryByText(UNCONFIRMED)).toBeNull();
    expect(screen.getByText("Buy AAPL")).toBeTruthy();
  });

  it("lets a refused order be corrected and sent again", async () => {
    post
      .mockResolvedValueOnce({ success: false, message: "Market closed", error: { code: "HTTP_422", message: "Market closed" } })
      .mockResolvedValueOnce({ success: true, data: { order: { id: "ord-2" } } });
    const { onOrderCreated } = renderSheet();

    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));
    await screen.findByText("Market closed");
    fireEvent.press(screen.getByText("Buy AAPL"));

    await waitFor(() => expect(onOrderCreated).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("does not call a failed request a refusal, and reloads the orders it asks the user to check", async () => {
    post.mockRejectedValue(new Error("Network request failed"));
    renderSheet();

    fillLimitOrder();
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText(UNCONFIRMED)).toBeTruthy();
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/trading/orders", undefined);
  });
});

describe("OrderEntrySheet — what it checks before sending", () => {
  it.each([
    ["no symbol", { symbol: "", quantity: "5", limit: "190" }, "Symbol is required"],
    ["no quantity", { symbol: "AAPL", quantity: "0", limit: "190" }, "Valid quantity is required"],
    ["a limit order with no price", { symbol: "AAPL", quantity: "5", limit: "" }, "Valid limit price is required"],
  ])("sends nothing with %s", (_case, input, message) => {
    renderSheet();

    fireEvent.changeText(screen.getByPlaceholderText("AAPL"), input.symbol);
    fireEvent.changeText(screen.getByPlaceholderText("100"), input.quantity);
    fireEvent.changeText(screen.getAllByPlaceholderText("0.00")[0], input.limit);
    fireEvent.press(screen.getByText(input.symbol ? `Buy ${input.symbol}` : "Buy Symbol"));

    expect(screen.getByText(message)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it("estimates a market order only when it knows the price", () => {
    renderSheet();
    fireEvent.changeText(screen.getByPlaceholderText("100"), "4");
    fireEvent.press(screen.getByText("Market"));

    expect(screen.getByText("At market price")).toBeTruthy();
  });

  it("estimates a market order from the price the screen passed in", () => {
    renderSheet({ currentPrice: 25 });
    fireEvent.changeText(screen.getByPlaceholderText("100"), "4");
    fireEvent.press(screen.getByText("Market"));

    expect(screen.getByText("$100.00")).toBeTruthy();
  });
});
