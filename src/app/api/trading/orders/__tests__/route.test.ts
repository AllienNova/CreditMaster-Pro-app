/**
 * Tests for /api/trading/orders (TASK-AUTH-03e)
 *
 * - negative-auth: unauthenticated callers are rejected with 401.
 * - IDOR regression: an authenticated user cannot read or cancel another
 *   user's orders — every data-access path is scoped to user.id
 *   (AUTH-03e review CRITICAL #3/#4).
 */

import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) =>
      mockValidateFromHeaders(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));

// Two orders in the in-memory manager: one owned by user-A, one by user-B.
const orderA = { id: "order-A", userId: "user-A", symbol: "AAPL", status: "pending", accountId: "paper-B" };
const orderB = { id: "order-B", userId: "user-B", symbol: "MSFT", status: "pending", accountId: "paper-B" };
const allOrders = [orderA, orderB];

const mockGetOrders = jest.fn();
const mockCreateOrder = jest.fn();
const mockCancelOrder = jest.fn();
const mockHandleOrderUpdate = jest.fn();
const mockOrderManager = {
  getBlotter: () => ({
    openOrders: [...allOrders],
    filledOrders: [],
    cancelledOrders: [],
    totalOpenValue: 0,
    totalFilledValue: 0,
  }),
  getOpenOrders: () => [...allOrders],
  getOrder: (id: string) => allOrders.find((o) => o.id === id),
  getOrders: (...args: unknown[]) => mockGetOrders(...args),
  getOrderEvents: () => [],
  createOrder: (...args: unknown[]) => mockCreateOrder(...args),
  cancelOrder: (...args: unknown[]) => mockCancelOrder(...args),
  handleOrderUpdate: (...args: unknown[]) => mockHandleOrderUpdate(...args),
};

const mockBrokerConn = jest.fn();
jest.mock("@/lib/supabase/server", () => {
  const chain = {
    select: () => chain, eq: () => chain, order: () => chain, limit: () => chain,
    single: () => mockBrokerConn(),
  };
  return { supabaseAdmin: { from: () => chain } };
});
const mockFlag = jest.fn();
jest.mock("@/lib/flags", () => ({ isFlagEnabledFailClosed: (...a: unknown[]) => mockFlag(...a) }));
jest.mock("@/lib/trading/orders", () => ({
  getOrderManager: () => mockOrderManager,
}));
jest.mock("@/lib/trading/brokers/broker-factory", () => ({
  getBrokerFactory: jest.fn(),
}));
const mockEngine = { getAccount: jest.fn(), getTrades: jest.fn(), placeOrder: jest.fn() };
jest.mock("@/lib/trading/paper/PaperTradingEngine", () => ({
  getPaperTradingEngine: () => mockEngine,
}));
const mockGetQuote = jest.fn();
jest.mock("@/lib/investments/market-data-service", () => ({
  marketDataService: { getQuote: (...a: unknown[]) => mockGetQuote(...a) },
}));
jest.mock("@/lib/trading/compliance/gate-runner", () => ({
  runAllGates: jest.fn(),
}));
const mockReadStop = jest.fn();
jest.mock("@/lib/trading/risk/trading-stop", () => ({
  readTradingStop: async (...args: unknown[]) => mockReadStop(...args),
}));
const mockCheckCredits = jest.fn();
const mockDeductCredits = jest.fn();
jest.mock("@/lib/credits", () => ({
  creditService: {
    checkSufficientCredits: (...a: unknown[]) => mockCheckCredits(...a),
    deductCredits: (...a: unknown[]) => mockDeductCredits(...a),
  },
  CREDIT_COSTS: {},
}));

import { GET, POST, DELETE } from "../route";

function createMockRequest(url: string, method = "GET"): NextRequest {
  return {
    url,
    method,
    json: jest.fn().mockResolvedValue({}),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/trading/orders", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
  });

  it("GET returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await GET(
      createMockRequest("http://localhost:3000/api/trading/orders"),
    );
    expect(res.status).toBe(401);
  });

  it("POST returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await POST(
      createMockRequest("http://localhost:3000/api/trading/orders", "POST"),
    );
    expect(res.status).toBe(401);
  });

  it("DELETE returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await DELETE(
      createMockRequest(
        "http://localhost:3000/api/trading/orders?id=order-A",
        "DELETE",
      ),
    );
    expect(res.status).toBe(401);
  });
});

