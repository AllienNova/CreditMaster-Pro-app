/**
 * Live trading requests run now or visibly not at all, like the paper ones.
 *
 * They went out with the client's defaults: queued while offline and replayed
 * on reconnect (a close-all replayed later closes positions opened since), and
 * retried after a timeout or a 5xx (a close or an order sent twice). The rule
 * holds whatever config the caller passes.
 */

import tradingApi, { type OrderRequest } from "../trading";
import api from "../client";

jest.mock("../client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});

const client = api as unknown as Record<"get" | "post" | "delete", jest.Mock>;

// A caller asking for exactly what a trade must not get.
const LENIENT = { retryCount: 3, offlineSupport: true, timeout: 5000 };
// Written out, not built from NOW_OR_NOT_AT_ALL: a change to that constant
// must fail here rather than pass along with it.
const SENT_ONCE_NOW = { retryCount: 0, offlineSupport: false };
const ORDER: OrderRequest = { symbol: "AAPL", side: "buy", quantity: 1, type: "market" };

beforeEach(() => {
  client.post.mockResolvedValue({ success: true, data: {} });
  client.delete.mockResolvedValue({ success: true, data: {} });
});

describe("live trading requests", () => {
  it.each([
    ["placing an order", "post", () => tradingApi.createOrder(ORDER, LENIENT)],
    ["cancelling an order", "delete", () => tradingApi.cancelOrder("ord-1", LENIENT)],
    ["cancelling every order", "delete", () => tradingApi.cancelAllOrders(LENIENT)],
    ["closing a position", "post", () => tradingApi.closePosition("pos-1", 210, 2, "manual", LENIENT)],
    ["closing every position", "post", () => tradingApi.closeAllPositions(LENIENT)],
  ] as const)("%s is sent now or not at all, whatever its caller asked", async (_what, method, send) => {
    await send();

    const [call] = client[method].mock.calls;
    expect(client[method]).toHaveBeenCalledTimes(1);
    expect(call[call.length - 1]).toEqual({ timeout: 5000, ...SENT_ONCE_NOW });
  });

  it("is sent now or not at all when its caller passes no config", async () => {
    await tradingApi.closeAllPositions();

    expect(client.post).toHaveBeenCalledWith(
      "/trading/positions",
      { action: "closeAll" },
      SENT_ONCE_NOW,
    );
  });

  it("names the order to cancel as one query value, whatever it holds", async () => {
    await tradingApi.cancelOrder("ord 1&all=true");

    expect(client.delete).toHaveBeenCalledWith(
      "/trading/orders?id=ord%201%26all%3Dtrue",
      SENT_ONCE_NOW,
    );
  });

  it("names the order and the symbol it reads as one query value each", async () => {
    client.get.mockResolvedValue({ success: true, data: {} });

    await tradingApi.getOrder("ord 1&x=y");
    await tradingApi.getPositionBySymbol("BRK/B&x");

    expect(client.get).toHaveBeenCalledWith("/trading/orders?id=ord%201%26x%3Dy", undefined);
    expect(client.get).toHaveBeenCalledWith("/trading/positions?symbol=BRK%2FB%26x", undefined);
  });

  it("still lets a read retry: validating an order trades nothing", async () => {
    await tradingApi.validateOrder(ORDER, LENIENT);

    expect(client.post).toHaveBeenCalledWith(
      "/trading/orders",
      { action: "validate", ...ORDER },
      LENIENT,
    );
  });
});
