/**
 * Paper trading must never invent an account, a balance, or an outcome.
 *
 * The store used to read `balance`, `equity`, `positions` and `orders` off an
 * account that has none of them (the screen then showed $100,000 on every
 * load), treated "no account yet" as an error, and shared its error and
 * loading flags with every other trading screen.
 */
import { act, waitFor } from "@testing-library/react-native";
import { useTradingStore } from "../tradingStore";
import tradingApi from "../../services/api/trading";

// The real refusedForCertain and refusalMessage; only the requests are mocked.
jest.mock("../../services/api/trading", () => ({
  __esModule: true,
  ...jest.requireActual("../../services/api/trading"),
  default: {
    getPaperAccount: jest.fn(),
    getPaperPositions: jest.fn(),
    getPaperOrders: jest.fn(),
    createPaperAccount: jest.fn(),
    resetPaperAccount: jest.fn(),
    closePaperPosition: jest.fn(),
    cancelPaperOrder: jest.fn(),
    placePaperOrder: jest.fn(),
  },
}));

const api = tradingApi as unknown as Record<string, jest.Mock>;
const state = () => useTradingStore.getState();
/** What the screen would say, without the ids. */
const notices = () => state().paperNotices.map(({ kind, message }) => ({ kind, message }));
const CHECK = "Check your account before trying again.";
const UNCONFIRMED_CLOSE = { kind: "unconfirmed", message: `We couldn't confirm the position closed. ${CHECK}` };