describe("IDOR – /api/trading/orders", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Authenticate as user-B.
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "user-B", email: "user-b@example.com" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
    // getOrders (DB) is user-scoped via filter.userId — echo only matching rows.
    mockGetOrders.mockImplementation((filter: { userId?: string }) =>
      Promise.resolve(allOrders.filter((o) => o.userId === filter?.userId)),
    );
  });

  it("GET single order by id returns 404 for an order owned by another user (AUTH-03e CRITICAL #3)", async () => {
    const res = await GET(
      createMockRequest("http://localhost:3000/api/trading/orders?id=order-A"),
    );
    expect(res.status).toBe(404);
  });

  it("GET blotter only returns the caller's own orders (AUTH-03e CRITICAL #3)", async () => {
    const res = await GET(
      createMockRequest(
        "http://localhost:3000/api/trading/orders?action=blotter",
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.openOrders).toHaveLength(1);
    expect(body.data.openOrders[0].userId).toBe("user-B");
  });

  it("GET list scopes openOrders and DB orders to the caller (AUTH-03e CRITICAL #3)", async () => {
    const res = await GET(
      createMockRequest("http://localhost:3000/api/trading/orders"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.openOrders).toHaveLength(1);
    expect(body.data.openOrders[0].userId).toBe("user-B");
    // User scoping is the REQUIRED FIRST ARGUMENT, not a filter field. It moved
    // there when getOrders switched to the service-role client (which bypasses
    // RLS), so that omitting it fails to compile rather than silently returning
    // every user's orders.
    expect(mockGetOrders).toHaveBeenCalledWith("user-B", expect.any(Object));
    expect(
      body.data.orders.every((o: { userId: string }) => o.userId === "user-B"),
    ).toBe(true);
  });

  it("DELETE of an order owned by another user returns 403 (AUTH-03e CRITICAL #4)", async () => {
    const res = await DELETE(
      createMockRequest(
        "http://localhost:3000/api/trading/orders?id=order-A",
        "DELETE",
      ),
    );
    expect(res.status).toBe(403);
  });

  it("DELETE of the caller's own order cancels it", async () => {
    mockCancelOrder.mockResolvedValue(true);
    const res = await DELETE(
      createMockRequest(
        "http://localhost:3000/api/trading/orders?id=order-B",
        "DELETE",
      ),
    );
    expect(res.status).toBe(200);
    expect(mockCancelOrder).toHaveBeenCalledWith("order-B", expect.anything());
  });

  it("DELETE says so when the order can no longer be cancelled", async () => {
    mockCancelOrder.mockResolvedValue(false);
    const res = await DELETE(
      createMockRequest("http://localhost:3000/api/trading/orders?id=order-B", "DELETE"),
    );
    expect(res.status).toBe(409);
  });

  it("DELETE all cancels only the caller's orders", async () => {
    mockCancelOrder.mockResolvedValue(true);
    const res = await DELETE(
      createMockRequest("http://localhost:3000/api/trading/orders?all=true", "DELETE"),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.orderCount).toBe(1);
    expect(mockCancelOrder.mock.calls.map(([id]) => id)).toEqual(["order-B"]);
  });

  it("DELETE all reports the orders it could not cancel", async () => {
    mockCancelOrder.mockRejectedValue(new Error("db down"));
    const res = await DELETE(
      createMockRequest("http://localhost:3000/api/trading/orders?all=true", "DELETE"),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ success: false, data: { orderCount: 0 } });
  });
});

