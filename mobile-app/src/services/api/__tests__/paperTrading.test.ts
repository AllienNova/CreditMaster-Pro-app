/**
 * Paper trading API wiring: each call reaches the paper routes, and every call
 * that trades runs now or visibly not at all (no offline queue, no automatic
 * retry), so an order cannot replay later or fill twice.
 */

import tradingApi, { NOW_OR_NOT_AT_ALL, refusalMessage, refusedForCertain } from "../trading";
import api from "../client";

jest.mock("../client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});

const client = api as unknown as Record<"get" | "post" | "delete", jest.Mock>;

const ACCOUNT = {
  id: "acct", name: "Paper", initialBalance: 50000, cashBalance: 40000,
  buyingPower: 40000, portfolioValue: 12500, totalValue: 52500,
  dayTradeCount: 0, isPDTRestricted: false,
  createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-20T00:00:00.000Z",
};
const POSITION = {
  id: "pos-1", symbol: "AAPL", side: "long", quantity: 10, avgEntryPrice: 200,
  currentPrice: 210, marketValue: 2100, costBasis: 2000, unrealizedPL: 100,
  unrealizedPLPercent: 5, realizedPL: 0, createdAt: "2026-10-02T00:00:00.000Z",
};
const ORDER = {
  id: "ord-1", symbol: "AAPL", side: "buy", type: "market", quantity: 2,
  status: "filled", filledQty: 2, filledAvgPrice: 210.1,
  createdAt: "2026-10-02T00:00:00.000Z",
};
const ok = (data: unknown) => ({ success: true, data });

beforeEach(() => {
  client.get.mockImplementation(async (endpoint: string) =>
    ok({ "/trading/paper": ACCOUNT, "/trading/paper/positions": [POSITION], "/trading/paper/orders": [ORDER] }[endpoint]),
  );
  client.post.mockResolvedValue(ok(ORDER));
  client.delete.mockResolvedValue(ok(ORDER));
});

describe("paper trading API", () => {
  it("never queues a trading request offline, and never retries it", () => {
    expect(NOW_OR_NOT_AT_ALL).toEqual({ offlineSupport: false, retryCount: 0 });
  });

  it("places paper orders with the paper engine, not the live orders route", async () => {
    const order = { symbol: "AAPL", side: "buy" as const, quantity: 2, type: "market" as const };

    await tradingApi.placePaperOrder(order);

    expect(client.post).toHaveBeenCalledWith("/trading/paper/orders", order, NOW_OR_NOT_AT_ALL);
  });

  it("opens an account with the server's starting balance", async () => {
    await tradingApi.createPaperAccount();

    expect(client.post).toHaveBeenCalledWith("/trading/paper", {}, NOW_OR_NOT_AT_ALL);
  });

  it("resets without sending a balance the server would ignore", async () => {
    await tradingApi.resetPaperAccount();

    expect(client.post).toHaveBeenCalledWith("/trading/paper/reset", undefined, NOW_OR_NOT_AT_ALL);
  });

  it("closes a position and cancels an order without retrying", async () => {
    await tradingApi.closePaperPosition("pos-1");
    await tradingApi.cancelPaperOrder("ord 1&x=2");

    expect(client.post).toHaveBeenCalledWith(
      "/trading/paper/positions/close",
      { positionId: "pos-1" },
      NOW_OR_NOT_AT_ALL,
    );
    expect(client.delete).toHaveBeenCalledWith(
      "/trading/paper/orders?id=ord%201%26x%3D2",
      NOW_OR_NOT_AT_ALL,
    );
  });

  it("reads the account, positions and orders from their own routes", async () => {
    await tradingApi.getPaperAccount();
    await tradingApi.getPaperPositions();
    await tradingApi.getPaperOrders();

    expect(client.get.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      "/trading/paper",
      "/trading/paper/positions",
      "/trading/paper/orders",
    ]);
  });
});