const account = {
  id: "acct",
  name: "Paper",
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
const position = { id: "p1", symbol: "AAPL", quantity: 10, unrealizedPLPercent: 5 };
const order = { id: "o1", symbol: "TSLA", status: "pending" };

const ok = <T>(data: T) => ({ success: true, data });
const failed = (code: string, message: string, details?: Record<string, unknown>) => ({
  success: false,
  error: { code, message, details },
  message,
});
/** A paper route's 503 for "no price": the client keeps its body in error.details. */
const noPrice = (message: string) =>
  failed("HTTP_503", message, { error: message, code: "MARKET_DATA_UNAVAILABLE" });

function serve({
  acct = ok(account) as unknown,
  positions = ok([position]) as unknown,
  orders = ok([order]) as unknown,
} = {}) {
  const answer = (value: unknown) =>
    value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  api.getPaperAccount.mockImplementation(() => answer(acct));
  api.getPaperPositions.mockImplementation(() => answer(positions));
  api.getPaperOrders.mockImplementation(() => answer(orders));
}

beforeEach(() => {
  state().reset();
});

describe("loading paper trading", () => {
  it("loads the account, its positions and its orders", async () => {
    serve();

    await act(() => state().loadPaperTrading());

    expect(state().paperStatus).toBe("ready");
    expect(state().paperAccount).toEqual(account);
    expect(state().paperPositions).toEqual([position]);
    expect(state().paperOrders).toEqual([order]);
  });

  it("calls an account that does not exist yet missing, not an error", async () => {
    serve({ acct: ok(null) });

    await act(() => state().loadPaperTrading());

    expect(state().paperStatus).toBe("missing");
    expect(state().paperError).toBeNull();
    expect(api.getPaperPositions).not.toHaveBeenCalled();
  });

  it.each([
    ["answers with a failure", failed("HTTP_500", "down")],
    ["throws", new Error("down")],
  ])("does not invent an account when the API %s", async (_how, acct) => {
    serve({ acct });

    await act(() => state().loadPaperTrading());

    expect(state().paperStatus).toBe("error");
    expect(state().paperError).toBe("down");
    expect(state().paperAccount).toBeNull();
  });

  it("clears what was shown when a refresh fails", async () => {
    serve();
    await act(() => state().loadPaperTrading());
    serve({ acct: failed("TIMEOUT", "Request timed out") });

    await act(() => state().loadPaperTrading());

    expect(state().paperAccount).toBeNull();
    expect(state().paperPositions).toEqual([]);
    expect(state().paperStatus).toBe("error");
  });

  it("keeps the account when positions cannot be valued, and says why", async () => {
    const why = "Market prices are unavailable right now, so your positions can't be valued.";
    serve({ positions: failed("HTTP_503", why) });

    await act(() => state().loadPaperTrading());

    expect(state().paperStatus).toBe("ready");
    expect(state().paperAccount).toEqual(account);
    expect(state().paperPositions).toEqual([]);
    expect(state().paperPositionsError).toBe(why);
    expect(state().paperOrders).toEqual([order]);
  });

  it("leaves the shared trading error and loading flags alone", async () => {
    serve({ acct: failed("HTTP_500", "down") });

    await act(() => state().loadPaperTrading());

    expect(state().error).toBeNull();
    expect(state().isLoading).toBe(false);
  });
});

describe("paper actions", () => {
  beforeEach(async () => {
    serve();
    await act(() => state().loadPaperTrading());
    api.getPaperAccount.mockClear();
  });

  it("reloads after an action the server confirmed", async () => {
    api.cancelPaperOrder.mockResolvedValue(ok({ ...order, status: "cancelled" }));

    await act(() => state().cancelPaperOrder("o1"));

    expect(api.getPaperAccount).toHaveBeenCalledTimes(1);
    expect(notices()).toEqual([]);
  });

  it.each([
    ["a refusal", failed("HTTP_400", "Order validation failed: Insufficient shares to sell")],
    ["no market price", noPrice("Market prices are unavailable right now, so the position wasn't closed.")],
  ])("shows the server's reason for %s and keeps the position", async (_what, answer) => {
    api.closePaperPosition.mockResolvedValue(answer);

    await act(() => state().closePaperPosition("p1"));

    expect(notices()).toEqual([{ kind: "refused", message: answer.message }]);
    expect(state().paperPositions).toEqual([position]);
    expect(api.getPaperAccount).not.toHaveBeenCalled();
  });

  it.each([
    ["timed out", () => Promise.resolve(failed("TIMEOUT", "Request timed out"))],
    ["failed with a 500", () => Promise.resolve(failed("HTTP_500", "Internal error"))],
    ["got a gateway's bare 503", () => Promise.resolve(failed("HTTP_503", "Service Unavailable"))],
    ["threw", () => Promise.reject(new Error("network"))],
  ])("says it could not confirm a close that %s, and reloads what the server holds", async (_what, answer) => {
    api.closePaperPosition.mockImplementation(answer);
    serve({ positions: ok([]) }); // the close went through after all

    await act(() => state().closePaperPosition("p1"));

    expect(notices()).toEqual([UNCONFIRMED_CLOSE]);
    expect(api.getPaperAccount).toHaveBeenCalledTimes(1);
    expect(state().paperPositions).toEqual([]);
  });

  it("names a refusal that gave no reason as a refusal, not as unconfirmed", async () => {
    api.closePaperPosition.mockResolvedValue({ success: false, error: { code: "HTTP_409" } });

    await act(() => state().closePaperPosition("p1"));

    expect(notices()).toEqual([{ kind: "refused", message: "The position wasn't closed." }]);
    expect(api.getPaperAccount).not.toHaveBeenCalled();
  });

  it("sends one action at a time: a second press while one is in flight sends nothing", async () => {
    let finish: (value: unknown) => void = () => undefined;
    api.resetPaperAccount.mockImplementation(
      () => new Promise((resolve) => { finish = resolve; }),
    );

    let first: Promise<void> = Promise.resolve();
    act(() => { first = state().resetPaperAccount(); });
    expect(state().paperActionPending).toBe(true);
    await act(() => state().resetPaperAccount());
    await act(async () => {
      finish(ok(account));
      await first;
    });

    expect(api.resetPaperAccount).toHaveBeenCalledTimes(1);
    expect(state().paperActionPending).toBe(false);
  });

  it("resets without a balance and reloads", async () => {
    api.resetPaperAccount.mockResolvedValue(ok(account));

    await act(() => state().resetPaperAccount());

    expect(api.resetPaperAccount).toHaveBeenCalledWith();
    expect(api.getPaperAccount).toHaveBeenCalledTimes(1);
  });

  it("opens an account and then shows it", async () => {
    state().reset();
    api.createPaperAccount.mockResolvedValue(ok(account));

    await act(() => state().createPaperAccount());

    expect(state().paperStatus).toBe("ready");
    expect(state().paperAccount).toEqual(account);
  });

  it("dismisses a notice on request, and drops a refusal when the next action starts", async () => {
    api.cancelPaperOrder.mockResolvedValueOnce(failed("HTTP_400", "Order not found"));
    await act(() => state().cancelPaperOrder("o1"));
    expect(notices()).toEqual([{ kind: "refused", message: "Order not found" }]);

    act(() => state().dismissPaperNotice(state().paperNotices[0].id));
    expect(notices()).toEqual([]);

    api.cancelPaperOrder.mockResolvedValueOnce(failed("HTTP_400", "Order not found"));
    await act(() => state().cancelPaperOrder("o1"));
    api.cancelPaperOrder.mockResolvedValueOnce(ok(order));
    await act(() => state().cancelPaperOrder("o1"));
    expect(notices()).toEqual([]);
  });

  it("keeps the warning that an earlier action may have gone through when the next one is refused", async () => {
    api.closePaperPosition.mockResolvedValue(failed("TIMEOUT", "Request timed out"));
    await act(() => state().closePaperPosition("p1"));
    api.cancelPaperOrder.mockResolvedValue(failed("HTTP_400", "Order not found"));

    await act(() => state().cancelPaperOrder("o1"));

    expect(notices()).toEqual([UNCONFIRMED_CLOSE, { kind: "refused", message: "Order not found" }]);
  });

  it("dismisses only the notice the user dismissed", async () => {
    api.closePaperPosition.mockResolvedValue(failed("TIMEOUT", "Request timed out"));
    await act(() => state().closePaperPosition("p1"));
    api.cancelPaperOrder.mockResolvedValue(failed("HTTP_400", "Order not found"));
    await act(() => state().cancelPaperOrder("o1"));

    act(() => state().dismissPaperNotice(state().paperNotices[1].id));

    expect(notices()).toEqual([UNCONFIRMED_CLOSE]);
  });

  it("says once what two unconfirmed closes both say", async () => {
    api.closePaperPosition.mockResolvedValue(failed("TIMEOUT", "Request timed out"));

    await act(() => state().closePaperPosition("p1"));
    await act(() => state().closePaperPosition("p1"));

    expect(notices()).toEqual([UNCONFIRMED_CLOSE]);
  });

  it("says the action went through when the reload after it fails", async () => {
    api.cancelPaperOrder.mockResolvedValue(ok({ ...order, status: "cancelled" }));
    serve({ acct: failed("NETWORK_ERROR", "Network request failed") });

    await act(() => state().cancelPaperOrder("o1"));

    expect(state().paperStatus).toBe("error");
    expect(notices()).toEqual([
      {
        kind: "unrefreshed",
        message: "The order was cancelled, but your account couldn't be reloaded. Reload to see it.",
      },
    ]);
  });

  it("drops that notice when the next action starts", async () => {
    api.cancelPaperOrder.mockResolvedValue(ok({ ...order, status: "cancelled" }));
    serve({ acct: failed("NETWORK_ERROR", "Network request failed") });
    await act(() => state().cancelPaperOrder("o1"));
    serve();

    await act(() => state().cancelPaperOrder("o1"));

    expect(notices()).toEqual([]);
  });
});

describe("a refresh the user asked for", () => {
  beforeEach(async () => {
    serve();
    await act(() => state().loadPaperTrading());
  });

  it("replaces a refusal and a failed reload with the account, once it has loaded", async () => {
    api.cancelPaperOrder.mockResolvedValue(failed("HTTP_400", "Order not found"));
    await act(() => state().cancelPaperOrder("o1"));
    api.resetPaperAccount.mockResolvedValue(ok(account));
    serve({ acct: failed("NETWORK_ERROR", "Network request failed") });
    await act(() => state().resetPaperAccount());
    expect(notices().map((n) => n.kind)).toEqual(["unrefreshed"]);
    serve();

    await act(() => state().refreshPaperTrading());

    expect(state().paperStatus).toBe("ready");
    expect(notices()).toEqual([]);
  });

  it("keeps a warning that an action may have gone through until it is dismissed", async () => {
    api.closePaperPosition.mockResolvedValue(failed("TIMEOUT", "Request timed out"));
    await act(() => state().closePaperPosition("p1"));

    await act(() => state().refreshPaperTrading());

    expect(state().paperStatus).toBe("ready");
    expect(notices()).toEqual([UNCONFIRMED_CLOSE]);
  });

  it("keeps every notice when the refresh fails", async () => {
    api.cancelPaperOrder.mockResolvedValue(failed("HTTP_400", "Order not found"));
    await act(() => state().cancelPaperOrder("o1"));
    serve({ acct: failed("NETWORK_ERROR", "Network request failed") });

    await act(() => state().refreshPaperTrading());

    expect(state().paperStatus).toBe("error");
    expect(notices()).toEqual([{ kind: "refused", message: "Order not found" }]);
  });

  it("keeps a refusal that came while it was loading", async () => {
    let answer: (value: unknown) => void = () => undefined;
    api.getPaperAccount.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
    let refresh: Promise<void> = Promise.resolve();
    act(() => { refresh = state().refreshPaperTrading(); });
    api.cancelPaperOrder.mockResolvedValue(failed("HTTP_400", "Order not found"));
    await act(() => state().cancelPaperOrder("o1"));

    await act(async () => {
      answer(ok(account));
      await refresh;
    });

    expect(notices()).toEqual([{ kind: "refused", message: "Order not found" }]);
  });
});

describe("overlapping loads", () => {
  // An older load that answers last must not replace a newer one: it used to
  // hide an order the user had just placed, inviting them to place it again.
  it("keeps the newer account when an older load's account answers last", async () => {
    serve();
    let answer: (value: unknown) => void = () => undefined;
    api.getPaperAccount.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
    let older: Promise<unknown> = Promise.resolve();
    act(() => { older = state().loadPaperTrading(); });
    await act(() => state().loadPaperTrading());

    await act(async () => {
      answer(failed("TIMEOUT", "Request timed out"));
      expect(await older).toBe("ready");
    });

    expect(state().paperStatus).toBe("ready");
    expect(state().paperAccount).toEqual(account);
  });

  it("keeps the newer orders when an older load's orders answer last", async () => {
    const placed = { id: "o2", symbol: "AAPL", status: "filled" };
    serve({ orders: ok([order, placed]) });
    let answer: (value: unknown) => void = () => undefined;
    api.getPaperOrders.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
    let older: Promise<unknown> = Promise.resolve();
    act(() => { older = state().loadPaperTrading(); });
    // Past the account, so that this is the load whose orders are held.
    await waitFor(() => expect(api.getPaperOrders).toHaveBeenCalledTimes(1));
    await act(() => state().loadPaperTrading());

    await act(async () => {
      answer(ok([order]));
      await older;
    });

    expect(state().paperOrders).toEqual([order, placed]);
  });

  it("answers an older load with the newest one's failure", async () => {
    serve();
    let answer: (value: unknown) => void = () => undefined;
    api.getPaperAccount.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
    let older: Promise<unknown> = Promise.resolve();
    act(() => { older = state().loadPaperTrading(); });
    serve({ acct: failed("NETWORK_ERROR", "Network request failed") });
    await act(() => state().loadPaperTrading());

    await act(async () => {
      answer(ok(account));
      expect(await older).toBe("error");
    });

    expect(state().paperStatus).toBe("error");
  });
});

describe("placing a paper order", () => {
  const request = { symbol: "AAPL", side: "buy" as const, type: "market" as const, quantity: 2 };

  beforeEach(async () => {
    serve();
    await act(() => state().loadPaperTrading());
    api.getPaperAccount.mockClear();
  });

  it("sends the order once and reloads what the server now holds", async () => {
    api.placePaperOrder.mockResolvedValue(ok({ id: "o2", symbol: "AAPL", status: "filled" }));

    const outcome = await act(() => state().placePaperOrder(request));

    expect(outcome).toEqual({ status: "done" });
    expect(api.placePaperOrder).toHaveBeenCalledWith(request);
    expect(api.getPaperAccount).toHaveBeenCalledTimes(1);
    expect(notices()).toEqual([]);
  });

  it.each([
    ["a refusal", failed("HTTP_400", "Order validation failed: Insufficient buying power"), "Insufficient buying power"],
    ["no market price", noPrice("Market prices are unavailable right now, so the order wasn't placed."), "Market prices are unavailable right now, so the order wasn't placed."],
    ["a refusal with no reason", { success: false, error: { code: "HTTP_400" } }, "The order was refused."],
  ])("hands %s back to the sheet, leaving the account and the screen's message alone", async (_what, answer, reason) => {
    api.placePaperOrder.mockResolvedValue(answer);

    const outcome = await act(() => state().placePaperOrder(request));

    expect(outcome).toEqual({ status: "refused", message: reason });
    expect(notices()).toEqual([]);
    expect(api.getPaperAccount).not.toHaveBeenCalled();
  });

  it.each([
    ["timed out", () => Promise.resolve(failed("TIMEOUT", "Request timed out"))],
    ["got a gateway's bare 503", () => Promise.resolve(failed("HTTP_503", "Service Unavailable"))],
    ["threw", () => Promise.reject(new Error("network"))],
  ])("says on the screen that an order which %s could not be confirmed, and reloads", async (_what, answer) => {
    api.placePaperOrder.mockImplementation(answer);

    const outcome = await act(() => state().placePaperOrder(request));

    expect(outcome).toEqual({ status: "unconfirmed" });
    expect(notices()).toEqual([
      { kind: "unconfirmed", message: `We couldn't confirm this order. ${CHECK}` },
    ]);
    expect(api.getPaperAccount).toHaveBeenCalledTimes(1);
  });

  it("keeps the message when the reload after an unconfirmed order fails", async () => {
    api.placePaperOrder.mockRejectedValue(new Error("network"));
    serve({ acct: failed("NETWORK_ERROR", "Network request failed") });

    await act(() => state().placePaperOrder(request));

    expect(state().paperStatus).toBe("error");
    expect(notices()).toEqual([
      { kind: "unconfirmed", message: `We couldn't confirm this order. ${CHECK}` },
    ]);
  });

  it("says the order was placed when the reload after it fails", async () => {
    api.placePaperOrder.mockResolvedValue(ok({ id: "o2", symbol: "AAPL", status: "filled" }));
    serve({ acct: failed("NETWORK_ERROR", "Network request failed") });

    const outcome = await act(() => state().placePaperOrder(request));

    expect(outcome).toEqual({ status: "done" });
    expect(notices()).toEqual([
      {
        kind: "unrefreshed",
        message: "The order was placed, but your account couldn't be reloaded. Reload to see it.",
      },
    ]);
  });

  it("keeps the warning about an unconfirmed close when an order is then refused", async () => {
    api.closePaperPosition.mockResolvedValue(failed("TIMEOUT", "Request timed out"));
    await act(() => state().closePaperPosition("p1"));
    api.placePaperOrder.mockResolvedValue(failed("HTTP_400", "Order validation failed: Insufficient buying power"));

    await act(() => state().placePaperOrder(request));

    expect(notices()).toEqual([UNCONFIRMED_CLOSE]);
  });

  it("sends nothing while another paper action is in flight", async () => {
    let finish: (value: unknown) => void = () => undefined;
    api.resetPaperAccount.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));

    let reset: Promise<void> = Promise.resolve();
    act(() => { reset = state().resetPaperAccount(); });
    const outcome = await act(() => state().placePaperOrder(request));
    await act(async () => {
      finish(ok(account));
      await reset;
    });

    expect(outcome).toEqual({ status: "busy" });
    expect(api.placePaperOrder).not.toHaveBeenCalled();
  });
});