// R-TRD-06 (TR-02): a per-trade charge is transaction-based compensation.
// Creating an order neither checks nor deducts credits.
describe("R-TRD-06 – orders debit no credits", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: true, user: { id: "user-A", email: "a@example.com" } });
    mockResolveRoleFromDb.mockResolvedValue("user");
    const { runAllGates } = jest.requireMock("@/lib/trading/compliance/gate-runner");
    (runAllGates as jest.Mock).mockReturnValue({ allPassed: true, blockedGates: [] });
    mockCreateOrder.mockResolvedValue({ order: { id: "order-new", userId: "user-A" }, validation: { valid: true } });
    mockEngine.getAccount.mockResolvedValue({ id: "paper-A", totalValue: 100000 });
    mockEngine.getTrades.mockResolvedValue([]);
    mockGetQuote.mockResolvedValue({ price: 100 });
  });

  it("creates an order without touching the credit ledger", async () => {
    const req = createMockRequest("http://localhost:3000/api/trading/orders", "POST");
    (req.json as jest.Mock).mockResolvedValue({
      action: "create", symbol: "AAPL", side: "buy", quantity: 1, type: "limit", limitPrice: 100,
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockCreateOrder).toHaveBeenCalledTimes(1);
    expect(mockCheckCredits).not.toHaveBeenCalled();
    expect(mockDeductCredits).not.toHaveBeenCalled();
  });
});

// R-TRD-02 (G-005, G-019): no live order may go out on Fynvita's own Alpaca
// keys. Until a user's own broker account exists (ADR-0034), a live submit is
// refused even with trading_live_orders on, and no ALPACA_* variable is read.
describe("R-TRD-02 – live submit never uses platform broker keys", () => {
  const realEnv = process.env;
  let envReads: string[];

  beforeEach(() => {
    jest.clearAllMocks();
    envReads = [];
    process.env = new Proxy(
      { ...realEnv, ALPACA_API_KEY: "platform-key", ALPACA_API_SECRET: "platform-secret" },
      { get(target, key) { if (typeof key === "string") envReads.push(key); return Reflect.get(target, key); } },
    );
    mockValidateFromHeaders.mockResolvedValue({ valid: true, user: { id: "user-A", email: "a@example.com" } });
    mockResolveRoleFromDb.mockResolvedValue("user");
    mockFlag.mockResolvedValue(true);
    mockBrokerConn.mockResolvedValue({ data: { broker: "alpaca", paper_trading: false, account_id: "acct-1" }, error: null });
  });
  afterEach(() => { process.env = realEnv; });

  it("refuses a live submit with the flag on and no per-user credential", async () => {
    const req = createMockRequest("http://localhost:3000/api/trading/orders", "POST");
    (req.json as jest.Mock).mockResolvedValue({ action: "submit", orderId: "order-A" });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "LIVE_ORDERS_UNAVAILABLE" });
    expect(envReads.filter((k) => k.startsWith("ALPACA"))).toEqual([]);
    const { getBrokerFactory } = jest.requireMock("@/lib/trading/brokers/broker-factory");
    expect(getBrokerFactory).not.toHaveBeenCalled();
  });
});

describe("IDOR – submit /api/trading/orders", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: true, user: { id: "user-A", email: "a@example.com" } });
    mockResolveRoleFromDb.mockResolvedValue("user");
    mockBrokerConn.mockResolvedValue({ data: null, error: null });
  });

  it("returns 404 when submitting an order owned by another user", async () => {
    const req = createMockRequest("http://localhost:3000/api/trading/orders", "POST");
    (req.json as jest.Mock).mockResolvedValue({ action: "submit", orderId: "order-B" });
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mockEngine.placeOrder).not.toHaveBeenCalled();
  });
});

