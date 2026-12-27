/**
 * Paper Trading (app/trading/paper.tsx), driven through the real store, API
 * wrappers and order sheet, with only the HTTP client mocked.
 *
 * What it replaced: the screen showed $100,000 on every load, because the
 * account it read has no `balance` or `equity` fields and it fell back to
 * 100000; it never loaded positions or orders; and its order sheet, badged
 * "Paper Trading", posted every order to the live /trading/orders route,
 * which records a pending order and charges a trade credit but never places
 * it anywhere.
 */

import React from "react";
import { Alert, ScrollView } from "react-native";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { api } from "../../services/api/client";
import { NOW_OR_NOT_AT_ALL } from "../../services/api/trading";
import { useTradingStore } from "../../store/tradingStore";
import PaperTradingScreen from "../../../app/trading/paper";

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

const ACCOUNT = {
  id: "acct",
  name: "Paper Trading Account",
  initialBalance: 50000,
  cashBalance: 40000,
  buyingPower: 40000,
  portfolioValue: 12500,
  totalValue: 52500,
  dayTradeCount: 0,
  isPDTRestricted: false,
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-10-20T00:00:00Z",
};
const POSITION = {
  id: "pos-1",
  symbol: "AAPL",
  side: "long",
  quantity: 10,
  avgEntryPrice: 200,
  currentPrice: 210,
  marketValue: 2100,
  costBasis: 2000,
  unrealizedPL: 100,
  unrealizedPLPercent: 5,
  realizedPL: 0,
  createdAt: "2026-10-02T00:00:00Z",
};

const ok = <T,>(data: T) => ({ success: true, data });
const failed = (code: string, message: string, details?: Record<string, unknown>) => ({
  success: false,
  error: { code, message, details },
  message,
});
/** A paper route's 503 for "no price": the client keeps its body in error.details. */
const noPrice = (message: string) =>
  failed("HTTP_503", message, { error: message, code: "MARKET_DATA_UNAVAILABLE" });

/** True whether or not the reload after the action succeeded. */
const CHECK = "Check your account before trying again.";
const UNCONFIRMED_ORDER = `We couldn't confirm this order. ${CHECK}`;

function serve(routes: Record<string, unknown>) {
  client.get.mockImplementation(async (endpoint: string) => {
    if (!(endpoint in routes)) throw new Error(`unexpected GET ${endpoint}`);
    return routes[endpoint];
  });
}

const FILLED_ORDER = {
  id: "ord-1",
  symbol: "AAPL",
  side: "buy",
  type: "market",
  quantity: 10,
  filledQty: 10,
  filledAvgPrice: 200,
  status: "filled",
  timeInForce: "day",
  createdAt: "2026-10-02T00:00:00Z",
};
const OPEN_ORDER = {
  id: "ord 2/x",
  symbol: "MSFT",
  side: "sell",
  type: "limit",
  quantity: 3,
  filledQty: 0,
  limitPrice: 450,
  status: "accepted",
  timeInForce: "day",
  createdAt: "2026-10-03T00:00:00Z",
};

const READY = {
  "/trading/paper": ok(ACCOUNT),
  "/trading/paper/positions": ok([POSITION]),
  "/trading/paper/orders": ok([]),
};

/** Alert.alert stand-in that presses the dialog's destructive button. */
function confirmEveryAlert() {
  return jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
    buttons?.find((button) => button.style === "destructive")?.onPress?.();
  });
}