describe("reading paper answers", () => {
  it("passes on an account, positions and orders it can read", async () => {
    await expect(tradingApi.getPaperAccount()).resolves.toEqual(ok(ACCOUNT));
    await expect(tradingApi.getPaperPositions()).resolves.toEqual(ok([POSITION]));
    await expect(tradingApi.getPaperOrders()).resolves.toEqual(ok([ORDER]));
  });

  it("passes on 'no account yet', which is an answer", async () => {
    client.get.mockResolvedValue(ok(null));

    await expect(tradingApi.getPaperAccount()).resolves.toEqual(ok(null));
  });

  it.each([
    ["a percentage that was NaN on the server (null in JSON)", { ...POSITION, unrealizedPLPercent: null }],
    ["a missing price", { ...POSITION, currentPrice: undefined }],
    ["a side it does not know", { ...POSITION, side: "flat" }],
    ["a number sent as text", { ...POSITION, quantity: "10" }],
  ])("refuses positions with %s, instead of crashing the screen", async (_what, row) => {
    client.get.mockResolvedValue(ok([POSITION, row]));

    const res = await tradingApi.getPaperPositions();

    expect(res.success).toBe(false);
    expect(res.error?.code).toBe("UNREADABLE_RESPONSE");
    expect(res.error?.message).toBe("Your positions came back in a form this app can't read.");
  });

  it.each([
    ["not a list", ok({ orders: [ORDER] })],
    ["a status it does not know", ok([{ ...ORDER, status: "queued" }])],
    ["a fill price that is not a number", ok([{ ...ORDER, filledAvgPrice: "210" }])],
  ])("refuses orders that are %s", async (_what, answer) => {
    client.get.mockResolvedValue(answer);

    const res = await tradingApi.getPaperOrders();

    expect(res.error?.code).toBe("UNREADABLE_RESPONSE");
  });

  it("refuses an account without its balances", async () => {
    client.get.mockResolvedValue(ok({ id: "acct", name: "Paper", balance: 100000 }));

    const res = await tradingApi.getPaperAccount();

    expect(res.error?.message).toBe("Your paper account came back in a form this app can't read.");
  });

  it("calls an order placed without a readable order unconfirmed, not refused", async () => {
    client.post.mockResolvedValue(ok(null));

    const res = await tradingApi.placePaperOrder({ symbol: "AAPL", side: "buy", quantity: 1, type: "market" });

    expect(res.success).toBe(false);
    expect(refusedForCertain(res)).toBe(false);
  });

  it.each([
    ["opening an account", () => tradingApi.createPaperAccount(), "post", { id: "acct" }],
    ["a reset", () => tradingApi.resetPaperAccount(), "post", { id: "acct", balance: 1 }],
    ["a close", () => tradingApi.closePaperPosition("pos-1"), "post", { success: true }],
    ["a cancellation", () => tradingApi.cancelPaperOrder("ord-1"), "delete", { id: "ord-1", status: "canceled" }],
  ] as const)("calls %s answered with an unreadable success unconfirmed, not done", async (_what, send, verb, data) => {
    client[verb].mockResolvedValue(ok(data));

    const res = await send();

    expect(res.error?.code).toBe("UNREADABLE_RESPONSE");
    expect(refusedForCertain(res)).toBe(false);
  });

  it("passes on the answers the paper routes send for each action", async () => {
    client.post.mockResolvedValueOnce(ok(ACCOUNT));
    await expect(tradingApi.createPaperAccount()).resolves.toEqual(ok(ACCOUNT));
    client.post.mockResolvedValueOnce(ok({ success: true, realizedPL: 42.5, order: ORDER }));
    await expect(tradingApi.closePaperPosition("pos-1")).resolves.toMatchObject({ success: true });
    client.delete.mockResolvedValueOnce(ok({ ...ORDER, status: "cancelled" }));
    await expect(tradingApi.cancelPaperOrder("ord-1")).resolves.toMatchObject({ success: true });
  });

  it("leaves a failure as the server sent it", async () => {
    const answer = { success: false, error: { code: "HTTP_500", message: "down" }, message: "down" };
    client.get.mockResolvedValue(answer);

    await expect(tradingApi.getPaperPositions()).resolves.toBe(answer);
  });
});

describe("refusalMessage", () => {
  it("prefers the server's specific reason to the envelope's message", () => {
    const res = { success: false, error: { code: "HTTP_400", message: "Order not found" }, message: "Request failed" };

    expect(refusalMessage(res, "fallback")).toBe("Order not found");
  });

  it("falls back to the envelope's message, then to the caller's words", () => {
    expect(refusalMessage({ success: false, message: "Market closed" }, "fallback")).toBe("Market closed");
    expect(refusalMessage({ success: false }, "fallback")).toBe("fallback");
  });
});

describe("refusedForCertain", () => {
  const answer = (code: string, details?: Record<string, unknown>) => ({
    success: false,
    error: { code, message: "x", details },
  });

  it.each([
    ["a 400", answer("HTTP_400"), true],
    ["a 404", answer("HTTP_404"), true],
    ["a 429", answer("HTTP_429"), true],
    ["the paper engine's 503 for no price", answer("HTTP_503", { code: "MARKET_DATA_UNAVAILABLE" }), true],
    ["a bare 503, which a gateway can send after the work is done", answer("HTTP_503"), false],
    ["a 503 with another code", answer("HTTP_503", { code: "OVERLOADED" }), false],
    ["a 500", answer("HTTP_500"), false],
    ["a timeout", answer("TIMEOUT"), false],
    ["a dropped connection", answer("NETWORK_ERROR"), false],
    ["an answer the app can't read", answer("UNREADABLE_RESPONSE"), false],
    ["a 4xx-looking code that is not one", answer("HTTP_4000"), false],
  ])("%s → %s", (_what, res, definite) => {
    expect(refusedForCertain(res)).toBe(definite);
  });
});