// R-SEC-03: the account and every figure the gates judge come from the server.
describe("R-SEC-03 – create ignores the client's account and risk figures", () => {
  const post = async (body: Record<string, unknown>) => {
    const req = createMockRequest("http://localhost:3000/api/trading/orders", "POST");
    (req.json as jest.Mock).mockResolvedValue({ action: "create", symbol: "AAPL", side: "buy", quantity: 1, type: "market", ...body });
    return POST(req);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: true, user: { id: "user-A", email: "a@example.com" } });
    mockResolveRoleFromDb.mockResolvedValue("user");
    const mocked = jest.requireMock("@/lib/trading/compliance/gate-runner");
    const real = jest.requireActual("@/lib/trading/compliance/gate-runner");
    (mocked.runAllGates as jest.Mock).mockImplementation(real.runAllGates);
    mockCreateOrder.mockResolvedValue({ order: { id: "order-new" }, validation: { isValid: true } });
    mockEngine.getAccount.mockResolvedValue({ id: "paper-A", totalValue: 10000 });
    mockEngine.getTrades.mockResolvedValue([]);
    mockGetQuote.mockResolvedValue({ price: 100 });
  });

  it("creates nothing while the caller's trading is stopped", async () => {
    mockReadStop.mockResolvedValue({ source: "user", message: "Your kill switch is on." });
    mockEngine.getAccount.mockResolvedValue({ id: "paper-A", userId: "user-A", totalValue: 10000 });
    const res = await post({});
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "TRADING_STOPPED", error: "Your kill switch is on." });
    expect(mockReadStop).toHaveBeenCalledWith("user-A");
    expect(mockCreateOrder).not.toHaveBeenCalled();
  });

  it("creates nothing when the kill switch cannot be read", async () => {
    mockReadStop.mockRejectedValue(new Error("down"));
    expect((await post({})).status).toBe(503);
    expect(mockCreateOrder).not.toHaveBeenCalled();
  });

  it("stores the caller's own account, whatever accountId says", async () => {
    const res = await post({ accountId: "paper-B" });
    expect(res.status).toBe(200);
    expect(mockEngine.getAccount).toHaveBeenCalledWith("user-A");
    expect(mockCreateOrder).toHaveBeenCalledWith(expect.anything(), "user-A", "paper-A");
  });

  it("blocks an order the account cannot carry, whatever equity is claimed", async () => {
    const res = await post({ quantity: 1000, accountEquity: 1e9 });
    expect(res.status).toBe(403);
    expect((await res.json()).blockedGates[0].gate).toBe("C-02");
    expect(mockCreateOrder).not.toHaveBeenCalled();
  });

  it("sizes the order at the market price when the limit is far below it", async () => {
    const res = await post({ quantity: 1000, side: "sell", type: "limit", limitPrice: 0.01 });
    expect(res.status).toBe(403);
  });

  it("counts day trades from the account's own history", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-22T18:00:00Z"), doNotFake: ["nextTick", "setImmediate"] });
    const executedAt = new Date("2026-12-22T15:00:00Z");
    mockEngine.getTrades.mockResolvedValue(
      ["A", "B", "C"].flatMap((symbol) => [
        { symbol, side: "buy", executedAt },
        { symbol, side: "sell", executedAt },
      ]),
    );
    const res = await post({ dayTradesInWindow: 0 });
    expect(res.status).toBe(403);
    expect((await res.json()).blockedGates[0].gate).toBe("C-01");
    jest.useRealTimers();
  });

  it("blocks the order when there are too many trades to count", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockEngine.getTrades.mockResolvedValue(
      Array.from({ length: 1000 }, () => ({ symbol: "A", side: "buy", executedAt: new Date() })),
    );
    expect((await post({})).status).toBe(503);
  });

  it("blocks the order when a figure cannot be read", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockGetQuote.mockRejectedValue(new Error("feed down"));
    expect((await post({})).status).toBe(503);
    mockGetQuote.mockResolvedValue({ price: 0 });
    expect((await post({})).status).toBe(503);
    expect(mockCreateOrder).not.toHaveBeenCalled();
  });

  it("asks for a paper account when there is none", async () => {
    mockEngine.getAccount.mockResolvedValue(null);
    const res = await post({});
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("NO_PAPER_ACCOUNT");
  });

  it.each([
    ["symbol", { symbol: "../v3/reference" }],
    ["quantity", { quantity: "abc" }],
    ["quantity", { quantity: -5 }],
    ["quantity", { quantity: JSON.parse("1e309") }],
    ["side", { side: "borrow" }],
    ["limitPrice", { type: "limit", limitPrice: -1 }],
  ])("refuses a bad %s before pricing it", async (field, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect((await res.json()).validation.errors[0].field).toBe(field);
    expect(mockGetQuote).not.toHaveBeenCalled();
  });

  it("validates without reading an account", async () => {
    const res = await post({ action: "validate", quantity: -5 });
    expect((await res.json()).data.isValid).toBe(false);
  });
});