beforeEach(() => {
  useTradingStore.getState().reset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openOrderSheet() {
  fireEvent.press(await screen.findByLabelText("Place paper order"));
  fireEvent.changeText(screen.getByPlaceholderText("AAPL"), "aapl");
  fireEvent.changeText(screen.getByPlaceholderText("100"), "2");
  fireEvent.press(screen.getByText("Market"));
}

describe("Paper Trading — what the account shows", () => {
  it("shows the account the server returned, not an invented $100,000", async () => {
    serve(READY);

    render(<PaperTradingScreen />);

    expect(await screen.findByText("$52,500.00")).toBeTruthy();
    expect(screen.getByText("+$2,500.00 (+5.00%)")).toBeTruthy();
    expect(screen.getAllByText("$40,000.00")).toHaveLength(2); // cash, buying power
    expect(screen.queryByText("$100,000.00")).toBeNull();
  });

  it("shows a position's P&L percentage as the engine sends it", async () => {
    serve(READY);

    render(<PaperTradingScreen />);

    // unrealizedPLPercent 5 is 5%, not 500%.
    expect(await screen.findByText("+5.00%")).toBeTruthy();
    expect(screen.queryByText("+500.00%")).toBeNull();
  });

  it("says when the account can't be loaded, and loads it on retry", async () => {
    serve({ ...READY, "/trading/paper": failed("HTTP_500", "Service unavailable") });

    render(<PaperTradingScreen />);

    expect(await screen.findByText("Couldn't load paper trading")).toBeTruthy();
    expect(screen.getByText("Service unavailable")).toBeTruthy();
    expect(screen.queryByLabelText("Place paper order")).toBeNull();

    serve(READY);
    fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("$52,500.00")).toBeTruthy();
  });

  it("offers to open an account when there is none, and opens it", async () => {
    serve({ "/trading/paper": ok(null) });
    client.post.mockResolvedValue(ok(ACCOUNT));

    render(<PaperTradingScreen />);

    expect(await screen.findByText("No paper account yet")).toBeTruthy();
    serve(READY);
    fireEvent.press(screen.getByText("Open a Paper Account"));

    expect(await screen.findByText("$52,500.00")).toBeTruthy();
    expect(client.post).toHaveBeenCalledWith("/trading/paper", {}, NOW_OR_NOT_AT_ALL);
  });

  it("keeps the account when positions can't be valued, and says why", async () => {
    const why =
      "Market prices are unavailable right now, so your positions can't be valued. Try again in a few minutes.";
    serve({ ...READY, "/trading/paper/positions": failed("HTTP_503", why) });

    render(<PaperTradingScreen />);

    expect(await screen.findByText("$52,500.00")).toBeTruthy();
    expect(screen.getByText(`${why} Pull down to try again.`)).toBeTruthy();
    expect(screen.queryByText("No Positions")).toBeNull();
  });

  it("names the account's own starting balance before a reset", async () => {
    serve(READY);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByLabelText("Reset paper account"));

    expect(alert.mock.calls[0][1]).toContain("$50,000.00");
  });

  it("keeps a position whose close was refused, says why, and lets the message be dismissed", async () => {
    serve(READY);
    const why = "Market prices are unavailable right now, so the position wasn't closed. Try again in a few minutes.";
    client.post.mockResolvedValue(noPrice(why));
    confirmEveryAlert();

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByLabelText("Close AAPL position"));

    expect(await screen.findByText(why)).toBeTruthy();
    expect(screen.getByText("AAPL")).toBeTruthy();
    expect(client.post).toHaveBeenCalledWith(
      "/trading/paper/positions/close",
      expect.anything(),
      NOW_OR_NOT_AT_ALL,
    );

    fireEvent.press(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText(why)).toBeNull();
  });

  it("shows a loss with its sign", async () => {
    serve({ ...READY, "/trading/paper": ok({ ...ACCOUNT, totalValue: 47500 }) });

    render(<PaperTradingScreen />);

    expect(await screen.findByText("-$2,500.00 (-5.00%)")).toBeTruthy();
  });

  it("shows no percentage for an account with no starting balance to measure it against", async () => {
    serve({
      ...READY,
      "/trading/paper": ok({ ...ACCOUNT, initialBalance: 0, totalValue: 0 }),
    });

    render(<PaperTradingScreen />);

    expect(await screen.findByText("+$0.00")).toBeTruthy();
    expect(screen.queryByText(/Infinity|NaN/)).toBeNull();
  });

  it("reads a dropped connection as a failed load, not as no account", async () => {
    client.get.mockRejectedValue(new Error("Network request failed"));

    render(<PaperTradingScreen />);

    expect(await screen.findByText("Couldn't load paper trading")).toBeTruthy();
    expect(screen.getByText("Network request failed")).toBeTruthy();
    expect(screen.queryByText("No paper account yet")).toBeNull();
  });

  it("says so on the same screen when opening an account can't be confirmed", async () => {
    serve({ "/trading/paper": ok(null) });
    client.post.mockResolvedValue(failed("HTTP_502", "Bad gateway"));

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByText("Open a Paper Account"));

    expect(
      await screen.findByRole("alert", {
        name: `We couldn't confirm your account was created. ${CHECK}`,
      }),
    ).toBeTruthy();
    expect(screen.getByText("No paper account yet")).toBeTruthy();
  });

  it("resets the account when confirmed, then shows what the server now holds", async () => {
    serve(READY);
    client.post.mockResolvedValue(ok(ACCOUNT));
    confirmEveryAlert();

    render(<PaperTradingScreen />);
    await screen.findByText("$52,500.00");
    serve({
      "/trading/paper": ok({ ...ACCOUNT, cashBalance: 50000, buyingPower: 50000, totalValue: 50000 }),
      "/trading/paper/positions": ok([]),
      "/trading/paper/orders": ok([]),
    });
    fireEvent.press(screen.getByLabelText("Reset paper account"));

    expect(await screen.findByText("No Positions")).toBeTruthy();
    expect(screen.getByText("+$0.00 (+0.00%)")).toBeTruthy();
    expect(screen.queryByText("$52,500.00")).toBeNull();
    expect(client.post).toHaveBeenCalledWith("/trading/paper/reset", undefined, NOW_OR_NOT_AT_ALL);
  });

  it("reloads everything on pull-to-refresh", async () => {
    serve(READY);

    render(<PaperTradingScreen />);
    await screen.findByText("$52,500.00");
    serve({ ...READY, "/trading/paper": ok({ ...ACCOUNT, totalValue: 53000 }) });
    const scroll = screen.UNSAFE_getByType(ScrollView);
    await act(async () => {
      await scroll.props.refreshControl.props.onRefresh();
    });

    expect(screen.getByText("$53,000.00")).toBeTruthy();
    expect(screen.queryByText("$52,500.00")).toBeNull();
  });

  it("says it can't read positions the server sent malformed, instead of crashing", async () => {
    serve({ ...READY, "/trading/paper/positions": ok([{ ...POSITION, unrealizedPLPercent: null }]) });

    render(<PaperTradingScreen />);

    expect(await screen.findByText("$52,500.00")).toBeTruthy();
    expect(
      screen.getByText("Your positions came back in a form this app can't read. Pull down to try again."),
    ).toBeTruthy();
  });

  it("holds every action while one is in flight, and marks figures being updated", async () => {
    serve(READY);
    let finish: (value: unknown) => void = () => undefined;
    client.post.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    confirmEveryAlert();

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByLabelText("Close AAPL position"));

    await waitFor(() =>
      expect(screen.getByLabelText("Close AAPL position").props.accessibilityState).toEqual({ disabled: true }),
    );
    expect(screen.getByLabelText("Reset paper account").props.accessibilityState).toEqual({ disabled: true });
    fireEvent.press(screen.getByLabelText("Reset paper account"));
    expect(client.post).toHaveBeenCalledTimes(1);

    let reload: (value: unknown) => void = () => undefined;
    client.get.mockImplementation((endpoint: string) =>
      endpoint === "/trading/paper"
        ? new Promise((resolve) => { reload = resolve; })
        : Promise.resolve(endpoint === "/trading/paper/positions" ? ok([]) : ok([])),
    );
    await act(async () => { finish(ok({ success: true, realizedPL: 100 })); });
    expect(screen.getByText("Updating…")).toBeTruthy();

    await act(async () => { reload(ok(ACCOUNT)); });
    expect(screen.queryByText("Updating…")).toBeNull();
    expect(screen.getByLabelText("Reset paper account").props.accessibilityState).toEqual({ disabled: false });
  });

  it("keeps an unconfirmed close in view when the reload after it fails", async () => {
    serve(READY);
    client.post.mockResolvedValue(failed("TIMEOUT", "Request timed out"));
    confirmEveryAlert();

    render(<PaperTradingScreen />);
    await screen.findByText("$52,500.00");
    serve({ ...READY, "/trading/paper": failed("HTTP_500", "Service unavailable") });
    fireEvent.press(screen.getByLabelText("Close AAPL position"));

    expect(await screen.findByText("Couldn't load paper trading")).toBeTruthy();
    // No claim that an account "below" was reloaded: the reload failed.
    expect(screen.getByText(`We couldn't confirm the position closed. ${CHECK}`)).toBeTruthy();
  });

  it("replaces the last action's message when the user refreshes", async () => {
    serve(READY);
    client.post.mockResolvedValue(failed("HTTP_400", "Order validation failed: Insufficient shares to sell"));
    confirmEveryAlert();

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByLabelText("Close AAPL position"));
    expect(await screen.findByText("Order validation failed: Insufficient shares to sell")).toBeTruthy();
    const scroll = screen.UNSAFE_getByType(ScrollView);
    await act(async () => {
      await scroll.props.refreshControl.props.onRefresh();
    });

    expect(screen.queryByText("Order validation failed: Insufficient shares to sell")).toBeNull();
  });

  it("keeps an unconfirmed close in view when a refresh fails", async () => {
    serve(READY);
    client.post.mockResolvedValue(failed("TIMEOUT", "Request timed out"));
    confirmEveryAlert();
    const warning = `We couldn't confirm the position closed. ${CHECK}`;

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByLabelText("Close AAPL position"));
    expect(await screen.findByText(warning)).toBeTruthy();
    serve({ ...READY, "/trading/paper": failed("NETWORK_ERROR", "Network request failed") });
    await act(async () => {
      await screen.UNSAFE_getByType(ScrollView).props.refreshControl.props.onRefresh();
    });

    expect(screen.getByText("Couldn't load paper trading")).toBeTruthy();
    expect(screen.getByText(warning)).toBeTruthy();
  });

  it("keeps an unconfirmed close in view after a refresh that loads, until it is dismissed", async () => {
    serve(READY);
    client.post.mockResolvedValue(failed("TIMEOUT", "Request timed out"));
    confirmEveryAlert();
    const warning = `We couldn't confirm the position closed. ${CHECK}`;

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByLabelText("Close AAPL position"));
    expect(await screen.findByText(warning)).toBeTruthy();
    await act(async () => {
      await screen.UNSAFE_getByType(ScrollView).props.refreshControl.props.onRefresh();
    });

    expect(screen.getByText("$52,500.00")).toBeTruthy();
    expect(screen.getByText(warning)).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText(warning)).toBeNull();
  });

  it("shows each notice: an unconfirmed close stays above a later refusal", async () => {
    serve({ ...READY, "/trading/paper/orders": ok([OPEN_ORDER]) });
    client.post.mockResolvedValue(failed("TIMEOUT", "Request timed out"));
    client.delete.mockResolvedValue(failed("HTTP_400", "Order not found"));
    confirmEveryAlert();
    const warning = `We couldn't confirm the position closed. ${CHECK}`;

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByLabelText("Close AAPL position"));
    expect(await screen.findByText(warning)).toBeTruthy();
    fireEvent.press(screen.getByText("Orders (1)"));
    fireEvent.press(screen.getByLabelText("Cancel MSFT order"));

    expect(await screen.findByText("Order not found")).toBeTruthy();
    expect(screen.getByText(warning)).toBeTruthy();
  });

  it("lets the message about an unconfirmed new account be dismissed", async () => {
    serve({ "/trading/paper": ok(null) });
    client.post.mockResolvedValue(failed("HTTP_502", "Bad gateway"));
    const message = `We couldn't confirm your account was created. ${CHECK}`;

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByText("Open a Paper Account"));
    expect(await screen.findByText(message)).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Dismiss"));

    expect(screen.queryByText(message)).toBeNull();
    expect(screen.getByText("No paper account yet")).toBeTruthy();
  });

  it("offers a first order when the account holds nothing", async () => {
    serve({ ...READY, "/trading/paper/positions": ok([]) });

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByText("Place Order"));

    expect(screen.getByText("New Order")).toBeTruthy();
  });
});

