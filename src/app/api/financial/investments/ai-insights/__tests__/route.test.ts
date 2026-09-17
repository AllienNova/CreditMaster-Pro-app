/**
 * Tests for /api/financial/investments/ai-insights
 *
 * The previous version of this file asserted the fabrication: that the route
 * returned recommendations "with expected structure", meaning symbol, target
 * price and confidence — for a route that read no data at all. Those
 * assertions are gone. What is asserted now is that the response is derived
 * from the caller's own holdings, and that the fields which cannot be derived
 * come back empty and declared.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

const mockEq = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: mockEq }) }),
  }),
}));

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = { id: "user-123", email: "test@example.com", role: "premium" };

/** Columns match what the route selects from `investment_holdings`. */
const row = (over: Record<string, unknown> = {}) => ({
  symbol: "AAPL",
  name: "Apple Inc.",
  asset_type: "stock",
  sector: "Technology",
  quantity: 10,
  average_cost: 100,
  current_price: 150,
  current_value: 1500,
  ...over,
});

function createMockRequest() {
  const url = "http://localhost:3000/api/financial/investments/ai-insights";
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("GET /api/financial/investments/ai-insights", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    mockEq.mockResolvedValue({
      data: [
        row({ symbol: "AAPL", current_value: 7000 }),
        row({ symbol: "JNJ", sector: "Healthcare", current_value: 2000 }),
        row({ symbol: "XOM", sector: "Energy", current_value: 1000 }),
      ],
      error: null,
    });
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated request", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      expect((await GET(createMockRequest())).status).toBe(401);
    });

    it("should return 403 for a user without the permission", async () => {
      (rbac.hasPermission as jest.Mock).mockReturnValue(false);
      expect((await GET(createMockRequest())).status).toBe(403);
    });
  });

  it("derives risk and allocation from the caller's own holdings", async () => {
    const response = await GET(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body._meta.holdingsAnalyzed).toBe(3);
    expect(body._meta.dataSourcesUsed).toContain("investment_holdings");

    expect(body.data.holdingsSummary.totalValue).toBe(10000);
    expect(body.data.holdingsSummary.largestPositionSymbol).toBe("AAPL");
    expect(body.data.holdingsSummary.largestPositionPercent).toBe(70);
    // 70% in one name is a real concentration risk and should be said.
    expect(body.data.aiInsights.join(" ")).toMatch(/AAPL is 70% of the portfolio/);
  });

  it("returns nothing for the fields it cannot compute, and declares them", async () => {
    const response = await GET(createMockRequest());
    const body = await response.json();

    expect(body.data.recommendations).toEqual([]);
    expect(body.data.marketPredictions).toEqual([]);
    expect(body.data.performanceForecasts).toEqual([]);
    expect(body._meta.unsupportedFields).toEqual([
      "recommendations",
      "marketPredictions",
      "performanceForecasts",
    ]);
    expect(body._meta.unsupportedReason).toMatch(/analyst/i);
  });

  it("never names a security the caller does not hold", async () => {
    const response = await GET(createMockRequest());
    const serialized = JSON.stringify((await response.json()).data);
    // The figures the hardcoded route shipped to every user.
    expect(serialized).not.toContain("178.25");
    expect(serialized).not.toContain("195.5");
    expect(serialized).not.toContain("Apple Inc. is expected");
  });

  it("reports an empty portfolio as empty, not as healthy", async () => {
    mockEq.mockResolvedValue({ data: [], error: null });
    const response = await GET(createMockRequest());
    const body = await response.json();

    expect(body.data.portfolioHealthScore).toBe(0);
    expect(body.data.riskAnalysis.factors).toEqual([]);
    expect(body.data.holdingsSummary.holdingCount).toBe(0);
    expect(body.degraded).toBeUndefined();
  });

  it("marks a query failure as degraded rather than as an empty portfolio", async () => {
    mockEq.mockResolvedValue({ data: null, error: { message: "timeout" } });
    const response = await GET(createMockRequest());
    const body = await response.json();

    // An outage and "you hold nothing" must not render identically.
    expect(body.degraded).toBe(true);
    expect(body._meta.fallback).toBe(true);
    expect(body.data.holdingsSummary).toBeNull();
  });

  it("fails closed when role resolution fails", async () => {
    mockResolveRoleFromDb.mockRejectedValue(new Error("Role resolution failed"));
    expect((await GET(createMockRequest())).status).toBe(503);
  });
});