describe("R-SEC-03 – submit fills the caller's own account, once", () => {
  const submit = async () => {
    const req = createMockRequest("http://localhost:3000/api/trading/orders", "POST");
    (req.json as jest.Mock).mockResolvedValue({ action: "submit", orderId: "order-A" });
    return POST(req);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    orderA.status = "pending";
    mockValidateFromHeaders.mockResolvedValue({ valid: true, user: { id: "user-A", email: "a@example.com" } });
    mockResolveRoleFromDb.mockResolvedValue("user");
    mockBrokerConn.mockResolvedValue({ data: { broker: "alpaca", paper_trading: true, account_id: "paper-B" }, error: null });
    mockEngine.getAccount.mockResolvedValue({ id: "paper-A", totalValue: 10000 });
    mockEngine.getTrades.mockResolvedValue([]);
    mockGetQuote.mockResolvedValue({ price: 100 });
    const mocked = jest.requireMock("@/lib/trading/compliance/gate-runner");
    (mocked.runAllGates as jest.Mock).mockReturnValue({ allPassed: true, blockedGates: [] });
    mockEngine.placeOrder.mockResolvedValue({ id: "p1", status: "filled", filledQty: 1, filledAvgPrice: 100 });
  });

  it("ignores the account named by the order and by the broker connection", async () => {
    const res = await submit();
    expect(res.status).toBe(200);
    expect(mockEngine.placeOrder).toHaveBeenCalledWith("paper-A", expect.objectContaining({ clientOrderId: "order-A" }));
    expect(mockHandleOrderUpdate).toHaveBeenCalledWith(expect.objectContaining({ orderId: "order-A", status: "filled" }));
  });

  it("fills once when submitted twice at the same time", async () => {
    const statuses = (await Promise.all([submit(), submit()])).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect(mockEngine.placeOrder).toHaveBeenCalledTimes(1);
  });

  it("checks the gates again and leaves a blocked order pending", async () => {
    const mocked = jest.requireMock("@/lib/trading/compliance/gate-runner");
    (mocked.runAllGates as jest.Mock).mockReturnValue({
      allPassed: false,
      blockedGates: [{ gateId: "C-02", gateName: "SEC 15c3-5", reason: "too large" }],
    });
    expect((await submit()).status).toBe(403);
    expect(mockEngine.placeOrder).not.toHaveBeenCalled();
    expect(orderA.status).toBe("pending");
  });

  it("does not fill an order created before the kill switch went on", async () => {
    mockReadStop.mockResolvedValue({ source: "user", message: "Your kill switch is on." });
    expect((await submit()).status).toBe(403);
    expect(mockEngine.placeOrder).not.toHaveBeenCalled();
    expect(orderA.status).toBe("pending");
  });

  it("cannot be cancelled while it is being filled", async () => {
    let finish: (o: unknown) => void = () => {};
    mockEngine.placeOrder.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const submitting = submit();
    while (mockEngine.placeOrder.mock.calls.length === 0) await new Promise((r) => setTimeout(r, 0));
    const cancel = await DELETE(
      createMockRequest("http://localhost:3000/api/trading/orders?id=order-A", "DELETE"),
    );
    finish({ id: "p1", status: "filled" });
    expect(cancel.status).toBe(409);
    expect(mockCancelOrder).not.toHaveBeenCalled();
    expect((await submitting).status).toBe(200);
  });

  it("leaves the order pending when the account cannot be read", async () => {
    mockEngine.getAccount.mockRejectedValue(new Error("db down"));
    expect((await submit()).status).toBe(500);
    expect(orderA.status).toBe("pending");
    expect(mockHandleOrderUpdate).not.toHaveBeenCalled();
  });

  it("marks a refused order rejected", async () => {
    mockEngine.placeOrder.mockRejectedValue(new Error("Insufficient buying power"));
    const res = await submit();
    expect(res.status).toBe(400);
    expect(mockHandleOrderUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: "rejected", message: "Insufficient buying power" }));
  });

  it("leaves the order pending when there is no account to fill it in", async () => {
    mockEngine.getAccount.mockResolvedValue(null);
    expect((await submit()).status).toBe(404);
    expect(orderA.status).toBe("pending");
  });

  it("still reports the fill when the second record fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockHandleOrderUpdate.mockRejectedValue(new Error("db down"));
    expect((await submit()).status).toBe(200);
  });
});
