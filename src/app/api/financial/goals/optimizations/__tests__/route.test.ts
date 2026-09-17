/**
 * Tests for /api/financial/goals/optimizations
 *
 * This route read nothing and returned a fixed object: an "Emergency Fund" and
 * a "Vacation Fund" nobody had created, a "Round Up Purchases" rule estimated
 * at $45 a month, and an 85% probability of achieving a goal that did not
 * exist. The previous version of this file asserted every one of those
 * constants, so the test suite was pinning the fabrication in place.
 *
 * It now reads `financial_goals` and does the arithmetic those rows support.
 * The tests below assert that arithmetic, and assert that the probability and
 * risk-factor fields are *absent* rather than zeroed.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

/**
 * The route reads `financial_goals`. Without this the happy path never runs
 * and every assertion below would be measuring the degraded fallback.
 */
const mockGoals = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: mockGoals }) }),
  }),
}));

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = {
  id: "user-123",
  email: "test@example.com",
  role: "premium",
};

const MS_PER_MONTH = (365.25 / 12) * 24 * 60 * 60 * 1000;
const monthsFromNow = (n: number) =>
  new Date(Date.now() + n * MS_PER_MONTH).toISOString();

/** $6,000 left at $200/mo is 30 months, against a date 12 months out. */
const behindGoal = {
  id: "goal-1",
  name: "Emergency Fund",
  target_amount: 8000,
  current_amount: 2000,
  target_date: monthsFromNow(12),
  auto_save_enabled: true,
  auto_save_amount: 200,
  auto_save_frequency: "monthly",
  status: "active",
};

/** Already funded, so it carries no projection. */
const fundedGoal = {
  id: "goal-2",
  name: "Vacation Fund",
  target_amount: 3000,
  current_amount: 3000,
  target_date: monthsFromNow(6),
  auto_save_enabled: true,
  auto_save_amount: 50,
  auto_save_frequency: "weekly",
  status: "active",
};

function createMockRequest(url: string) {
  const parsedUrl = new URL(url);
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: parsedUrl,
  } as unknown as NextRequest;
}

