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
const orderA = { id: "order-A", userId: "user-A", symbol: "AAPL" };
const orderB = { id: "order-B", userId: "user-B", symbol: "MSFT" };
const allOrders = [orderA, orderB];

const mockGetOrders = jest.fn();
const mockCreateOrder = jest.fn();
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
jest.mock("@/lib/trading/paper/PaperTradingEngine", () => ({
  PaperTradingEngine: jest.fn(),
}));
jest.mock("@/lib/trading/compliance/gate-runner", () => ({
  runAllGates: jest.fn(),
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

  it("DELETE of the caller's own order succeeds", async () => {
    const res = await DELETE(
      createMockRequest(
        "http://localhost:3000/api/trading/orders?id=order-B",
        "DELETE",
      ),
    );
    expect(res.status).toBe(200);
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
    const { PaperTradingEngine } = jest.requireMock("@/lib/trading/paper/PaperTradingEngine");
    expect(PaperTradingEngine).not.toHaveBeenCalled();
  });
});
