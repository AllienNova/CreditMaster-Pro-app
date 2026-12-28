/**
 * Negative-auth tests for /api/trading/positions (TASK-AUTH-03e)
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
const mockUpsert = jest.fn();
let rows: Record<string, unknown>[] = [];
jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => ({
    from: () => {
      const filters: [string, unknown][] = [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return query;
        },
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({
            data: rows.filter((row) => filters.every(([c, v]) => row[c] === v)),
            error: null,
          }).then(resolve),
        upsert: (row: unknown) => mockUpsert(row),
      };
      return query;
    },
  }),
}));

import { GET, POST } from "../route";

function createMockRequest(url: string, method = "GET"): NextRequest {
  return {
    url,
    method,
    json: jest.fn().mockResolvedValue({}),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/trading/positions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
  });

  it("GET returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await GET(
      createMockRequest("http://localhost:3000/api/trading/positions"),
    );
    expect(res.status).toBe(401);
  });

  it("POST returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await POST(
      createMockRequest("http://localhost:3000/api/trading/positions", "POST"),
    );
    expect(res.status).toBe(401);
  });
});

describe("each person sees and closes only their own positions", () => {
  const URL_BASE = "http://localhost:3000/api/trading/positions";
  const row = (id: string, userId: string, symbol: string) => ({
    id,
    user_id: userId,
    account_id: `acct-${userId}`,
    symbol,
    side: "long",
    quantity: 10,
    avg_entry_price: 100,
    current_price: 110,
    cost_basis: 1000,
    market_value: 1100,
    unrealized_pl: 100,
    unrealized_pl_percent: 0.1,
    realized_pl: 0,
    total_pl: 100,
    opened_at: "2026-12-01T00:00:00Z",
    last_updated_at: "2026-12-01T00:00:00Z",
    status: "open",
  });
  const signInAs = (id: string) =>
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id, email: `${id}@example.test` },
    });
  const list = async () => (await (await GET(createMockRequest(URL_BASE))).json()).data;
  const post = (body: object) =>
    POST({
      ...createMockRequest(URL_BASE, "POST"),
      json: async () => body,
    } as unknown as NextRequest);

  beforeEach(() => {
    rows = [row("pos-a", "user-a", "AAPL"), row("pos-b", "user-b", "MSFT")];
    mockResolveRoleFromDb.mockResolvedValue("user");
    mockUpsert.mockReset().mockResolvedValue({ error: null });
  });

  it("does not hand one person's positions to the next caller", async () => {
    signInAs("user-a");
    expect((await list()).positions.map((p: { id: string }) => p.id)).toEqual(["pos-a"]);
    signInAs("user-b");
    const data = await list();
    expect(data.positions.map((p: { id: string }) => p.id)).toEqual(["pos-b"]);
    expect(data.openPositions).toHaveLength(1);
    expect(data.summary.totalMarketValue).toBe(1100);
  });

  it("cannot read or close another person's position by id", async () => {
    signInAs("user-a");
    await list();
    signInAs("user-b");
    expect((await GET(createMockRequest(`${URL_BASE}?id=pos-a`))).status).toBe(404);
    expect((await post({ action: "close", positionId: "pos-a" })).status).toBe(404);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("closes only the caller's positions when closing all", async () => {
    signInAs("user-a");
    await list();
    signInAs("user-b");
    const body = await (await post({ action: "closeAll" })).json();
    expect(body.data).toEqual({ closedCount: 1, totalRealizedPL: 100 });
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: "pos-b", user_id: "user-b", status: "closed" }),
    );
  });

  it("closes part of a position at the given price", async () => {
    signInAs("user-a");
    const res = await post({ action: "close", positionId: "pos-a", closePrice: 120, closeQuantity: 4 });
    expect((await res.json()).data).toMatchObject({
      realizedPL: 80,
      position: { quantity: 6, status: "open" },
    });
  });

  it.each([
    { closeQuantity: 11 },
    { closeQuantity: -1 },
    { closePrice: 0 },
    { reason: "because" },
    { positionId: "" },
  ])("refuses to close with %j", async (bad) => {
    signInAs("user-a");
    expect((await post({ action: "close", positionId: "pos-a", ...bad })).status).toBe(400);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it.each(["setEquity", "updatePrice", "updatePrices"])("no longer accepts %s", async (action) => {
    signInAs("user-a");
    expect((await post({ action, equity: 1, symbol: "AAPL", price: 1, prices: {} })).status).toBe(400);
  });
});
