/**
 * Tests for /api/ai/financial-coach/dashboard (TASK-AUTH-03f)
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
jest.mock("@/lib/financial/financial-context-engine", () => ({
  financialContextEngine: { getFinancialContext: jest.fn() },
}));
jest.mock("@/lib/financial/recommendation-engine", () => ({
  recommendationEngine: { generateRecommendations: jest.fn() },
}));
jest.mock("@/lib/financial/goal-planner", () => ({
  goalPlanner: { getUserGoals: jest.fn() },
}));

import { GET } from "../route";
import { financialContextEngine } from "@/lib/financial/financial-context-engine";
import { recommendationEngine } from "@/lib/financial/recommendation-engine";
import { goalPlanner } from "@/lib/financial/goal-planner";

function createMockRequest(): NextRequest {
  const url = "http://localhost:3000/api/ai/financial-coach/dashboard";
  return {
    url,
    method: "GET",
    json: jest.fn().mockResolvedValue({}),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/ai/financial-coach/dashboard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
  });

  it("GET returns 401 when the request is not authenticated", async () => {
    const res = await GET(createMockRequest());
    expect(res.status).toBe(401);
  });
});

describe("coach dashboard figures", () => {
  function context(over: Record<string, unknown> = {}) {
    return {
      budgets: [],
      debts: { totalDebt: 0, monthlyPayments: 0, debtToIncomeRatio: 0 },
      accounts: { netWorth: 0, totalSavings: 0 },
      transactions: { totalIncome: 0, totalExpenses: 0, netCashFlow: 0 },
      healthScore: { overallScore: null, grade: null },
      ...over,
    };
  }

  async function load(over: Record<string, unknown> = {}) {
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "user-1", email: "user@example.com" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
    (financialContextEngine.getFinancialContext as jest.Mock).mockResolvedValue(
      context(over),
    );
    (
      recommendationEngine.generateRecommendations as jest.Mock
    ).mockResolvedValue({ recommendations: [] });
    (goalPlanner.getUserGoals as jest.Mock).mockResolvedValue([]);
    return (await GET(createMockRequest())).json();
  }

  it("claims no score, trend or budget health for a member with no data", async () => {
    const body = await load();

    expect(body.healthScore).toBeNull();
    expect(body.snapshot.healthGrade).toBeNull();
    expect(body.budgetHealth).toBeNull();
    expect(body).not.toHaveProperty("healthTrend");
    expect(body).not.toHaveProperty("currentDebtProgress");
    expect(body.coachMessage).toMatch(/isn't enough data/);
  });

  it.each([
    [["on_track"], "healthy"],
    [["over_budget"], "warning"],
    [["over_budget", "over_budget", "over_budget"], "critical"],
  ])("reads budget health from %j", async (statuses, expected) => {
    const body = await load({
      budgets: statuses.map((status) => ({ status })),
      healthScore: { overallScore: 85, grade: "B" },
    });

    expect(body.budgetHealth).toBe(expected);
    expect(body.healthScore).toBe(85);
    expect(body.coachMessage).toBe("The areas we can measure look strong.");
  });
});