describe("Paper Trading — orders", () => {
  it("lists each order with how it filled or where it is limited", async () => {
    serve({ ...READY, "/trading/paper/orders": ok([FILLED_ORDER, OPEN_ORDER]) });

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByText("Orders (2)"));

    expect(screen.getByText(/MARKET · 10 shares · filled at \$200\.00/)).toBeTruthy();
    expect(screen.getByText(/LIMIT · 3 shares · limit \$450\.00/)).toBeTruthy();
    // Only an order that can still fill can be cancelled.
    expect(screen.getByLabelText("Cancel MSFT order")).toBeTruthy();
    expect(screen.queryByLabelText("Cancel AAPL order")).toBeNull();
  });

  it("cancels an open order once, by its id, and shows the reloaded list", async () => {
    serve({ ...READY, "/trading/paper/orders": ok([FILLED_ORDER, OPEN_ORDER]) });
    client.delete.mockResolvedValue(ok({ ...OPEN_ORDER, status: "cancelled" }));
    confirmEveryAlert();

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByText("Orders (2)"));
    serve({ ...READY, "/trading/paper/orders": ok([FILLED_ORDER]) });
    fireEvent.press(screen.getByLabelText("Cancel MSFT order"));

    expect(await screen.findByText("Orders (1)")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull(); // confirmed: no warning
    expect(client.delete).toHaveBeenCalledTimes(1);
    expect(client.delete).toHaveBeenCalledWith(
      "/trading/paper/orders?id=ord%202%2Fx",
      NOW_OR_NOT_AT_ALL,
    );
  });

  it("never shows an absent fill price as $0.00", async () => {
    serve({
      ...READY,
      "/trading/paper/orders": ok([{ ...FILLED_ORDER, filledAvgPrice: null, limitPrice: null }]),
    });

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByText("Orders (1)"));

    expect(screen.getByText(/MARKET · 10 shares · market/)).toBeTruthy();
    expect(screen.queryByText(/\$0\.00/)).toBeNull();
  });

  it("says when orders can't be loaded instead of showing none", async () => {
    serve({ ...READY, "/trading/paper/orders": failed("HTTP_500", "Couldn't load your orders.") });

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByText("Orders"));

    expect(screen.getByText("Couldn't load your orders. Pull down to try again.")).toBeTruthy();
    expect(screen.queryByText("No Orders")).toBeNull();
    expect(screen.getByText("Positions (1)")).toBeTruthy();
  });

  it("offers a first order when there are no orders", async () => {
    serve(READY);

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByText("Orders (0)"));
    fireEvent.press(screen.getByText("Place Order"));

    expect(screen.getByText("New Order")).toBeTruthy();
  });
});

