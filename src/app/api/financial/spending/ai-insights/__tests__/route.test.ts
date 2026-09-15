/**
 * Tests for /api/financial/spending/ai-insights
 *
 * Coverage:
 * - GET endpoint (AI-powered spending insights)
 * - Authentication / Authorization
 * - Mapping from spendingAnalysisService onto the response shape
 * - Error handling
 *
 * The anomaly-structure test below used to read `anomalies[0]` directly,
 * which only ever worked because the route returned a hardcoded object with a
 * guaranteed anomaly in it. It now drives the real service so it asserts the
 * mapping rather than the constant that used to be shipped to users.
 */

import { NextRequest } from "next/server";

jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: jest.fn().mockResolvedValue("premium"),
}));
jest.mock("@/lib/auth/rbac");

const mockAnalyzeSpending = jest.fn();
jest.mock("@/lib/financial/spending-analysis-service", () => ({
  spendingAnalysisService: {
    analyzeSpending: (...args: unknown[]) => mockAnalyzeSpending(...args),
  },
}));

const emptyAnalysis = () => ({
  period: { startDate: new Date("2026-06-17"), endDate: new Date("2026-09-15") },
  totalSpending: 0,
  totalIncome: 0,
  netCashFlow: 0,
  averageDailySpending: 0,
  byCategory: [],
  byMerchant: [],
  anomalies: [],
  patterns: [],
  insights: [],
  comparison: {
    previousPeriod: {
      startDate: new Date("2026-03-19"),
      endDate: new Date("2026-06-17"),
    },
    spendingChange: 0,
    spendingChangePercent: 0,
    categoryChanges: [],
  },
});

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = {
  id: "user-123",
  email: "test@example.com",
  role: "premium",
};

function createMockRequest(url: string) {
  const parsedUrl = new URL(url);
  return {
    url,
    method: "GET",
    json: jest.fn().mockResolvedValue({}),
    headers: new Headers(),
    nextUrl: parsedUrl,
  } as unknown as NextRequest;
}

describe("GET /api/financial/spending/ai-insights", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Default to a real-but-empty analysis. Tests that care about content set
    // their own; nothing here may depend on the route inventing any.
    mockAnalyzeSpending.mockResolvedValue(emptyAnalysis());
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
  });

  it("should return AI insights for authenticated user", async () => {
    const request = createMockRequest(
      "http://localhost:3000/api/financial/spending/ai-insights",
    );
    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data).toBeDefined();
    expect(data.data.anomalies).toBeDefined();
    expect(data.data.categoryInsights).toBeDefined();
    expect(data.data.reductionRecommendations).toBeDefined();
    expect(data.data.totalPotentialSavings).toBeDefined();
    expect(data.data.anomalyScore).toBeDefined();
  });

  it("returns no anomalies for an account with none, rather than inventing one", async () => {
    // The regression: an account with zero transactions used to be shown
    // "Unusually large dining transaction at Fancy Restaurant, $450".
    mockAnalyzeSpending.mockResolvedValue(emptyAnalysis());

    const response = await GET(
      createMockRequest("http://localhost:3000/api/financial/spending/ai-insights"),
    );
    const data = await response.json();

    expect(data.data.anomalies).toEqual([]);
    expect(data.data.categoryInsights).toEqual([]);
    expect(data.data.reductionRecommendations).toEqual([]);
    expect(data.data.totalPotentialSavings).toBe(0);
    expect(data.data.anomalyScore).toBe(0);
  });

  it("maps a detected anomaly onto the shape the screen renders", async () => {
    mockAnalyzeSpending.mockResolvedValue({
      ...emptyAnalysis(),
      anomalies: [
        {
          id: "anom-real-1",
          type: "unusual_large_transaction",
          severity: "high",
          description: "Transaction well above your usual for this category",
          amount: 450,
          expectedAmount: 75,
          category: "Food & Dining",
          merchant: "Local Bistro",
          transactionId: "txn-9",
          detectedAt: new Date("2026-09-14T10:00:00.000Z"),
        },
      ],
    });

    const response = await GET(
      createMockRequest("http://localhost:3000/api/financial/spending/ai-insights"),
    );
    const data = await response.json();
    const anomaly = data.data.anomalies[0];

    expect(anomaly).toHaveProperty("id", "anom-real-1");
    // The service's six types collapse onto the four the screen knows.
    expect(anomaly).toHaveProperty("type", "unusual_large");
    expect(anomaly).toHaveProperty("severity", "high");
    expect(anomaly).toHaveProperty("amount", 450);
    expect(anomaly).toHaveProperty("category", "Food & Dining");
    expect(anomaly).toHaveProperty("merchant", "Local Bistro");
    // Actionable only when the anomaly points at a real transaction.
    expect(anomaly).toHaveProperty("actionable", true);
    expect(data.data.anomalyScore).toBe(25);
  });

  it("derives category insights from the previous period, not from a constant", async () => {
    mockAnalyzeSpending.mockResolvedValue({
      ...emptyAnalysis(),
      byCategory: [
        {
          category: "groceries",
          displayName: "Groceries",
          amount: 600,
          percentage: 50,
          transactionCount: 12,
          averageTransaction: 50,
          trend: "increasing",
          changeFromLastPeriod: 100,
        },
      ],
      comparison: {
        ...emptyAnalysis().comparison,
        categoryChanges: [
          {
            category: "groceries",
            currentAmount: 600,
            previousAmount: 500,
            change: 100,
            changePercent: 20,
          },
        ],
      },
    });

    const response = await GET(
      createMockRequest("http://localhost:3000/api/financial/spending/ai-insights"),
    );
    const data = await response.json();
    const insight = data.data.categoryInsights[0];

    expect(insight.category).toBe("Groceries");
    expect(insight.currentSpending).toBe(600);
    expect(insight.averageSpending).toBe(500);
    expect(insight.percentChange).toBe(20);
    expect(insight.recommendation).toContain("Up 20.0%");
    // No service computes a savings figure; claiming one would be a fabrication.
    expect(insight.potentialSavings).toBe(0);
  });

  it("returns 500 rather than falling back to invented data when the service throws", async () => {
    mockAnalyzeSpending.mockRejectedValue(new Error("transactions unavailable"));

    const response = await GET(
      createMockRequest("http://localhost:3000/api/financial/spending/ai-insights"),
    );

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data.data).toBeUndefined();
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated request", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });

      const request = createMockRequest(
        "http://localhost:3000/api/financial/spending/ai-insights",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error).toBe("Unauthorized");
    });

    it("should return 403 for user without permission", async () => {
      (rbac.hasPermission as jest.Mock).mockReturnValue(false);

      const request = createMockRequest(
        "http://localhost:3000/api/financial/spending/ai-insights",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error).toContain("Forbidden");
    });
  });
});