describe("GET /api/financial/goals/optimizations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    mockGoals.mockResolvedValue({ data: [behindGoal, fundedGoal], error: null });
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
  });

  const get = async () => {
    const response = await GET(
      createMockRequest("http://localhost:3000/api/financial/goals/optimizations"),
    );
    return { response, body: await response.json() };
  };

  it("reads the caller's own goals", async () => {
    const { response, body } = await get();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mockGoals).toHaveBeenCalledWith("user_id", mockUser.id);
    expect(body._meta.goalsAnalyzed).toBe(2);
    expect(body._meta.dataSourcesUsed).toEqual(["financial_goals"]);
  });

  it("reports the auto-save amount the user configured, normalised to a month", async () => {
    const { body } = await get();

    expect(body.data.autoSaveEnabled).toBe(true);
    const rules = body.data.autoSaveRules;
    expect(rules).toHaveLength(2);
    expect(rules[0]).toMatchObject({
      linkedGoalId: "goal-1",
      linkedGoalName: "Emergency Fund",
      monthlyAmount: 200,
    });
    // $50 weekly is 4.348 weeks a month, not 4.
    expect(rules[1].monthlyAmount).toBeCloseTo(217.4, 1);
    expect(body.data.totalAutoSavings).toBeCloseTo(417.4, 1);
  });

  it("projects only the goals that are not yet funded", async () => {
    const { body } = await get();

    const optimizations = body.data.optimizations;
    expect(optimizations).toHaveLength(1);
    expect(optimizations[0].goalId).toBe("goal-1");
    expect(optimizations[0].currentContribution).toBe(200);
    // $6,000 over the 12 months remaining.
    expect(optimizations[0].requiredContribution).toBeCloseTo(500, 0);
    expect(optimizations[0].monthsAtCurrentRate).toBeCloseTo(30, 1);
    expect(optimizations[0].monthsBehind).toBeCloseTo(18, 1);
    expect(optimizations[0].projectedCompletion).toEqual(expect.any(String));
  });

  it("lists a goal that will miss its date, with what would hit it", async () => {
    const { body } = await get();

    expect(body.data.behindSchedule).toHaveLength(1);
    expect(body.data.behindSchedule[0]).toMatchObject({
      goalId: "goal-1",
      goalName: "Emergency Fund",
    });
    expect(body.data.behindSchedule[0].requiredContribution).toBeCloseTo(500, 0);
  });

  it("omits a goal on track to arrive before its date", async () => {
    mockGoals.mockResolvedValue({
      data: [{ ...behindGoal, auto_save_amount: 1000 }],
      error: null,
    });

    const { body } = await get();

    expect(body.data.behindSchedule).toHaveLength(0);
    expect(body.data.optimizations[0].monthsBehind).toBeLessThan(0);
  });

  it("returns no probability, confidence or risk factors", async () => {
    const { body } = await get();

    // The removed fabrication, asserted as absent rather than zeroed: a null
    // probability still reads as a probability the system could compute.
    expect(body.data.achievementPredictions).toBeUndefined();
    for (const o of body.data.optimizations) {
      expect(o.probability).toBeUndefined();
      expect(o.confidence).toBeUndefined();
      expect(o.riskFactors).toBeUndefined();
    }
    expect(body._meta.unsupportedFields).toEqual([
      "probability",
      "confidence",
      "riskFactors",
    ]);
    expect(body._meta.unsupportedReason).toMatch(/income stability/i);
  });

  it("degrades rather than reporting a failed read as an empty goal list", async () => {
    mockGoals.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    const { response, body } = await get();

    // Zeroes with no marker would render as a user who has set nothing up.
    // 503, so the failure is visible to monitoring rather than hiding behind
    // an HTTP success.
    expect(response.status).toBe(503);
    expect(body.degraded).toBe(true);
    expect(body.success).toBe(false);
    expect(body._meta.fallback).toBe(true);
    expect(body.data.optimizations).toEqual([]);
  });

  it("reads a numeric column arriving as a string", async () => {
    // node-postgres returns DECIMAL as a string. Treating "8000.00" as 0 would
    // silently report a funded goal for every user whose driver does that.
    mockGoals.mockResolvedValue({
      data: [
        {
          ...behindGoal,
          target_amount: "8000.00",
          current_amount: "2000.00",
          auto_save_amount: "200.00",
        },
      ],
      error: null,
    });

    const { body } = await get();

    expect(body.data.optimizations[0].currentContribution).toBe(200);
    expect(body.data.optimizations[0].monthsAtCurrentRate).toBeCloseTo(30, 1);
  });

  it("skips a goal with no usable target instead of calling it finished", async () => {
    // num(null) is 0, so remaining collapsed to 0 and the goal was reported
    // COMPLETE — vanishing from every list with no trace. It is now counted.
    mockGoals.mockResolvedValue({
      data: [behindGoal, { ...behindGoal, id: "goal-bad", target_amount: null }],
      error: null,
    });

    const { body } = await get();

    expect(body._meta.goalsAnalyzed).toBe(1);
    expect(body._meta.goalsSkippedNoTarget).toBe(1);
    expect(body.data.optimizations.map((o: { goalId: string }) => o.goalId)).toEqual(
      ["goal-1"],
    );
  });

  it("flags a goal with no contribution as certain to miss its date", async () => {
    mockGoals.mockResolvedValue({
      data: [{ ...behindGoal, auto_save_enabled: false }],
      error: null,
    });

    const { body } = await get();

    // No finite months to report, but it belongs on the list.
    expect(body.data.behindSchedule).toHaveLength(1);
    expect(body.data.behindSchedule[0].monthsBehind).toBeNull();
    expect(body.data.behindSchedule[0].requiredContribution).toBeCloseTo(500, 0);
  });

  it("names an untitled goal rather than rendering a blank row", async () => {
    mockGoals.mockResolvedValue({
      data: [{ ...behindGoal, name: null, status: null }],
      error: null,
    });

    const { body } = await get();

    expect(body.data.optimizations[0].goalName).toBe("Untitled goal");
  });

  it("omits an auto-save rule when no amount or frequency is recorded", async () => {
    mockGoals.mockResolvedValue({
      data: [
        { ...behindGoal, auto_save_amount: null },
        { ...behindGoal, id: "goal-3", auto_save_frequency: "fortnightly" },
        {
          ...behindGoal,
          id: "goal-4",
          target_amount: null,
          current_amount: null,
          auto_save_enabled: false,
        },
      ],
      error: null,
    });

    const { body } = await get();

    // None of the three has a usable contribution, so none becomes a rule —
    // and the total is 0 because nothing is configured, not because a read
    // failed. `autoSaveEnabled` says which.
    expect(body.data.autoSaveRules).toHaveLength(0);
    expect(body.data.autoSaveEnabled).toBe(false);
    expect(body.data.totalAutoSavings).toBe(0);
    expect(body.degraded).toBeUndefined();
  });

  it("drops a cancelled goal instead of projecting it", async () => {
    mockGoals.mockResolvedValue({
      data: [behindGoal, { ...behindGoal, id: "goal-x", status: "cancelled" }],
      error: null,
    });

    const { body } = await get();

    expect(body.data.optimizations.map((o: { goalId: string }) => o.goalId)).toEqual(
      ["goal-1"],
    );
  });

  it("treats a user with no goals as no goals, not as degraded", async () => {
    mockGoals.mockResolvedValue({ data: [], error: null });

    const { body } = await get();

    expect(body.degraded).toBeUndefined();
    expect(body.data.autoSaveEnabled).toBe(false);
    expect(body.data.totalAutoSavings).toBe(0);
    expect(body._meta.goalsAnalyzed).toBe(0);
  });

  describe("negative-auth", () => {
    it("should return 401 for invalid JWT", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });

      const request = createMockRequest(
        "http://localhost:3000/api/financial/goals/optimizations",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error).toBe("Unauthorized");
    });

    it("should return 403 for user without permission", async () => {
      (rbac.hasPermission as jest.Mock).mockReturnValue(false);

      const request = createMockRequest(
        "http://localhost:3000/api/financial/goals/optimizations",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error).toContain("Forbidden");
    });
  });

  it("should check for financial:read permission", async () => {
    const request = createMockRequest(
      "http://localhost:3000/api/financial/goals/optimizations",
    );
    await GET(request);

    expect(rbac.hasPermission).toHaveBeenCalledWith(
      expect.objectContaining({ id: expect.any(String) }),
      "financial:read",
    );
  });

  it("should return 500 on unexpected error", async () => {
    // Force an error by making validateFromHeaders throw
    mockResolveRoleFromDb.mockRejectedValue(
        new Error("Role resolution failed"),
      );

    const request = createMockRequest(
      "http://localhost:3000/api/financial/goals/optimizations",
    );
    const response = await GET(request);
    // TASK-AUTH-03c: withAuth guard fails closed with 503 when role resolution fails.
    expect(response.status).toBe(503);
  });
});