describe("Paper Trading — placing an order", () => {
  it("sends the order to the paper engine, never the live orders route, then shows the fill", async () => {
    serve(READY);
    client.post.mockResolvedValue(ok(FILLED_ORDER));

    render(<PaperTradingScreen />);
    await openOrderSheet();
    serve({ ...READY, "/trading/paper/orders": ok([FILLED_ORDER]) });
    fireEvent.press(screen.getByText("Buy AAPL"));

    await waitFor(() =>
      expect(client.post).toHaveBeenCalledWith(
        "/trading/paper/orders",
        { symbol: "AAPL", side: "buy", type: "market", quantity: 2, limitPrice: undefined },
        NOW_OR_NOT_AT_ALL,
      ),
    );
    expect(client.post.mock.calls.some(([endpoint]) => endpoint === "/trading/orders")).toBe(false);
    expect(await screen.findByText("Orders (1)")).toBeTruthy();
    expect(screen.queryByText("New Order")).toBeNull();
  });

  it("offers no stop-loss or take-profit, which the engine would never act on", async () => {
    serve(READY);

    render(<PaperTradingScreen />);
    await openOrderSheet();

    expect(screen.queryByText("Stop Loss (optional)")).toBeNull();
    expect(screen.queryByText("Take Profit (optional)")).toBeNull();
    expect(screen.getByText(/Stop-loss and take-profit orders aren't simulated/)).toBeTruthy();
  });

  it("closes the sheet on an order it can't confirm, and says so above the reloaded orders", async () => {
    serve(READY);
    client.post.mockResolvedValue(failed("TIMEOUT", "Request timed out"));

    render(<PaperTradingScreen />);
    await openOrderSheet();
    serve({ ...READY, "/trading/paper/orders": ok([FILLED_ORDER]) });
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText(UNCONFIRMED_ORDER)).toBeTruthy();
    expect(screen.getByText("Orders (1)")).toBeTruthy();
    expect(screen.queryByText("New Order")).toBeNull();
  });

  // Found on a device: the sheet held the warning, and a failed reload
  // unmounted the sheet with it. The open flag survived, so Try Again
  // reopened a blank sheet with nothing said: an invitation to send it twice.
  it("keeps an unconfirmed order in view when the reload after it fails, and does not reopen the sheet", async () => {
    serve(READY);
    client.post.mockRejectedValue(new Error("Network request failed"));

    render(<PaperTradingScreen />);
    await openOrderSheet();
    serve({ ...READY, "/trading/paper": failed("NETWORK_ERROR", "Network request failed") });
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText("Couldn't load paper trading")).toBeTruthy();
    expect(screen.getByRole("alert", { name: UNCONFIRMED_ORDER })).toBeTruthy();

    serve(READY);
    fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("$52,500.00")).toBeTruthy();
    expect(screen.queryByText("New Order")).toBeNull();
    expect(screen.getByText(UNCONFIRMED_ORDER)).toBeTruthy();
  });

  it("says the order was placed when the reload after it fails, until a reload shows it", async () => {
    serve(READY);
    client.post.mockResolvedValue(ok({ ...FILLED_ORDER }));
    const placed = "The order was placed, but your account couldn't be reloaded. Reload to see it.";

    render(<PaperTradingScreen />);
    await openOrderSheet();
    serve({ ...READY, "/trading/paper": failed("NETWORK_ERROR", "Network request failed") });
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText("Couldn't load paper trading")).toBeTruthy();
    expect(screen.getByRole("alert", { name: placed })).toBeTruthy();

    serve({ ...READY, "/trading/paper/orders": ok([FILLED_ORDER]) });
    fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Orders (1)")).toBeTruthy();
    expect(screen.queryByText(placed)).toBeNull();
  });

  it("sends no order while another paper action is in flight", async () => {
    serve(READY);
    let finishReset: (value: unknown) => void = () => undefined;
    client.post.mockImplementation((endpoint: string) =>
      endpoint === "/trading/paper/reset"
        ? new Promise((resolve) => { finishReset = resolve; })
        : Promise.resolve(ok(FILLED_ORDER)),
    );
    confirmEveryAlert();

    render(<PaperTradingScreen />);
    fireEvent.press(await screen.findByLabelText("Reset paper account"));
    await openOrderSheet();

    const submit = screen.getByRole("button", { name: "Buy AAPL" });
    expect(submit.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    fireEvent.press(submit);
    expect(client.post).toHaveBeenCalledTimes(1);

    await act(async () => { finishReset(ok(ACCOUNT)); });
    fireEvent.press(screen.getByRole("button", { name: "Buy AAPL" }));

    await waitFor(() => expect(client.post).toHaveBeenCalledTimes(2));
    expect(client.post.mock.calls[1][0]).toBe("/trading/paper/orders");
  });

  it("shows the engine's reason when it refuses the order", async () => {
    serve(READY);
    client.post.mockResolvedValue(
      failed("HTTP_400", "Order validation failed: Insufficient buying power. Required: $420.42, Available: $400.00"),
    );

    render(<PaperTradingScreen />);
    await openOrderSheet();
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(
      await screen.findByText("Insufficient buying power. Required: $420.42, Available: $400.00"),
    ).toBeTruthy();
  });

  it("lets a refused order be corrected and sent again", async () => {
    serve(READY);
    client.post
      .mockResolvedValueOnce(failed("HTTP_400", "Order validation failed: Insufficient buying power. Required: $420.42, Available: $400.00"))
      .mockResolvedValueOnce(ok(FILLED_ORDER));

    render(<PaperTradingScreen />);
    await openOrderSheet();
    fireEvent.press(screen.getByText("Buy AAPL"));
    await screen.findByText("Insufficient buying power. Required: $420.42, Available: $400.00");
    fireEvent.changeText(screen.getByPlaceholderText("100"), "1");
    fireEvent.press(screen.getByText("Buy AAPL"));

    await waitFor(() => expect(client.post).toHaveBeenCalledTimes(2));
    expect(client.post.mock.calls[1][1]).toEqual(expect.objectContaining({ quantity: 1 }));
  });

  it("says the order was refused when the engine gives no reason", async () => {
    serve(READY);
    client.post.mockResolvedValue({ success: false, error: { code: "HTTP_400" } });

    render(<PaperTradingScreen />);
    await openOrderSheet();
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText("The order was refused.")).toBeTruthy();
  });

  it.each([
    ["the request itself failed", () => Promise.reject(new Error("Network request failed"))],
    ["it may have gone through", () => Promise.resolve(failed("TIMEOUT", "Request timed out"))],
    ["a gateway answered a bare 503", () => Promise.resolve(failed("HTTP_503", "Service Unavailable"))],
  ])("does not claim an order was refused when %s", async (_when, answer) => {
    serve(READY);
    client.post.mockImplementation(answer);

    render(<PaperTradingScreen />);
    await openOrderSheet();
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(await screen.findByText(UNCONFIRMED_ORDER)).toBeTruthy();
  });

  it("shows a market-data refusal in the sheet, announced, with the order kept", async () => {
    serve(READY);
    client.post.mockResolvedValue(
      noPrice("Market prices are unavailable right now, so the order wasn't placed."),
    );

    render(<PaperTradingScreen />);
    await openOrderSheet();
    expect(ScrollView.prototype.scrollToEnd).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText("Buy AAPL"));

    expect(
      await screen.findByRole("alert", {
        name: "Market prices are unavailable right now, so the order wasn't placed.",
      }),
    ).toBeTruthy();
    // Written below the order, so brought into view.
    expect(ScrollView.prototype.scrollToEnd).toHaveBeenCalled();
    expect(screen.getByText("New Order")).toBeTruthy();
    expect(screen.getByDisplayValue("2")).toBeTruthy();
  });
});
